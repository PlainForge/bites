import { useMotionValueEvent, useReducedMotion, useSpring } from 'motion/react'
import { useEffect, useRef } from 'react'

const format = (n: number) => Math.max(0, Math.round(n)).toLocaleString()

/** Counts to its new value. Screen readers get the final number only. */
export function AnimatedNumber({ value }: { value: number }) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const spring = useSpring(value, { stiffness: 140, damping: 20 })
  useMotionValueEvent(spring, 'change', (v) => {
    if (ref.current) ref.current.textContent = format(v)
  })
  useEffect(() => {
    if (reduced) spring.jump(value)
    else spring.set(value)
  }, [value, reduced, spring])

  return (
    <>
      <span ref={ref} aria-hidden="true">
        {format(spring.get())}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  )
}
