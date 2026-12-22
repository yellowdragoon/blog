// "How did it go?" after a session: what the coach is told, and turning its answer into changes to
// your plan. The coach never rewrites the plan here. It returns a short list of changes, each of
// which you can take or leave, and applyChanges makes only those. Pure, like coach-prompt.mjs.
import * as z from 'zod/v4'
import { jsonIn } from './coach-prompt.mjs'
import { cleanProgramme, nextTarget } from './programme.mjs'
import { roundKg, summariseSets } from './workout.mjs'

export const FEEDBACK_MAX = 2000
const ACTIONS = ['weight', 'edit', 'swap', 'add', 'remove']

export const FEEDBACK_SYSTEM = `You are an experienced strength and hypertrophy coach. The person has just finished a gym session and told you how it went, usually by talking, so expect informal words and misheard exercise names. Decide what, if anything, to change in their plan.

How the app works:
- The plan is days of exercises, each with sets and a rep range. The app sets each session's weight itself: at a weight, they add reps until every set reaches repMax, then add incrementKg and restart at repMin. You are shown what it will set next time.
- You answer with a short list of changes. Anything you don't list stays exactly as it is.

The changes you can make, one item each:
- "weight": set the weight for the next session of "ex" ("kg"), when what they said means the app's own next weight is wrong. The app carries on from there.
- "edit": change sets, repMin, repMax, incrementKg, restSec or note of "ex". Give only the fields that change, and null for the rest.
- "swap": replace "ex" with "newEx" for good. Give "kg", a sensible first weight from their history (0 if it is a bodyweight exercise). Sets, reps and rest carry over, and incrementKg suits the new exercise's equipment, unless you give new ones.
- "add": add "newEx" to the end of the day. Give kg, sets, repMin, repMax, incrementKg and restSec.
- "remove": take "ex" out of the day.

Rules:
- Do what they ask, and otherwise change as little as possible. One hard or easy day is not a reason to redesign anything. If nothing needs changing, return no changes and say why.
- "Too easy" usually means a bigger jump in weight than the app was going to make (about 5–10% above what they lifted, in steps their equipment has), not more sets. If the app's own next step already covers it, leave it and say so.
- If they disliked an exercise, swap it for one that trains the same muscles with their equipment.
- If an exercise is on several days and they mean all of them, list a change for each day.
- If they mention pain, don't add load to it: swap or lighten the exercise, and tell them to see a professional if it is sharp or doesn't settle. Don't diagnose.
- If they want something these changes can't do (a different split, days per week, running), don't approximate it: tell them to draft a new plan on the Plan page.
- Use only the day ids and exercise ids you are given.
- "reply" is one to three short sentences to them in plain British English, without hype. "why" is one short sentence for each change.`

export function feedbackSchema(dayIds, exerciseIds) {
  const int = z.number().int().nullable()
  return z.object({
    reply: z.string(),
    changes: z.array(
      z.object({
        action: z.enum(ACTIONS),
        day: z.enum(dayIds),
        ex: z.enum(exerciseIds).nullable().describe('the exercise in the plan; null for "add"'),
        newEx: z.enum(exerciseIds).nullable().describe('for "swap" and "add"'),
        kg: z.number().nullable(),
        sets: int,
        repMin: int,
        repMax: int,
        incrementKg: z.number().nullable(),
        restSec: int,
        note: z.string().nullable(),
        why: z.string(),
      })
    ),
  })
}

/**
 * The session as the coach reads it: what was planned, what was done, what the app will set next,
 * and the few sessions before. `day` is the programme day it was, if any.
 */
export function sessionText(workout, { day, histories, names }) {
  const name = (id) => `${names[id] || id} (${id})`
  const lines = [
    `Date: ${workout.date}. Day: ${day ? `${day.name} (${day.id})` : 'not a plan day'}`,
  ]
  for (const e of workout.entries) {
    const plan = day?.exercises.find((p) => p.ex === e.ex)
    const before = (histories[e.ex] || []).filter((d) => d.date < workout.date)
    lines.push(`- ${name(e.ex)}${e.for ? `, done today instead of ${name(e.for)}` : ''}`)
    if (plan) lines.push(`  Planned: ${plan.sets} × ${plan.repMin}–${plan.repMax}`)
    lines.push(`  Done: ${summariseSets(e.sets) || 'nothing'}`)
    if (before.length)
      lines.push(
        `  Before: ${before
          .slice(0, 3)
          .map((d) => `${d.date} ${summariseSets(d.sets)}`)
          .join('; ')}`
      )
    if (plan && e.sets.length) {
      const t = nextTarget(plan, [{ date: workout.date, sets: e.sets }, ...before])
      lines.push(`  The app will set next time: ${t.kg} kg × ${t.reps.join(', ')}`)
    }
  }
  for (const p of day?.exercises || []) {
    if (!workout.entries.some((e) => e.ex === p.ex || e.for === p.ex))
      lines.push(`- ${name(p.ex)}: planned but not done`)
  }
  return lines.join('\n')
}

