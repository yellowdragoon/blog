// Encryption for your gym data, done on your device with the browser's own crypto (WebCrypto).
//
// One random master secret per person. From it come two keys:
//   enc  AES-GCM 256: encrypts each record, bound to its id so records can't be swapped around
//   ids  HMAC-SHA-256: turns a record's name (workout:2026-12-16) into an opaque id, so the
//        server can't even see which days you trained
// The master secret is stored on the server only locked ("wrapped"): once by each passkey (from
// its PRF output) and once by your recovery code. The server never has anything that unlocks it.
const subtle = () => globalThis.crypto.subtle
const enc = new TextEncoder()
const dec = new TextDecoder()

export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))

export function toB64u(bytes) {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function fromB64u(text) {
  const s = atob(String(text).replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

const concat = (a, b) => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

export const newMaster = () => randomBytes(32)

async function hkdf(secret, info, usage) {
  const base = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  const params = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }
  return usage === 'hmac'
    ? subtle().deriveKey(params, base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, [
        'sign',
      ])
    : subtle().deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ])
}

/** The working keys from a master secret. */
export async function deriveKeys(master) {
  return {
    enc: await hkdf(master, 'henryli.dev gym records v1', 'aes'),
    ids: await hkdf(master, 'henryli.dev gym ids v1', 'hmac'),
  }
}

/** The opaque id a record is stored under: "h." and 128 bits of HMAC. */
export async function serverId(keys, id) {
  const mac = new Uint8Array(await subtle().sign('HMAC', keys.ids, enc.encode(id)))
  return `h.${toB64u(mac.slice(0, 16))}`
}

export const isEncrypted = (data) => typeof data === 'string' && data.startsWith('e1.')

async function seal(key, plain, aad) {
  const iv = randomBytes(12)
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plain)
  )
  return concat(iv, ct)
}

async function open(key, sealed, aad) {
  return new Uint8Array(
    await subtle().decrypt(
      { name: 'AES-GCM', iv: sealed.slice(0, 12), additionalData: aad },
      key,
      sealed.slice(12)
    )
  )
}

/** Encrypt a record ({ id, t, value }) for storing under `sid`. */
export async function encryptRecord(keys, sid, record) {
  const sealed = await seal(keys.enc, enc.encode(JSON.stringify(record)), enc.encode(sid))
  return `e1.${toB64u(sealed)}`
}

/** Decrypt a record stored under `sid`. Throws if it was tampered with or moved. */
export async function decryptRecord(keys, sid, data) {
  const plain = await open(keys.enc, fromB64u(data.slice(3)), enc.encode(sid))
  return JSON.parse(dec.decode(plain))
}

// Sharing with friends --------------------------------------------------------------------------
//
// Everyone who shares has a key pair (ECDH P-256). Your private key and a friend's public key give
// the same secret as theirs and yours, so only the two of you can open what's sealed with it.
// `context` says what a message is and who sent it (card:<sender id>): it can't pass as another.

const CURVE = { name: 'ECDH', namedCurve: 'P-256' }

/** A new key pair for sharing, as text: { publicKey, privateKey }. */
export async function newShareKeys() {
  const pair = await subtle().generateKey(CURVE, true, ['deriveBits'])
  return {
    publicKey: toB64u(await subtle().exportKey('raw', pair.publicKey)),
    privateKey: toB64u(await subtle().exportKey('pkcs8', pair.privateKey)),
  }
}

async function sharedKey({ privateKey, publicKey }) {
  const [own, other] = [fromB64u(privateKey), fromB64u(publicKey)]
  const mine = await subtle().importKey('pkcs8', own, CURVE, false, ['deriveBits'])
  const theirs = await subtle().importKey('raw', other, CURVE, false, [])
  const bits = await subtle().deriveBits({ name: 'ECDH', public: theirs }, mine, 256)
  return hkdf(bits, 'henryli.dev gym friends v1', 'aes')
}

/** Encrypt `value` for a friend. `keys` is your privateKey and their publicKey. */
export async function sealFor(keys, context, value) {
  const plain = enc.encode(JSON.stringify(value))
  return `e1.${toB64u(await seal(await sharedKey(keys), plain, enc.encode(context)))}`
}

/** Open what a friend sealed for you. Throws if it's from someone else or was changed. */
export async function openFrom(keys, context, data) {
  const plain = await open(await sharedKey(keys), fromB64u(data.slice(3)), enc.encode(context))
  return JSON.parse(dec.decode(plain))
}

// Wrapping the master secret --------------------------------------------------------------------

const WRAP_AAD = enc.encode('henryli.dev gym master v1')

async function wrap(key, master) {
  return toB64u(await seal(key, master, WRAP_AAD))
}

async function unwrap(key, wrapped) {
  return open(key, fromB64u(wrapped), WRAP_AAD)
}

/** The salt passkeys are asked to turn into a secret (their PRF input). Same for everyone. */
export async function prfSalt() {
  return new Uint8Array(await subtle().digest('SHA-256', enc.encode('henryli.dev gym vault v1')))
}

const prfKey = (output) => hkdf(new Uint8Array(output), 'henryli.dev gym passkey wrap v1', 'aes')

export const wrapWithPrf = async (master, output) => wrap(await prfKey(output), master)
export const unwrapWithPrf = async (wrapped, output) => unwrap(await prfKey(output), wrapped)

// Recovery codes: 160 random bits as 32 letters and digits (no 0/O, 1/I/L, U), in groups of 4.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ' // 30 symbols; 32 of them ≈ 157 bits

export function newRecoveryCode() {
  const bytes = randomBytes(64)
  const chars = []
  for (const b of bytes) {
    if (b < 240) chars.push(ALPHABET[b % 30]) // drop 240–255 so every symbol is equally likely
    if (chars.length === 32) break
  }
  if (chars.length < 32) return newRecoveryCode()
  return chars.join('').match(/.{4}/g).join('-')
}

/** A typed recovery code, tidied: case, spaces and dashes don't matter. Null if it can't be one. */
export function normaliseCode(text) {
  const s = String(text || '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
  return s.length === 32 && [...s].every((c) => ALPHABET.includes(c)) ? s : null
}

const ITERATIONS = 200_000

async function codeKey(code, salt) {
  const base = await subtle().importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/** Lock the master secret with a recovery code: { salt, wrapped }. */
export async function wrapWithCode(master, code) {
  const clean = normaliseCode(code)
  if (!clean) throw new RangeError('That isn’t a recovery code.')
  const salt = randomBytes(16)
  return { salt: toB64u(salt), wrapped: await wrap(await codeKey(clean, salt), master) }
}

/** The master secret from a recovery code, or null if the code is wrong. */
export async function unwrapWithCode({ salt, wrapped }, code) {
  const clean = normaliseCode(code)
  if (!clean) return null
  try {
    return await unwrap(await codeKey(clean, fromB64u(salt)), wrapped)
  } catch {
    return null
  }
}
