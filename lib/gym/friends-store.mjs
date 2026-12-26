// The server's side of friends: who is friends with whom, and passing on progress cards it can't
// read (they're encrypted for one friend each, on the sender's device).
//   gym:social:<id>        → uid; the id is what invite links carry: 'f' and 128 random bits
//   gym:<uid>:social       { id, publicKey } while you're sharing
//   gym:<uid>:friends      hash friend's uid → { status: 'in' | 'out' | 'friend', name? } (JSON);
//                          'in' asked you, 'out' you asked; name is theirs, encrypted for you
//   gym:<uid>:cards        hash sender's uid → their latest card, encrypted for you
//   gym:<uid>:told:<date>  set once friends were told you trained that day; expires after 2 days
//   gym:<uid>:push         your devices' push subscriptions (push.js)
// A uid can be a GitHub account id, so none is ever returned to the browser: friends go by id.
import { isEncrypted, randomBytes, toB64u } from './crypto.mjs'
import { isDate } from './workout.mjs'

export const LIMITS = { friends: 50, name: 1000, card: 8 * 1024 }
const TOLD_FOR = 2 * 24 * 60 * 60
const ID = /^f[A-Za-z0-9_-]{22}$/
const PUBLIC_KEY = /^B[A-Za-z0-9_-]{86}$/ // 65 bytes, the first always 4

const k = (uid, part) => `gym:${uid}:${part}`
const idKey = (id) => `gym:social:${id}`
const isId = (id) => typeof id === 'string' && ID.test(id)
const isSealed = (data, max) => isEncrypted(data) && data.length <= max

const parse = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** A hash as Redis returns it, [field, value, …], as a Map. */
function toMap(flat) {
  const out = new Map()
  for (let i = 0; i < (flat || []).length; i += 2) out.set(flat[i], flat[i + 1])
  return out
}

