// What the coach is told and how its answer is read. Pure, so it runs in the browser (which
// builds the request from your data) as well as on the server (which passes it to the model).
import * as z from 'zod/v4'
import { cleanProgramme } from './programme.mjs'
import { e1rm, summariseSets } from './workout.mjs'

const DAY_MS = 24 * 60 * 60 * 1000

const daysAgo = (date, now) => Math.round((now - Date.parse(`${date}T12:00:00Z`)) / DAY_MS)

const bestE1rm = (days) =>
  Math.max(0, ...days.flatMap((d) => d.sets.map((s) => e1rm(s.kg, s.reps) || 0)))

/**
 * A compact, readable summary of your training for the model: how often you've trained lately,
 * and for each exercise done in the last six months, how it's going.
 */
export function summariseHistory({ exercises, histories, workouts, now = Date.now() }) {
  const weeks = Array.from({ length: 12 }, () => 0)
  for (const w of workouts) {
    const week = Math.floor(daysAgo(w.date, now) / 7)
    if (week >= 0 && week < weeks.length) weeks[week]++
  }
  const lines = [
    `Workouts per week, most recent week first (last 12 weeks): ${weeks.join(', ')}`,
    `Most recent workout: ${workouts[0]?.date || 'none'}`,
    '',
    'Exercises done in the last 6 months (id | name | sessions in 6 months | last session | best est. 1RM last 3 months | best est. 1RM 3–6 months ago | best est. 1RM ever):',
  ]
  for (const ex of exercises) {
    const all = histories[ex.id] || []
    const recent = all.filter((d) => daysAgo(d.date, now) <= 183)
    if (!recent.length) continue
    const last = recent[0]
    const new3 = recent.filter((d) => daysAgo(d.date, now) <= 91)
    const old3 = recent.filter((d) => daysAgo(d.date, now) > 91)
    lines.push(
      [
        ex.id,
        ex.name,
        recent.length,
        `${last.date}: ${summariseSets(last.sets)}`,
        new3.length ? `${bestE1rm(new3)} kg` : '–',
        old3.length ? `${bestE1rm(old3)} kg` : '–',
        bestE1rm(all) ? `${bestE1rm(all)} kg` : '–',
      ].join(' | ')
    )
  }
  return lines.join('\n')
}

export const SYSTEM = `You are an experienced strength and hypertrophy coach writing a programme for one person who trains on their own and logs every set in an app.

How the app uses your programme:
- Each day is a fixed list of exercises with sets and a rep range. Days run in the order of "rotation", one after another, whatever the calendar says.
- The app progresses weights itself by double progression: at a weight, the person adds reps until every set reaches repMax, then adds incrementKg and starts again at repMin. Missing repMin twice running triggers a ~10% deload. So choose rep ranges and increments that make this work, and do not plan week-by-week weights yourself.
- startKg is used only for an exercise's first session on the plan. Base it on their recent working weights (a little lighter if they have had a break or the exercise is new to them). Use 0 for bodyweight exercises.
- maxKg is the heaviest weight available for that exercise (for example the heaviest dumbbell); leave it out when there is no practical limit.

Rules:
- Use only the exercise ids you are given. Choose exercises the person's equipment supports.
- Fit the number of gym days per week and session length they give. Respect running days: avoid heavy leg work right before a key run where the rotation allows.
- Weight the plan toward their priorities, with enough weekly hard sets for priority muscles (typically 10–20 per muscle per week) and maintenance volume for the rest.
- Order each day sensibly: big compound lifts first, isolation work after.
- incrementKg: 2.5 for barbells and most machines, 1–2 for dumbbells (match the jumps the gym's dumbbells allow), 0 is not allowed.
- Write "summary" (2–3 sentences) and "rationale" (a short explanation of the main choices: split, volume, exercise selection, what changed if you were revising) to the person directly, in plain British English, without hype. Put practical cues (tempo, form, warm-ups) in each exercise's "note" and in "notes".
- If you are revising a plan, keep what is working and change only what their feedback or their progress calls for.

Running:
- If they run at least one day a week, also write "running": a weekly template with one session per running day (kind: easy, tempo, intervals or long; minutes; a description with effort or pace guidance built from their recent paces). Otherwise set it to null.
- Running supports their gym goals rather than competing with them: build aerobic fitness and their 10K steadily, mostly easy running, at most one harder session a week, and increase weekly running time gradually (no more than about 10% a week).
- Runs are recorded on Strava, not in this app, and the app does not progress them: describe how to progress over the coming weeks in the descriptions.`

