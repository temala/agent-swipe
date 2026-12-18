import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSwipeDetector, mouseButtonMove } from '../../src/renderer/input/swipe'

describe('mouseButtonMove', () => {
  it('maps the mouse back/forward side buttons to previous/next desktop', () => {
    expect(mouseButtonMove(3)).toBe(-1)
    expect(mouseButtonMove(4)).toBe(1)
  })
  it('ignores left, middle and right buttons', () => {
    expect(mouseButtonMove(0)).toBeNull()
    expect(mouseButtonMove(1)).toBeNull()
    expect(mouseButtonMove(2)).toBeNull()
  })
})

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createSwipeDetector', () => {
  it('fires once when horizontal deltas pass the threshold', () => {
    const calls: number[] = []
    const feed = createSwipeDetector((d) => calls.push(d))
    feed({ deltaX: 60, deltaY: 2 })
    feed({ deltaX: 70, deltaY: 1 })
    expect(calls).toEqual([1])
  })

  it('ignores further deltas during the lock window', () => {
    const calls: number[] = []
    const feed = createSwipeDetector((d) => calls.push(d))
    feed({ deltaX: 130, deltaY: 0 })
    vi.advanceTimersByTime(200)
    feed({ deltaX: 200, deltaY: 0 })
    expect(calls).toEqual([1])
    vi.advanceTimersByTime(300)
    feed({ deltaX: -130, deltaY: 0 })
    expect(calls).toEqual([1, -1])
  })

  it('ignores vertical-dominant scrolling', () => {
    const calls: number[] = []
    const feed = createSwipeDetector((d) => calls.push(d))
    for (let i = 0; i < 10; i++) expect(feed({ deltaX: 30, deltaY: 80 })).toBe(false)
    expect(calls).toEqual([])
  })

  it('resets the accumulation after a pause', () => {
    const calls: number[] = []
    const feed = createSwipeDetector((d) => calls.push(d))
    feed({ deltaX: 100, deltaY: 0 })
    vi.advanceTimersByTime(500)
    feed({ deltaX: 30, deltaY: 0 })
    expect(calls).toEqual([])
  })
})
