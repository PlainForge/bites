import { m, useMotionValueEvent, useReducedMotion, useSpring } from 'motion/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

const C = 160
const TAU = Math.PI * 2

const at = (angle: number, radius: number): [number, number] => [
  C + radius * Math.sin(angle),
  C - radius * Math.cos(angle),
]
const pt = (angle: number, radius: number) => at(angle, radius).map((n) => n.toFixed(2)).join(' ')

/** Closed outline whose radius ripples, for hand-poured looking icing. */
function ripple(radius: number, depth: number, waves: number): string {
  const steps = 120
  return `M${Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * TAU
    return pt(a, radius + depth * Math.sin(a * waves))
  }).join('L')}Z`
}

const ICING = ripple(138, 3.5, 11) + ripple(90, 3, 7)

const SPRINKLE_COLORS = ['#ffc2d4', '#ffe08a', '#b9eccf', '#ffffff', '#cfc4ff']
const SPRINKLES = Array.from({ length: 40 }, (_, i) => {
  // Golden angle steps spread them evenly without looking like a grid.
  const [x, y] = at(i * 2.39996, 101 + ((i * 17) % 28))
  return { x, y, turn: (i * 67) % 180, color: SPRINKLE_COLORS[i % SPRINKLE_COLORS.length] }
})

// Drawn clockwise like the wedge in eatenPath. Opposite directions would cancel out where they overlap.
const circle = (angle: number, radius: number, r: number) => {
  const [x, y] = at(angle, radius)
  return `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`
}

const TOOTH = 17
const TOOTH_ANGLE = TOOTH / 114

/** The eaten part: a wedge running clockwise from the top, with tooth marks at both ends. */
function eatenPath(share: number): string {
  if (share <= 0.0005) return ''
  if (share >= 0.9995) return circle(0, 0, C)
  const angle = share * TAU
  const inset = Math.min(TOOTH_ANGLE, angle / 2)
  const tooth = Math.max(4, TOOTH * Math.min(1, angle / (2 * TOOTH_ANGLE)))
  const from = inset
  const to = angle - inset
  const teeth = [from, to].flatMap((a) => [84, 105, 126, 147].map((r) => circle(a, r, tooth))).join('')
  if (to - from < 0.001) return teeth
  const large = to - from > Math.PI ? 1 : 0
  return `M${C} ${C}L${pt(from, 170)}A170 170 0 ${large} 1 ${pt(to, 170)}Z${teeth}`
}

const CRUMBS = Array.from({ length: 9 }, (_, i) => ({
  dx: Math.cos(i * 2.4) * (34 + ((i * 13) % 30)),
  dy: Math.sin(i * 2.4) * 30 - 14,
  size: 5 + (i % 3) * 3,
  color: ['#f3d3a4', '#9cc8ff', ...SPRINKLE_COLORS][i % 7],
}))

interface Props {
  /** How much of the day's limit is used, 0 to 1. */
  share: number
  children?: ReactNode
}

/** A doughnut that gets eaten as the day's calories are used up. */
export function Donut({ share, children }: Props) {
  const target = Math.min(1, Math.max(0, share))
  const reduced = useReducedMotion()
  const eaten = useRef<SVGPathElement>(null)
  const previous = useRef(target)
  const [bite, setBite] = useState({ count: 0, at: 0 })

  // The mask is redrawn directly so each frame skips React.
  const spring = useSpring(target, { stiffness: 130, damping: 15 })
  useMotionValueEvent(spring, 'change', (v) => eaten.current?.setAttribute('d', eatenPath(v)))

  useEffect(() => {
    if (reduced) spring.jump(target)
    else spring.set(target)
    if (target > previous.current && !reduced) setBite((b) => ({ count: b.count + 1, at: target * TAU }))
    previous.current = target
  }, [target, reduced, spring])

  const [crumbX, crumbY] = at(bite.at, 114)

  return (
    <div className="donut">
      <m.div
        key={bite.count}
        className="donut-body"
        initial={bite.count ? { scale: 0.93, rotate: -2.5 } : false}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 9 }}
      >
        <svg viewBox="0 0 320 320" aria-hidden="true">
          <mask id="uneaten" maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="320">
            <rect width="320" height="320" fill="#fff" />
            <path ref={eaten} d={eatenPath(spring.get())} fill="#000" />
          </mask>
          <circle cx={C} cy={C} r="156" fill="#fff" />
          <circle cx={C} cy={C} r="114" fill="none" stroke="#e6f0ff" strokeWidth="60" />
          <g mask="url(#uneaten)">
            <circle cx={C} cy={C} r="114" fill="none" stroke="#e9c08a" strokeWidth="66" />
            <circle cx={C} cy={C - 2} r="114" fill="none" stroke="#f7dcb4" strokeWidth="60" />
            <path d={ICING} fill="#9cc8ff" fillRule="evenodd" />
            <path
              d={`M${pt(-1.15, 127)}A127 127 0 0 1 ${pt(-0.35, 127)}`}
              fill="none"
              stroke="#d3e7ff"
              strokeWidth="7"
              strokeLinecap="round"
            />
            {SPRINKLES.map((s, i) => (
              <rect
                key={i}
                x={s.x - 6}
                y={s.y - 2.25}
                width="12"
                height="4.5"
                rx="2.25"
                fill={s.color}
                transform={`rotate(${s.turn} ${s.x} ${s.y})`}
              />
            ))}
          </g>
        </svg>
      </m.div>
      {bite.count > 0 && (
        <div
          key={`crumbs-${bite.count}`}
          className="crumbs"
          style={{ left: `${(crumbX / 320) * 100}%`, top: `${(crumbY / 320) * 100}%` }}
          aria-hidden="true"
        >
          {CRUMBS.map((c, i) => (
            <m.i
              key={i}
              style={{ width: c.size, height: c.size, background: c.color }}
              initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              animate={{ x: c.dx, y: [0, c.dy, c.dy + 70], scale: 0.5, opacity: [1, 1, 0] }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
            />
          ))}
        </div>
      )}
      <div className="donut-hole">{children}</div>
    </div>
  )
}
