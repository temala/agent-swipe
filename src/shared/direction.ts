import type { StoreState } from './types'

export interface EdgeArrow {
  distance: number
  state: 'done' | 'needs-you'
  terminalId: string
}

/** Which way to swipe: for each side, the nearest unseen terminal; needs-you beats done. */
export function edgeArrows(s: StoreState): { left?: EdgeArrow; right?: EdgeArrow } {
  const out: { left?: EdgeArrow; right?: EdgeArrow } = {}
  s.desktops.forEach((d, i) => {
    if (i === s.current) return
    for (const id of d.terminalIds) {
      const t = s.terminals[id]
      if (!t?.unseen || (t.state !== 'done' && t.state !== 'needs-you')) continue
      const side = i < s.current ? 'left' : 'right'
      const cand: EdgeArrow = { distance: Math.abs(i - s.current), state: t.state, terminalId: id }
      const cur = out[side]
      const better =
        !cur ||
        (cand.state === 'needs-you' && cur.state === 'done') ||
        (cand.state === cur.state && cand.distance < cur.distance)
      if (better) out[side] = cand
    }
  })
  return out
}
