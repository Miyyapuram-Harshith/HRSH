import { memo, useLayoutEffect, useRef, type RefObject } from 'react'
import type { racerPositions } from './positions'

type Racers = ReturnType<typeof racerPositions>

export function RaceKey({ racers, cursor }: {racers: Racers, cursor: number | null}) {
  return <ul className="race-key" aria-label="Friends’ positions">
    {racers.map(p => {
      const gap = p.position - (cursor ?? 0)
      const status = p.finished ? 'Finished' : p.offline ? 'Offline' : cursor === null
        ? p.position + ' typed' : gap === 0 ? 'Level' : Math.abs(gap) + (gap > 0 ? ' ahead' : ' behind')
      return <li key={p.id} style={{color:p.color}} data-position={p.position}>
        <b>{p.number}</b><span>{p.name}</span><strong>{status}</strong>
      </li>
    })}
  </ul>
}

// Measure only the displayed characters. The overlay never takes part in line wrapping.
export const RaceCursors = memo(function RaceCursors({ racers, viewport, start, cursor }: {
  racers: Racers
  viewport: RefObject<HTMLDivElement | null>
  start: number
  cursor: number
}) {
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = viewport.current
    const markers = layer.current
    if (!box || !markers) return
    function place() {
      if (!box || !markers) return
      const counts = new Map<number,number>()
      const points = racers.map(p => {
        if (p.offline || p.finished || p.position < start) return
        const char = box.children[p.position - start] as HTMLElement | undefined
        if (!char) return
        const lane = counts.get(p.position) ?? 0
        counts.set(p.position, lane + 1)
        return {x: char.offsetLeft, y: char.offsetTop - box.scrollTop, height: char.offsetHeight, lane}
      })
      const width = box.clientWidth
      points.forEach((point,i) => {
        const marker = markers.children[i] as HTMLElement
        marker.hidden = !point
        if (!point) return
        const {x,y,height,lane} = point
        const count = counts.get(racers[i].position)!
        // At a tie split the caret into colored segments. The matching key names every racer.
        marker.style.transform = `translate3d(${x}px,${y + height * lane/count}px,0)`
        marker.style.height = height/count + 'px'
        marker.dataset.side = x > width - 16 ? 'left' : 'right'
        marker.dataset.tied = String(count > 1)
      })
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(box)
    box.addEventListener('scroll', place)
    return () => {observer.disconnect(); box.removeEventListener('scroll', place)}
  }, [racers, start, cursor, viewport])
  return <div ref={layer} className="race-cursors" aria-hidden="true">
    {racers.map(p => <i key={p.id} data-name={p.name} data-position={p.position}
      data-number={p.number} style={{color:p.color}}/>)}
  </div>
})
