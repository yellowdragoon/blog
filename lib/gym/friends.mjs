// What friends see of each other: a small progress card, made on your device and encrypted for each
// friend (crypto.mjs). No I/O here, so it can be tested on its own.
//
// A card is { name, weeks: [{ week, count }], sessions: [{ date, sets, volume, minutes, records }],
// lifts: [{ name, kg, change, since }] }. Nothing else about your training goes on it.
import { progressOf, workoutsNewestFirst } from './derive.mjs'
import { summariseSession } from './summary.mjs'
import { isDate } from './workout.mjs'

export const MAX_NAME = 40
const MAX = { weeks: 12, sessions: 5, lifts: 6, liftName: 80 }

/** A name (yours, or a list's) as stored, or null if there isn't one. */
export function cleanName(text) {
  if (typeof text !== 'string') return null
  return text.trim().slice(0, MAX_NAME).trim() || null
}

/** Your card as of `today`. `name` is what you chose to be called. */
export function cardOf(data, library, histories, { name, today }) {
  const workouts = workoutsNewestFirst(data).filter((w) => w.date <= today)
  const { weeks, lifts } = progressOf(data, library, histories, today)
  return {
    name,
    weeks,
    sessions: workouts.slice(0, MAX.sessions).map((w) => {
      const { sets, volume, minutes, records } = summariseSession(w, { histories, workouts })
      return { date: w.date, sets, volume, minutes, records: records.length }
    }),
    lifts: lifts.map((lift) => {
      const first = lift.series[0]
      const last = lift.series[lift.series.length - 1]
      const change = Math.round((last.e1rm - first.e1rm) * 10) / 10
      return { name: lift.name, kg: last.e1rm, change, since: first.date }
    }),
  }
}

const isNumber = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
const isCount = (v, hi) => Number.isInteger(v) && isNumber(v, 0, hi)

function cleanWeek(w) {
  return isDate(w?.week) && isCount(w.count, 7) ? { week: w.week, count: w.count } : null
}

function cleanSession(s) {
  if (!isDate(s?.date) || !isCount(s.sets, 2000) || !isNumber(s.volume, 0, 1e9)) return null
  return {
    date: s.date,
    sets: s.sets,
    volume: s.volume,
    minutes: isCount(s.minutes, 1440) ? s.minutes : null,
    records: isCount(s.records, 100) ? s.records : 0,
  }
}

function cleanLift(l) {
  const name = typeof l?.name === 'string' ? l.name.trim().slice(0, MAX.liftName) : ''
  if (!name || !isDate(l.since)) return null
  if (!isNumber(l.kg, 0, 2000) || !isNumber(l.change, -2000, 2000)) return null
  return { name, kg: l.kg, change: l.change, since: l.since }
}

function cleanList(input, max, clean) {
  if (!Array.isArray(input)) return []
  return input.slice(0, max).map(clean).filter(Boolean)
}

/** The items with one per date, oldest first. */
function byDate(items, key) {
  const unique = [...new Map(items.map((x) => [x[key], x])).values()]
  return unique.sort((a, b) => (a[key] < b[key] ? -1 : 1))
}

/** A friend's card, safe to show (their device could send anything), or null if it isn't one. */
export function cleanCard(input) {
  const name = cleanName(input?.name)
  if (!name) return null
  return {
    name,
    weeks: byDate(cleanList(input.weeks, MAX.weeks, cleanWeek), 'week'),
    sessions: byDate(cleanList(input.sessions, MAX.sessions, cleanSession), 'date').reverse(),
    lifts: cleanList(input.lifts, MAX.lifts, cleanLift),
  }
}

// The browsers' own push services. The server calls these addresses, so it accepts no others.
const PUSH_HOST = 'fcm.googleapis.com'
const PUSH_DOMAINS = ['.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com']
const PUSH_KEY = /^[A-Za-z0-9_-]{1,200}=*$/

/** A browser's push subscription as stored: { endpoint, keys: { p256dh, auth } }, or null. */
export function cleanSubscription(input) {
  const { endpoint, keys } = input || {}
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return null
  const url = new URL(endpoint)
  // Written the standard way, so whatever reads it later sees the host checked here.
  if (url.href !== endpoint || url.protocol !== 'https:' || url.port) return null
  if (url.hostname !== PUSH_HOST && !PUSH_DOMAINS.some((d) => url.hostname.endsWith(d))) return null
  const { p256dh, auth } = keys || {}
  if (![p256dh, auth].every((k) => typeof k === 'string' && PUSH_KEY.test(k))) return null
  return { endpoint, keys: { p256dh, auth } }
}
