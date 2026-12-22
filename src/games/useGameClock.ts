import { useCallback, useEffect, useRef, useState } from 'react'

// Count active play time, preserving partial seconds across pauses.
export function useGameClock(running: boolean) {
  const [time, setTime] = useState(0)
  const accumulated = useRef(0)
  const start = useRef<number | null>(null)
  const duration = useCallback(() => Math.floor(accumulated.current +
    (start.current === null ? 0 : performance.now() - start.current)), [])
  const resetClock = useCallback(() => {
    accumulated.current = 0
    if (start.current !== null) start.current = performance.now()
    setTime(0)
  }, [])
  useEffect(() => {
    if (!running) return
    start.current = performance.now()
    const timer = setInterval(() => setTime(Math.floor(duration() / 1000)), 250)
    return () => {
      clearInterval(timer)
      accumulated.current = duration()
      start.current = null
    }
  }, [duration, running])
  return { time, duration, resetClock }
}