/** The user message for the coach. The device builds the input; see feedbackInput in derive.mjs. */
export function feedbackRequest({ profile, exercises, plan, session, feedback }) {
  const days = plan.days.map(({ id, name, focus, exercises }) => ({ id, name, focus, exercises }))
  const earlier = (plan.adjusted || []).slice(-5)
  return [
    `## The person\nGoals: ${profile.goals || '(not given)'}\nEquipment: ${profile.equipment || '(not given)'}\nNotes: ${profile.notes || '(none)'}`,
    `## Exercises you may use (id | name | muscle | equipment | last done)\n${exercises
      .map((e) => [e.id, e.name, e.muscle, e.equipment, e.last || '–'].join(' | '))
      .join('\n')}`,
    `## Their plan\n${JSON.stringify(days)}`,
    ...(earlier.length
      ? [
          `## Changes made after earlier sessions\n${earlier
            .map((a) => `${a.date}: they said “${a.said}”. Changed: ${a.changes.join('; ')}`)
            .join('\n')}`,
        ]
      : []),
    `## The session they just did\n${session}`,
    `## What they said about it\n${feedback}`,
  ].join('\n\n')
}

export function howToAnswerFeedback({ plan, exercises }) {
  const schema = z.toJSONSchema(
    feedbackSchema(
      plan.days.map((d) => d.id),
      exercises.map((e) => e.id)
    )
  )
  delete schema.$schema
  return `## How to answer\nReply with a single JSON object in one \`\`\`json code block, matching this JSON Schema (every field required; null where a field doesn't apply):\n${JSON.stringify(schema)}`
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const number = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

/** The coach's answer, tidied: { reply, changes }. Whether each change fits is applyChanges' job. */
export function cleanAnswer(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.changes))
    throw new RangeError('That isn’t an answer from the coach.')
  return {
    reply: text(input.reply, 1000),
    changes: input.changes
      .filter((c) => c && ACTIONS.includes(c.action) && typeof c.day === 'string')
      .slice(0, 20)
      .map((c) => ({
        action: c.action,
        day: c.day,
        ex: text(c.ex, 80) || null,
        newEx: text(c.newEx, 80) || null,
        kg: number(c.kg),
        sets: number(c.sets),
        repMin: number(c.repMin),
        repMax: number(c.repMax),
        incrementKg: number(c.incrementKg),
        restSec: number(c.restSec),
        note: typeof c.note === 'string' ? text(c.note, 300) : null,
        why: text(c.why, 300),
      })),
  }
}

export const readAnswer = (reply) => cleanAnswer(jsonIn(reply))

const FIELDS = ['sets', 'repMin', 'repMax', 'incrementKg', 'restSec', 'note']
const given = (change, fields = FIELDS) =>
  Object.fromEntries(fields.filter((f) => change[f] !== null).map((f) => [f, change[f]]))

