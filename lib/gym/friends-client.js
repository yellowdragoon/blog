// Browser side of friends. Your progress card is made here and encrypted for each friend before it
// leaves (crypto.mjs); theirs are opened here. Your key pair, name and lists are the vault's
// `social` record, so they sync between your devices like everything else.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, localToday, useVault } from './client'
import { newShareKeys, openFrom, sealFor } from './crypto.mjs'
import { historiesOf, libraryOf } from './derive.mjs'
import { cardOf, cleanCard, cleanName } from './friends.mjs'
import { BUILT_IN, MUSCLES } from './library'
import { turnOffPush } from './push-client'
import { hasSets } from './workout.mjs'

const keysWith = (social, friend) => ({
  privateKey: social.privateKey,
  publicKey: friend.publicKey,
})

// Sharing is on when the account shares with the key this device holds.
const isOn = (social, me) => Boolean(social && me && me.publicKey === social.publicKey)

/** Open one thing from a friend; null if there's nothing, or it can't be opened. */
async function openOne(social, friend, kind) {
  if (!friend[kind]) return null
  try {
    return await openFrom(keysWith(social, friend), `${kind}:${friend.id}`, friend[kind])
  } catch {
    return null
  }
}

/** { on, me, pushKey, friends: [{ id, publicKey, status, name, card }] }, names and cards opened. */
async function loadFriends(vault) {
  const { me, friends, pushKey } = await api('friends')
  const social = vault.get('social')
  if (!isOn(social, me)) return { on: false, me: null, pushKey, friends: [] }
  const opened = await Promise.all(
    friends.map(async (f) => ({
      ...f,
      name: cleanName(await openOne(social, f, 'name')),
      card: cleanCard(await openOne(social, f, 'card')),
    }))
  )
  return { on: true, me, pushKey, friends: opened }
}

async function sendCards(vault, announce) {
  if (!vault?.get('social')) return
  const { me, friends } = await api('friends')
  const social = vault.get('social')
  const to = friends.filter((f) => f.status === 'friend')
  if (!isOn(social, me) || !to.length) return
  const { data } = vault.getSnapshot()
  const today = localToday()
  const library = libraryOf(data, { exercises: BUILT_IN, muscles: MUSCLES })
  const card = cardOf(data, library, historiesOf(data), { name: social.name, today })
  const sealCard = async (f) => {
    try {
      return { id: f.id, data: await sealFor(keysWith(social, f), `card:${me.id}`, card) }
    } catch {
      return null // one friend's broken key mustn't stop the others getting theirs
    }
  }
  const cards = await Promise.all(to.map(sealCard))
  const body = { cards: cards.filter(Boolean), session: announce ? today : null }
  await api('share', { method: 'POST', body })
}

let sending = Promise.resolve()

/**
 * Send friends your latest card; `announce` says you're training now. Does nothing while sharing is
 * off. One at a time, so an older card can't arrive after a newer one.
 */
function shareProgress(vault, { announce = false } = {}) {
  const sent = sending.then(() => sendCards(vault, announce))
  sending = sent.catch(() => {})
  return sent
}

/**
 * Your friends, with actions. `state` is null until loaded (see loadFriends); `social` is your own
 * record { name, lists, … } while sharing. Actions resolve to true, or false on failure (`error`).
 */
export function useFriends() {
  const { data, vault } = useVault()
  const [state, setState] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null) // what's in progress: 'on' | 'add' | 'accept' …
  const social = data?.social || null
  const publicKey = social?.publicKey

  const apply = useCallback((s) => {
    setState(s)
    setError(null)
  }, [])

  // Again when your key changes: on a new device it arrives with the first sync.
  useEffect(() => {
    const load = () => loadFriends(vault).then(apply, (e) => setError(e.message))
    // Someone may have accepted since your last visit: make sure they have a card.
    load().then(() => shareProgress(vault).catch(() => {}))
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [vault, publicKey, apply])

  const run = async (what, task) => {
    setBusy(what)
    setError(null)
    try {
      await task()
      apply(await loadFriends(vault))
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(null)
    }
  }

  const setList = (id, list) => {
    const current = vault.get('social')
    if (!current) return
    const { [id]: _, ...lists } = current.lists || {}
    const name = cleanName(list)
    if (name) lists[id] = name
    return vault.put('social', { ...current, lists })
  }

  return {
    state,
    social,
    error,
    busy,
    reload: () => run('load', async () => {}),
    turnOn: (name) =>
      run('on', async () => {
        const chosen = cleanName(name)
        if (!chosen) throw new RangeError('Enter the name friends will see.')
        // Another device may have turned it on already: a second key would drop those friends.
        await vault.sync()
        if (['offline', 'error'].includes(vault.getSnapshot().status))
          throw new Error('Couldn’t reach your account. Check your connection and try again.')
        const keys = vault.get('social') || { ...(await newShareKeys()), lists: {} }
        await api('friends', { method: 'PUT', body: { publicKey: keys.publicKey } })
        await vault.put('social', { ...keys, name: chosen })
      }),
    turnOff: () =>
      run('off', async () => {
        await turnOffPush().catch(() => {})
        await api('friends', { method: 'DELETE', body: { all: true } })
        await vault.put('social', null)
      }),
    rename: (name) =>
      run('rename', async () => {
        const chosen = cleanName(name)
        if (!chosen) throw new RangeError('Enter the name friends will see.')
        await vault.put('social', { ...vault.get('social'), name: chosen })
        await shareProgress(vault)
      }),
    /** Ask whoever an invite link is from; they see your name, and accept or decline. */
    add: (id) =>
      run('add', async () => {
        const friend = await api(`friends?id=${encodeURIComponent(id)}`)
        const mine = vault.get('social')
        const name = await sealFor(keysWith(mine, friend), `name:${state.me.id}`, mine.name)
        await api('friends', { method: 'POST', body: { id, name } })
        // They may have asked you too, which makes you friends at once.
        await shareProgress(vault).catch(() => {})
      }),
    accept: (id) =>
      run('accept', async () => {
        await api('friends', { method: 'PATCH', body: { id } })
        await shareProgress(vault).catch(() => {})
      }),
    remove: (id) =>
      run('remove', async () => {
        await api('friends', { method: 'DELETE', body: { id } })
        if (vault.get('social')?.lists?.[id]) await setList(id, null)
      }),
    /** Put a friend in one of your lists, or none (''). Only you see lists. */
    setList,
  }
}

/**
 * Share the day's workout with friends each time it's saved to your account, telling them you're
 * training if it's today's. Waiting for the save means a session logged offline goes out later.
 */
export function useShareWorkout(workout, sync, isToday) {
  const { data, vault } = useVault()
  const shared = useRef(null)
  const on = Boolean(data?.social)
  const updated = workout?.updated
  const announce = isToday && hasSets(workout)

  useEffect(() => {
    if (!on || sync !== 'saved' || !updated || shared.current === updated) return
    shared.current = updated
    shareProgress(vault, { announce }).catch(() => {
      // Try again at the next save.
      if (shared.current === updated) shared.current = null
    })
  }, [vault, on, sync, updated, announce])
}
