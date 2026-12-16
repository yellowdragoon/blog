import { useRef, useState } from 'react'

// Small SVG charts for /gym. One series each, in the series-1 blue (validated against the light
// surface and the site's black dark surface). Thin marks, rounded data ends on the baseline,
// recessive grid, a tooltip on hover or tap, and a table view for every chart.

const MARK = 'fill-[#257de0] dark:fill-[#338ced]'
const LINE = 'stroke-[#257de0] dark:stroke-[#338ced]'
const GRID = 'stroke-gray-200 dark:stroke-gray-800'
const AXIS_TEXT = 'fill-gray-500 text-[10px]'

/** A nice round top for an axis: 0–max in 3–5 steps. */
function niceMax(max) {
  if (max <= 0) return { top: 1, step: 1 }
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)
  return { top: Math.ceil(max / step) * step, step }
}

/** A bar with a 4px rounded top, anchored square on the baseline. */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

function Tooltip({ tip }) {
  if (!tip) return null
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs text-white shadow-md dark:bg-gray-100 dark:text-gray-900"
      style={{
        left: `${Math.min(80, Math.max(20, tip.x))}%`,
        top: `${tip.y}%`,
      }}
      role="status"
    >
      {tip.text}
    </div>
  )
}

export function TableView({ caption, columns, rows }) {
  return (
    <details className="mt-1 text-xs text-gray-500">
      <summary className="cursor-pointer">Show as table</summary>
      <table className="mt-1 w-full text-left tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} className="py-0.5 pr-3 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((v, i) => (
                <td key={i} className="py-0.5 pr-3">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/**
 * Vertical bars over time. `data`: [{ key, label (axis, may be ''), value, tip }].
 */
export function BarChart({ data, height = 120, title }) {
  const [hover, setHover] = useState(null)
  const W = 320
  const pad = { l: 24, r: 4, t: 8, b: 18 }
  const { top, step } = niceMax(Math.max(...data.map((d) => d.value)))
  const plotH = height - pad.t - pad.b
  const slot = (W - pad.l - pad.r) / data.length
  const barW = Math.max(2, slot - 2) // 2px surface gap between bars
  const y = (v) => pad.t + plotH - (v / top) * plotH
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
  const tip = hover === null ? null : data[hover]

  return (
    <div className="relative" onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full" role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={GRID} strokeWidth="1" />
            <text x={pad.l - 4} y={y(t) + 3} textAnchor="end" className={AXIS_TEXT}>
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + (slot - barW) / 2
          return (
            <g key={d.key}>
              <path
                d={barPath(x, y(d.value), barW, plotH + pad.t - y(d.value))}
                className={`${MARK} ${hover !== null && hover !== i ? 'opacity-50' : ''}`}
              />
              {d.label && (
                <text x={x + barW / 2} y={height - 4} textAnchor="middle" className={AXIS_TEXT}>
                  {d.label}
                </text>
              )}
              {/* Hit target: the whole column, bigger than the bar. */}
              <rect
                x={pad.l + i * slot}
                y={pad.t}
                width={slot}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            </g>
          )
        })}
      </svg>
      {tip && (
        <Tooltip
          tip={{
            x: ((pad.l + (hover + 0.5) * slot) / W) * 100,
            y: (y(tip.value) / height) * 100,
            text: tip.tip,
          }}
        />
      )}
    </div>
  )
}

/**
 * Horizontal bars with a shaded target band. `rows`: [{ key, label, value }]; `band`: [lo, hi].
 */
export function BandBars({ rows, band, unit = '', title }) {
  const max = Math.max(band[1] * 1.2, ...rows.map((r) => r.value))
  const pct = (v) => `${(v / max) * 100}%`
  return (
    <div role="img" aria-label={title} className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-2 text-sm">
          <span className="w-20 shrink-0 text-gray-700 dark:text-gray-300">{r.label}</span>
          <div className="relative h-5 flex-1">
            <div
              className="absolute inset-y-0 bg-gray-100 dark:bg-gray-900"
              style={{ left: pct(band[0]), width: pct(band[1] - band[0]) }}
              aria-hidden="true"
            />
            <div
              className="absolute inset-y-1 left-0 rounded-r bg-[#257de0] dark:bg-[#338ced]"
              style={{ width: r.value ? pct(r.value) : 0 }}
            />
          </div>
          <span className="w-12 shrink-0 text-right tabular-nums text-gray-700 dark:text-gray-300">
            {r.value}
            {unit}
          </span>
        </div>
      ))}
      <p className="pl-[5.5rem] text-xs text-gray-500">
        Shaded: {band[0]}–{band[1]} sets a week, a common range for growing a muscle.
      </p>
    </div>
  )
}