export function schemaFor(exerciseIds) {
  return z.object({
    name: z.string(),
    summary: z.string(),
    rationale: z.string(),
    notes: z.array(z.string()),
    days: z.array(
      z.object({
        id: z.string().describe('short lowercase id such as "upper-a"'),
        name: z.string().describe('short name such as "Upper A"'),
        focus: z.string(),
        exercises: z.array(
          z.object({
            ex: z.enum(exerciseIds),
            sets: z.number().int(),
            repMin: z.number().int(),
            repMax: z.number().int(),
            startKg: z.number(),
            incrementKg: z.number(),
            maxKg: z.number().nullable(),
            restSec: z.number().int(),
            note: z.string(),
          })
        ),
      })
    ),
    rotation: z.array(z.string()).describe('day ids in the order they are trained'),
    running: z
      .object({
        summary: z.string(),
        sessions: z.array(
          z.object({
            name: z.string(),
            kind: z.enum(['easy', 'tempo', 'intervals', 'long']),
            minutes: z.number().int(),
            description: z.string(),
          })
        ),
      })
      .nullable(),
  })
}

/** The user message for a programme request: who they are, what they may use, how it's going. */
export function requestText({ profile, exercises, historyText, current, feedback, mode }) {
  const library = exercises
    .map(
      (e) =>
        `${e.id} | ${e.name} | ${e.muscle} | ${e.equipment}${e.custom ? ' | added by the person' : ''}`
    )
    .join('\n')

  const parts = [
    `## The person\nGoals: ${profile.goals || '(not given)'}\nGym days per week: ${profile.gymDays}\nRunning days per week: ${profile.runDays}\nSession length: about ${profile.sessionMinutes} minutes\n${profile.bodyweightKg ? `Bodyweight: ${profile.bodyweightKg} kg\n` : ''}Equipment at their gym: ${profile.equipment || '(not given)'}\nOther notes: ${profile.notes || '(none)'}`,
    `## Exercises you may use (id | name | muscle | equipment)\n${library}`,
    `## Their training history\n${historyText}`,
  ]
  if (current) {
    parts.push(
      `## ${mode === 'review' ? 'Their current programme (approved ' + (current.approvedAt || '').slice(0, 10) + ')' : 'The draft they are asking you to revise'}\n${JSON.stringify({ ...current, createdAt: undefined, approvedAt: undefined })}`
    )
  }
  if (feedback) parts.push(`## What they want changed\n${feedback}`)
  parts.push(
    mode === 'review'
      ? 'Review how the current programme is going from their history since it was approved, and write the revised programme.'
      : current
        ? 'Write the revised programme.'
        : 'Write their programme.'
  )
  return parts.join('\n\n')
}

/**
 * The same request as draftProgramme sends, as one block of text to paste into any Claude chat.
 * It ends by asking for the programme as JSON, which readPastedPlan turns back into a draft.
 */
export function planRequestText(input) {
  return [SYSTEM, requestText(input), howToAnswer(input)].join('\n\n')
}

export function howToAnswer(input) {
  const schema = z.toJSONSchema(schemaFor(input.exercises.map((e) => e.id)))
  delete schema.$schema
  return `## How to answer\nTake as long as you need to think it through. Then reply with the programme as a single JSON object in one \`\`\`json code block, matching this JSON Schema (every field required; use null where it allows null):\n${JSON.stringify(schema)}`
}

/** The JSON object in a model's reply (code fence or not). Throws a RangeError if there's none. */
export function jsonIn(reply) {
  const raw = String(reply || '')
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : raw
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end <= start)
    throw new RangeError('That doesn’t contain a plan. Paste Claude’s whole reply, JSON included.')
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch {
    throw new RangeError('The plan’s JSON couldn’t be read. Check you copied all of it.')
  }
}

/**
 * Read a programme pasted back from a Claude chat: the JSON in its reply (code fence or not).
 * Returns { programme, skipped } where skipped lists exercise ids it didn't recognise.
 * Throws a RangeError, with a message for you, if there's no usable programme in it.
 */
export function readPastedPlan(text, knownExercise) {
  const input = jsonIn(text)
  const skipped = [
    ...new Set(
      (Array.isArray(input?.days) ? input.days : [])
        .flatMap((d) => (Array.isArray(d?.exercises) ? d.exercises : []))
        .map((e) => e?.ex)
        .filter((id) => typeof id === 'string' && !knownExercise(id))
    ),
  ]
  const programme = cleanProgramme(
    { ...input, adjusted: [], createdAt: new Date().toISOString() },
    knownExercise
  )
  if (!programme)
    throw new RangeError('That plan had no days with exercises this app knows. Ask Claude again.')
  return { programme, skipped }
}
