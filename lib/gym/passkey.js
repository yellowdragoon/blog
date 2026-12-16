// Passkeys, used here only as a place to keep a secret: each one's PRF output (a value only that
// passkey can produce, behind Face ID or your device's unlock) locks a copy of your data's key.
// Sign-in stays with Google or GitHub; nothing here is checked by the server. Browser only.
import { fromB64u, prfSalt, randomBytes, toB64u } from './crypto.mjs'

/** Can this browser make a passkey that can hold a key? (Best guess; trying is the real test.) */
export async function passkeysSupported() {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false
  try {
    const caps = await PublicKeyCredential.getClientCapabilities?.()
    if (caps && 'extension:prf' in caps) return Boolean(caps['extension:prf'])
  } catch {
    // Older browsers: fall through.
  }
  try {
    return Boolean(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

const cancelled = (e) => e?.name === 'NotAllowedError' || e?.name === 'AbortError'

/** The PRF output of one of these passkeys: { credentialId, output }. */
export async function prfFromPasskeys(credentialIds) {
  const salt = await prfSalt()
  let assertion
  try {
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        rpId: location.hostname,
        allowCredentials: credentialIds.map((id) => ({ type: 'public-key', id: fromB64u(id) })),
        userVerification: 'required',
        extensions: { prf: { eval: { first: salt } } },
      },
    })
  } catch (e) {
    throw new Error(
      cancelled(e)
        ? 'The passkey wasn’t used. Try again, or use your recovery code.'
        : `The passkey didn’t work here (${e.message}). Use your recovery code.`
    )
  }
  const out = assertion.getClientExtensionResults().prf?.results?.first
  if (!out) throw new Error('That passkey can’t unlock your data here. Use your recovery code.')
  return { credentialId: toB64u(assertion.rawId), output: new Uint8Array(out) }
}

/** Make a passkey for this site and get its PRF output: { credentialId, output }. */
export async function createPasskey(label) {
  const salt = await prfSalt()
  let cred
  try {
    cred = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: 'Gym', id: location.hostname },
        // A fresh user id each time, so a second passkey doesn't replace the first.
        user: { id: randomBytes(16), name: label, displayName: label },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        extensions: { prf: { eval: { first: salt } } },
      },
    })
  } catch (e) {
    throw new Error(
      cancelled(e) ? 'No passkey was made.' : `Couldn’t make a passkey here (${e.message}).`
    )
  }
  const prf = cred.getClientExtensionResults().prf
  if (!prf?.enabled && !prf?.results?.first)
    throw new Error('This device’s passkeys can’t hold a key. Use your recovery code here instead.')
  const credentialId = toB64u(cred.rawId)
  // Some browsers only give the PRF output when the passkey is used, not when it's made.
  const output = prf.results?.first
    ? new Uint8Array(prf.results.first)
    : (await prfFromPasskeys([credentialId])).output
  return { credentialId, output }
}
