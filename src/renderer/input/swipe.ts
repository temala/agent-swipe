/** Mouse side buttons: 3 = Back → previous desktop, 4 = Forward → next desktop. */
export function mouseButtonMove(button: number): -1 | 1 | null {
  return button === 3 ? -1 : button === 4 ? 1 : null
}

/**
 * Turns two-finger horizontal trackpad scrolling (wheel deltaX) into discrete swipes.
 * Returns a feed function; it returns true when the event was consumed as a horizontal gesture.
 */
export function createSwipeDetector(
  onSwipe: (dir: -1 | 1) => void,
  opts: { threshold?: number; lockMs?: number; idleResetMs?: number } = {}
): (e: { deltaX: number; deltaY: number }) => boolean {
  const threshold = opts.threshold ?? 120
  const lockMs = opts.lockMs ?? 450
  const idleResetMs = opts.idleResetMs ?? 250
  let acc = 0
  let lockedUntil = 0
  let lastAt = 0

  return (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return false
    const now = Date.now()
    if (now < lockedUntil) return true
    if (now - lastAt > idleResetMs) acc = 0
    lastAt = now
    acc += e.deltaX
    if (Math.abs(acc) >= threshold) {
      onSwipe(acc > 0 ? 1 : -1)
      acc = 0
      lockedUntil = now + lockMs
    }
    return true
  }
}
