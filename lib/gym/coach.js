// Drafts a training programme from your profile and your logged history: with Groq's free tier
// (GROQ_API_KEY, an open-weight model) when that is set, otherwise with Claude (ANTHROPIC_API_KEY).
// Server-only.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { cleanProgramme } from './programme.mjs'
import { SYSTEM, howToAnswer, readPastedPlan, requestText, schemaFor } from './coach-prompt.mjs'

const MODEL = 'claude-opus-5-5'

/** An error worth showing you as it is. */
const coachError = (message, status = 502) =>
  Object.assign(new Error(message), { expose: true, status })

const GROQ_URL = 'https://api.groq.com/openai/v1'
const GROQ_MODEL = 'openai/gpt-oss-120b'

const groqConfigured = (env = process.env) => Boolean(env.GROQ_API_KEY)

export const coachConfigured = () =>
  Boolean(groqConfigured() || process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

/**
 * The coach's input as sent by a device, checked for shape and size. The device worked it out
 * from data the server can't read, so this only guards against nonsense.
 */
export function cleanCoachInput(input) {
  if (!input || typeof input !== 'object' || !input.profile || typeof input.profile !== 'object')
    throw new RangeError('Fill in “About you” first.')
  const exercises = (Array.isArray(input.exercises) ? input.exercises : [])
    .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string')
    .slice(0, 500)
    .map((e) => ({
      id: text(e.id, 80),
      name: text(e.name, 120),
      muscle: text(e.muscle, 40),
      equipment: text(e.equipment, 40),
      custom: Boolean(e.custom),
    }))
  if (!exercises.length) throw new RangeError('No exercises to plan with.')
  const ids = new Set(exercises.map((e) => e.id))
  const current =
    input.current && typeof input.current === 'object'
      ? cleanProgramme(input.current, (id) => ids.has(id))
      : null
  const p = input.profile
  return {
    profile: {
      goals: text(p.goals, 2000),
      equipment: text(p.equipment, 2000),
      notes: text(p.notes, 2000),
      gymDays: Number(p.gymDays) || 3,
      runDays: Number(p.runDays) || 0,
      sessionMinutes: Number(p.sessionMinutes) || 60,
      bodyweightKg: Number(p.bodyweightKg) || null,
    },
    exercises,
    historyText: text(input.historyText, 30000),
    current,
    feedback: text(input.feedback, 2000),
    mode: input.mode === 'review' ? 'review' : 'new',
  }
}

/**
 * Ask Claude for a programme. `mode` is 'new' or 'review'; `current` is the programme being
 * revised (the active one, or the draft being redone) and `feedback` is what you asked to change.
 * Returns a cleaned programme (not yet approved).
 */
export async function draftProgramme(input) {
  return groqConfigured() ? draftWithGroq(input) : draftWithClaude(input)
}

/**
 * Groq's free tier, through its OpenAI-compatible API. It gets the same request as the copy/paste
 * flow and its reply is read the same way, so any model that writes the JSON will do.
 * Free-tier limits are tight (about 8,000 tokens a minute), so the reply is capped to fit.
 */
export async function draftWithGroq(input, { env = process.env, fetch = globalThis.fetch } = {}) {
  const model = env.GROQ_MODEL || GROQ_MODEL
  let res
  try {
    res = await fetch(`${env.GROQ_BASE_URL || GROQ_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `${requestText(input)}\n\n${howToAnswer(input)}` },
        ],
        max_completion_tokens: 5000,
        temperature: 0.4,
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'medium' } : {}),
      }),
      // Must finish inside the route's 60-second limit.
      signal: AbortSignal.timeout(55_000),
    })
  } catch (e) {
    if (e?.name === 'TimeoutError')
      throw coachError('The coach took too long this time. Try again.', 504)
    console.error('Groq request failed', e?.name, e?.message)
    throw coachError('Couldn’t reach the coach (Groq). Try again.')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const reason = body?.error?.message || res.statusText
    console.error('Groq request failed', res.status, reason)
    if (res.status === 429)
      throw coachError(
        'The free coach has hit Groq’s rate limit. Try again later, or plan in a Claude chat below.',
        429
      )
    if (res.status === 401) throw coachError('The coach’s Groq API key was refused.')
    throw coachError(`The coach couldn’t answer (${res.status}): ${reason}`)
  }
  const choice = body?.choices?.[0]
  if (choice?.finish_reason === 'length')
    throw coachError('The plan came back cut short. Try again.')
  try {
    const known = new Set(input.exercises.map((e) => e.id))
    return readPastedPlan(choice?.message?.content, (id) => known.has(id)).programme
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    throw coachError('The coach’s plan couldn’t be read. Try again.')
  }
}

async function draftWithClaude(input) {
  const allowed = input.exercises.map((e) => e.id)

  // Must finish inside the route's 60-second limit, so no retries and a hard stop at 55 seconds.
  const client = new Anthropic({ timeout: 55_000, maxRetries: 0 })
  let response
  try {
    response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: betaZodOutputFormat(schemaFor(allowed)) },
      system: SYSTEM,
      messages: [{ role: 'user', content: requestText(input) }],
    })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError)
      throw coachError('The coach is busy. Try again in a minute.', 429)
    if (e instanceof Anthropic.AuthenticationError)
      throw coachError('The coach’s API key was refused.')
    if (e instanceof Anthropic.APIConnectionTimeoutError)
      throw coachError('The coach took too long this time. Try again.', 504)
    if (e instanceof Anthropic.APIError) {
      // Keep the API's own reason: a bare status code says nothing about what to fix.
      const reason = e.error?.error?.message || e.message
      console.error('Coach request failed', e.status, e.requestID, reason)
      throw coachError(`The coach couldn’t answer (${e.status ?? 'network'}): ${reason}`)
    }
    throw e
  }
  if (response.stop_reason === 'refusal') throw coachError('The coach declined to write a plan.')
  if (response.stop_reason === 'max_tokens')
    throw coachError('The plan came back cut short. Try again.')
  if (!response.parsed_output) throw coachError('The coach’s plan couldn’t be read. Try again.')
  const programme = cleanProgramme(
    { ...response.parsed_output, createdAt: new Date().toISOString() },
    (id) => allowed.includes(id)
  )
  if (!programme) throw coachError('The coach’s plan had no usable days. Try again.')
  return programme
}