const range = (e) => (e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`)
const kgText = (kg) => (kg ? `${kg} kg` : 'bodyweight')

/** The exercise as stored, so what you're shown is what you'll get; null if it isn't usable. */
const tidy = (item) =>
  cleanProgramme({ days: [{ id: 'x', exercises: [item] }] })?.days[0].exercises[0] || null

/** One change worked out against `day`: { exercises, text } or null when it doesn't fit. */
function change(day, c, { names, known, lastKg, stepOf, date }) {
  const name = (id) => names[id] || id
  const at = day.exercises.findIndex((e) => e.ex === c.ex)
  const was = day.exercises[at]
  const has = (id) => day.exercises.some((e) => e.ex === id)
  const put = (item) => day.exercises.map((e, i) => (i === at ? item : e))
  const next = (kg) => ({ kg: roundKg(kg), after: date })

  if (c.action === 'add' || c.action === 'swap') {
    if (!c.newEx || !known(c.newEx) || has(c.newEx) || (c.action === 'swap' && !was)) return null
    if (c.action === 'add' && day.exercises.length >= 12) return null
    // With no weight given, your own history decides; with neither, there's nothing to start from.
    const kg = c.kg ?? lastKg(c.newEx)
    if (kg === null || kg < 0) return null
    const base = was
      ? { sets: was.sets, repMin: was.repMin, repMax: was.repMax, restSec: was.restSec }
      : { sets: 3, repMin: 8, repMax: 12, restSec: 90 }
    const item = tidy({
      ...base,
      incrementKg: stepOf(c.newEx),
      ...given(c),
      ex: c.newEx,
      startKg: kg,
      ...(c.kg === null ? {} : { next: next(kg) }),
    })
    if (!item) return null
    const what = `${item.sets} × ${range(item)}, starting at ${kgText(item.startKg)}`
    return c.action === 'add'
      ? { exercises: [...day.exercises, item], text: `Add ${name(c.newEx)}: ${what}` }
      : { exercises: put(item), text: `Swap ${name(c.ex)} for ${name(c.newEx)}: ${what}` }
  }
  if (!was) return null
  if (c.action === 'remove') {
    if (day.exercises.length === 1) return null
    return {
      exercises: day.exercises.filter((e) => e !== was),
      text: `Remove ${name(c.ex)}`,
    }
  }
  if (c.action === 'weight') {
    if (c.kg === null || c.kg < 0) return null
    const item = tidy({ ...was, next: next(was.maxKg ? Math.min(c.kg, was.maxKg) : c.kg) })
    return {
      exercises: put(item),
      text: `${name(c.ex)}: ${kgText(item.next.kg)} next time`,
    }
  }
  const item = tidy({ ...was, ...given(c) })
  const parts = []
  if (item.sets !== was.sets) parts.push(`${was.sets} → ${item.sets} sets`)
  if (range(item) !== range(was)) parts.push(`${range(was)} → ${range(item)} reps`)
  if (item.incrementKg !== was.incrementKg)
    parts.push(`${was.incrementKg} → ${item.incrementKg} kg steps`)
  if (item.restSec !== was.restSec) parts.push(`rest ${was.restSec} → ${item.restSec} s`)
  if (item.note !== was.note) parts.push(item.note ? `note “${item.note}”` : 'note removed')
  if (!parts.length) return null
  return { exercises: put(item), text: `${name(c.ex)}: ${parts.join(', ')}` }
}

/**
 * Make the coach's changes to a programme, in order. Returns { programme, results } with one result
 * per change: { text, day, why }, or null for one that doesn't fit the plan (it's left out).
 * `skip` is a Set of indexes you turned down. `date` is the session's: new weights apply after it.
 */
export function applyChanges(programme, changes, { skip = new Set(), ...context }) {
  let days = programme.days
  const results = changes.map((c, i) => {
    const day = days.find((d) => d.id === c.day)
    const made = day && change(day, c, context)
    if (!made) return null
    if (!skip.has(i)) days = days.map((d) => (d === day ? { ...d, exercises: made.exercises } : d))
    return { text: made.text, day: day.name, why: c.why }
  })
  return { programme: { ...programme, days }, results }
}

/**
 * The records that save an adjusted plan. The plan as it was is kept under `undo` with the
 * session's date, so today's workout still shows what was planned, and you can go back. A second
 * change after the same session keeps the first copy: undo goes back to before the session.
 */
export function adjustmentRecords(data, { programme, date, said, changes }) {
  const kept = undoFor(data)
  const undo = kept?.date === date ? kept : { date, programme: data.programme }
  const adjusted = [...(data.programme.adjusted || []), { date, said, changes }]
  return [
    ['programme', cleanProgramme({ ...programme, adjusted })],
    ['undo', undo],
    ['feedback', null],
  ]
}

/** The copy that undoes the last adjustment, if it's of the plan you're on. */
export function undoFor({ undo, programme }) {
  return undo && programme && undo.programme.approvedAt === programme.approvedAt ? undo : null
}

/** The programme `date`'s session was done under: before any change made because of it. */
export function programmeOn(data, date) {
  const undo = undoFor(data)
  const trained = data.workouts[date]?.entries.some((e) => e.sets.length)
  return undo && trained && date <= undo.date ? undo.programme : data.programme
}
