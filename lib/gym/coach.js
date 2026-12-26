// Drafts a training programme from your profile and your logged history: with Groq's free tier
// (GROQ_API_KEY, an open-weight model) when that is set, otherwise with Claude (ANTHROPIC_API_KEY).
// Server-only.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { cleanProgramme } from './programme.mjs'
import {
  FEEDBACK_MAX,
  FEEDBACK_SYSTEM,
  cleanAnswer,
  feedbackRequest,
  feedbackSchema,
  howToAnswerFeedback,
  readAnswer,
} from './feedback.mjs'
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

const cleanExercises = (input) =>
  (Array.isArray(input) ? input : [])
    .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string')
    .slice(0, 500)
    .map((e) => ({
      id: text(e.id, 80),
      name: text(e.name, 120),
      muscle: text(e.muscle, 40),
      equipment: text(e.equipment, 40),
      last: text(e.last, 120),
      custom: Boolean(e.custom),
    }))

/**
 * The coach's input as sent by a device, checked for shape and size. The device worked it out
 * from data the server can't read, so this only guards against nonsense.
 */
export function cleanCoachInput(input) {
  if (!input || typeof input !== 'object' || !input.profile || typeof input.profile !== 'object')
    throw new RangeError('Fill in “About you” first.')
  const exercises = cleanExercises(input.exercises)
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
 * Ask Groq's free tier, through its OpenAI-compatible API, and return the reply's text. The request
 * says how to answer in JSON and the reply is read as the copy/paste flow's is, so any model that
 * writes the JSON will do. Free-tier limits are tight (about 8,000 tokens a minute, counting
 * `maxTokens`), so the reply is capped to fit.
 */
async function askGroq(
  { system, user, maxTokens },
  { env = process.env, fetch = globalThis.fetch }
) {
  const model = env.GROQ_MODEL || GROQ_MODEL
  const res = await groqFetch(
    'chat/completions',
    {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_completion_tokens: maxTokens,
        temperature: 0.4,
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'medium' } : {}),
      }),
    },
    { env, fetch }
  )
  const choice = res?.choices?.[0]
  if (choice?.finish_reason === 'length')
    throw coachError('The coach’s answer came back cut short. Try again.')
  return choice?.message?.content
}

/** POST to Groq and return the JSON answer, with failures explained. */
async function groqFetch(path, init, { env, fetch }) {
  let res
  try {
    res = await fetch(`${env.GROQ_BASE_URL || GROQ_URL}/${path}`, {
      method: 'POST',
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${env.GROQ_API_KEY}` },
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
        'The free coach has hit Groq’s rate limit. Wait a minute and try again. If it keeps happening, you can plan in a Claude chat on the Plan page.',
        429
      )
    if (res.status === 401) throw coachError('The coach’s Groq API key was refused.')
    throw coachError(`The coach couldn’t answer (${res.status}): ${reason}`)
  }
  return body
}

export async function draftWithGroq(input, options = {}) {
  const user = `${requestText(input)}\n\n${howToAnswer(input)}`
  const reply = await askGroq({ system: SYSTEM, user, maxTokens: 5000 }, options)
  try {
    const known = new Set(input.exercises.map((e) => e.id))
    return readPastedPlan(reply, (id) => known.has(id)).programme
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    throw coachError('The coach’s plan couldn’t be read. Try again.')
  }
}

/** Ask Claude for an answer matching `schema`, and return it. */
async function askClaude({ system, user, schema }) {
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
      output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: 'user', content: user }],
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
  if (response.stop_reason === 'refusal') throw coachError('The coach declined to answer.')
  if (response.stop_reason === 'max_tokens')
    throw coachError('The coach’s answer came back cut short. Try again.')
  if (!response.parsed_output) throw coachError('The coach’s answer couldn’t be read. Try again.')
  return response.parsed_output
}

async function draftWithClaude(input) {
  const allowed = input.exercises.map((e) => e.id)
  const answer = await askClaude({
    system: SYSTEM,
    user: requestText(input),
    schema: schemaFor(allowed),
  })
  const programme = cleanProgramme({ ...answer, createdAt: new Date().toISOString() }, (id) =>
    allowed.includes(id)
  )
  if (!programme) throw coachError('The coach’s plan had no usable days. Try again.')
  return programme
}

/** Feedback after a session, as sent by a device (derive.mjs → feedbackInput), checked likewise. */
export function cleanFeedbackInput(input) {
  const exercises = cleanExercises(input?.exercises)
  const ids = new Set(exercises.map((e) => e.id))
  const plan = cleanProgramme(input?.plan, (id) => ids.has(id))
  if (!plan) throw new RangeError('There’s no plan to change yet.')
  const feedback = text(input.feedback, FEEDBACK_MAX).trim()
  if (!feedback) throw new RangeError('Say or type how it went first.')
  const p = input.profile || {}
  return {
    profile: {
      goals: text(p.goals, 1000),
      equipment: text(p.equipment, 1000),
      notes: text(p.notes, 1000),
    },
    exercises,
    plan,
    session: text(input.session, 8000),
    feedback,
  }
}

/** What to change in the plan after a session: { reply, changes } (see feedback.mjs). */
export async function answerFeedback(input, options = {}) {
  const user = feedbackRequest(input)
  if (!groqConfigured(options.env)) {
    const schema = feedbackSchema(
      input.plan.days.map((d) => d.id),
      input.exercises.map((e) => e.id)
    )
    return cleanAnswer(await askClaude({ system: FEEDBACK_SYSTEM, user, schema }))
  }
  const reply = await askGroq(
    {
      system: FEEDBACK_SYSTEM,
      user: `${user}\n\n${howToAnswerFeedback(input)}`,
      maxTokens: 2500,
    },
    options
  )
  try {
    return readAnswer(reply)
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    throw coachError('The coach’s answer couldn’t be read. Try again.')
  }
}

// Groq only: Claude's API doesn't take audio.
export const voiceConfigured = () => groqConfigured()
const VOICE_MODEL = 'whisper-large-v3-turbo'
const AUDIO = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }

/**
 * Turn a recording into text. `audio` is base64, `type` its MIME type, and `names` the exercises
 * likely to come up, which helps it spell them. The recording isn't stored or logged.
 */
export async function transcribe(
  { audio, type, names },
  { env = process.env, fetch = globalThis.fetch } = {}
) {
  const mime = text(type, 60).split(';')[0]
  if (!AUDIO[mime])
    throw new RangeError('This browser’s recordings can’t be read. Type it instead.')
  const bytes = Buffer.from(text(audio, 4_000_000), 'base64')
  if (!bytes.length) throw new RangeError('That recording was empty. Try again.')
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: mime }), `feedback.${AUDIO[mime]}`)
  form.append('model', VOICE_MODEL)
  form.append('language', 'en')
  form.append('response_format', 'json')
  form.append('temperature', '0')
  const vocabulary = (Array.isArray(names) ? names : []).map((n) => text(n, 60)).filter(Boolean)
  if (vocabulary.length)
    form.append('prompt', `Gym session feedback. ${vocabulary.join(', ')}.`.slice(0, 600))
  const body = await groqFetch('audio/transcriptions', { body: form }, { env, fetch })
  return text(body?.text, FEEDBACK_MAX).trim()
}