/**
 * A line over time with a crosshair and tooltip. `points`: [{ date, value, tip }] oldest first.
 * The latest value is labelled at the end of the line. `format` writes a value (default: as is + unit).
 */
export function LineChart({ points, height = 110, title, unit = '', format }) {
  const show = format || ((v) => `${v}${unit}`)
  const tick = format || ((v) => v)
  const [hover, setHover] = useState(null)
  const ref = useRef(null)
  const W = 320
  const pad = { l: 30, r: 56, t: 10, b: 16 }
  const t0 = Date.parse(points[0].date)
  const t1 = Math.max(t0 + 1, Date.parse(points[points.length - 1].date))
  const vals = points.map((p) => p.value)
  const lo0 = Math.min(...vals)
  const hi0 = Math.max(...vals)
  const spread = Math.max(1, hi0 - lo0)
  const lo = Math.max(0, Math.floor((lo0 - spread * 0.15) / 5) * 5)
  const hi = Math.ceil((hi0 + spread * 0.15) / 5) * 5
  const x = (d) => pad.l + ((Date.parse(d) - t0) / (t1 - t0)) * (W - pad.l - pad.r)
  const y = (v) => pad.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (height - pad.t - pad.b)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p.value)}`).join('')
  const last = points[points.length - 1]

  const nearest = (clientX) => {
    const box = ref.current.getBoundingClientRect()
    const vx = ((clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - vx) < Math.abs(x(points[best].date) - vx)) best = i
    })
    setHover(best)
  }
  const h = hover === null ? null : points[hover]
  const fmt = (d) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })

  return (
    <div className="relative" onPointerLeave={() => setHover(null)}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${height}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={title}
        onPointerMove={(e) => nearest(e.clientX)}
        onPointerDown={(e) => nearest(e.clientX)}
      >
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={GRID} strokeWidth="1" />
            <text x={pad.l - 4} y={y(v) + 3} textAnchor="end" className={AXIS_TEXT}>
              {tick(v)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={height - 3} className={AXIS_TEXT}>
          {fmt(points[0].date)}
        </text>
        <text x={W - pad.r} y={height - 3} textAnchor="end" className={AXIS_TEXT}>
          {fmt(last.date)}
        </text>
        <path d={path} fill="none" className={LINE} strokeWidth="2" strokeLinejoin="round" />
        <circle cx={x(last.date)} cy={y(last.value)} r="4" className={MARK} />
        <text
          x={x(last.date) + 7}
          y={y(last.value) + 4}
          className="fill-gray-800 text-[11px] font-semibold dark:fill-gray-200"
        >
          {show(last.value)}
        </text>
        {h && (
          <g>
            <line
              x1={x(h.date)}
              x2={x(h.date)}
              y1={pad.t}
              y2={height - pad.b}
              className="stroke-gray-400"
              strokeWidth="1"
            />
            <circle
              cx={x(h.date)}
              cy={y(h.value)}
              r="5"
              className={`${MARK} stroke-white dark:stroke-black`}
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
      {h && (
        <Tooltip
          tip={{ x: (x(h.date) / W) * 100, y: (y(h.value) / height) * 100 - 4, text: h.tip }}
        />
      )}
    </div>
  )
}