/** `command` and `transaction` run Redis commands (lib/redis.js); passed in so this can be tested. */
export function friendsStore({ command, transaction }) {
  const profileOf = async (uid) => parse(await command(['GET', k(uid, 'social')]))
  const linkOf = async (uid, other) => parse(await command(['HGET', k(uid, 'friends'), other]))
  const setLink = (uid, other, link) => ['HSET', k(uid, 'friends'), other, JSON.stringify(link)]

  async function uidOf(id) {
    const uid = isId(id) ? await command(['GET', idKey(id)]) : null
    if (!uid) throw new RangeError('That person isn’t sharing any more. Ask them for a new link.')
    return uid
  }

  /** Start sharing with this public key; returns { id, publicKey }. A new key starts afresh. */
  async function join(uid, publicKey) {
    if (typeof publicKey !== 'string' || !PUBLIC_KEY.test(publicKey))
      throw new RangeError('Send your public key.')
    const now = await profileOf(uid)
    if (now?.publicKey === publicKey) return now
    if (now) await leave(uid)
    const me = { id: `f${toB64u(randomBytes(16))}`, publicKey }
    await transaction([
      ['SET', idKey(me.id), uid],
      ['SET', k(uid, 'social'), JSON.stringify(me)],
    ])
    return me
  }

  /** The person an invite link is from: { id, publicKey }. */
  async function lookup(id) {
    const profile = await profileOf(await uidOf(id))
    if (!profile) throw new RangeError('That person isn’t sharing any more.')
    return profile
  }

  /** You and everyone linked to you: { me, friends: [{ id, publicKey, status, name, card }] }. */
  async function overview(uid) {
    const [me, links, cards] = await Promise.all([
      profileOf(uid),
      command(['HGETALL', k(uid, 'friends')]).then(toMap),
      command(['HGETALL', k(uid, 'cards')]).then(toMap),
    ])
    const uids = [...links.keys()]
    const raw = uids.length ? await command(['MGET', ...uids.map((u) => k(u, 'social'))]) : []
    const friends = []
    uids.forEach((other, i) => {
      const profile = parse(raw[i])
      const link = parse(links.get(other))
      if (!profile || !link) return
      friends.push({
        id: profile.id,
        publicKey: profile.publicKey,
        status: link.status,
        name: link.name ?? null,
        card: link.status === 'friend' ? (cards.get(other) ?? null) : null,
      })
    })
    return { me, friends }
  }

  /** Ask to be friends; `name` is yours, encrypted for them. If they'd asked you, it's settled. */
  async function add(uid, id, name) {
    if (!isSealed(name, LIMITS.name)) throw new RangeError('Send your name, encrypted.')
    const other = await uidOf(id)
    if (other === uid) throw new RangeError('That’s your own invite link.')
    if (!(await profileOf(uid))) throw new RangeError('Turn on sharing first.')
    const mine = await linkOf(uid, other)
    if (mine?.status === 'in') {
      await transaction([
        setLink(uid, other, { ...mine, status: 'friend' }),
        setLink(other, uid, { status: 'friend', name }),
      ])
      return
    }
    if (mine) return
    const counts = await Promise.all([uid, other].map((u) => command(['HLEN', k(u, 'friends')])))
    if (counts.some((n) => Number(n) >= LIMITS.friends))
      throw new RangeError(`One of you already has ${LIMITS.friends} friends and requests.`)
    await transaction([
      setLink(uid, other, { status: 'out' }),
      setLink(other, uid, { status: 'in', name }),
    ])
  }

  /** Accept someone who asked you. */
  async function accept(uid, id) {
    const other = await uidOf(id)
    const [mine, theirs] = await Promise.all([linkOf(uid, other), linkOf(other, uid)])
    if (mine?.status !== 'in') throw new RangeError('There’s no request from them to accept.')
    await transaction([
      setLink(uid, other, { ...mine, status: 'friend' }),
      setLink(other, uid, { ...theirs, status: 'friend' }),
    ])
  }

  /** The commands that delete everything between two people, both ways. */
  const unlink = (uid, other) => [
    ['HDEL', k(uid, 'friends'), other],
    ['HDEL', k(uid, 'cards'), other],
    ['HDEL', k(other, 'friends'), uid],
    ['HDEL', k(other, 'cards'), uid],
  ]

  /** Unfriend, decline or cancel: whatever the link is, it goes, with both cards. */
  async function remove(uid, id) {
    await transaction(unlink(uid, await uidOf(id)))
  }

  /** Stop sharing: every link and card goes, then your profile and push subscriptions. */
  async function leave(uid) {
    const me = await profileOf(uid)
    const others = (await command(['HKEYS', k(uid, 'friends')])) || []
    await transaction([
      ...others.flatMap((other) => unlink(uid, other)),
      ...(me ? [['DEL', idKey(me.id)]] : []),
      ['DEL', k(uid, 'social'), k(uid, 'friends'), k(uid, 'cards'), k(uid, 'push')],
    ])
  }

  /**
   * Pass on your cards [{ id, data }], to accepted friends only. `session` is today's date when
   * you're training: returns the uids to notify, the first time for that date, else [].
   */
  async function share(uid, cards, session) {
    const valid = (c) => isId(c?.id) && isSealed(c.data, LIMITS.card)
    if (!Array.isArray(cards) || cards.length > LIMITS.friends || !cards.every(valid))
      throw new RangeError(`Send up to ${LIMITS.friends} encrypted cards as { id, data }.`)
    if (!cards.length) return []
    const [uids, links] = await Promise.all([
      command(['MGET', ...cards.map((c) => idKey(c.id))]),
      command(['HGETALL', k(uid, 'friends')]).then(toMap),
    ])
    const to = cards
      .map((c, i) => ({ uid: uids[i], data: c.data }))
      .filter((c) => c.uid && parse(links.get(c.uid))?.status === 'friend')
    if (!to.length) return []
    await transaction(to.map((c) => ['HSET', k(c.uid, 'cards'), uid, c.data]))
    if (!isDate(session)) return []
    const first = await command(['SET', k(uid, `told:${session}`), 1, 'NX', 'EX', TOLD_FOR])
    return first ? [...new Set(to.map((c) => c.uid))] : []
  }

  return { join, lookup, overview, add, accept, remove, leave, share }
}
