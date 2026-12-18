import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepActive } from '../../src/main/keep-active/index'
import { nextStopTime } from '../../src/main/keep-active/schedule'
import { registerKeepActiveShortcut } from '../../src/main/shortcuts'

describe('nextStopTime', () => {
  it('is today at the stop hour when before it', () => {
    expect(nextStopTime(new Date(2026, 11, 18, 17, 59), 18)).toEqual(new Date(2026, 11, 18, 18, 0))
  })
  it('is tomorrow when the stop hour has passed', () => {
    expect(nextStopTime(new Date(2026, 11, 18, 18, 0), 18)).toEqual(new Date(2026, 11, 19, 18, 0))
  })
})

describe('KeepActive', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 18, 17, 58, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('nudges the mouse +1 / -1 every 30 s', () => {
    const nudges: number[] = []
    const ka = new KeepActive({ nudge: (dx) => nudges.push(dx) }, { intervalMs: 30000, stopHour: 18 })
    ka.start()
    expect(nudges).toEqual([1])
    vi.advanceTimersByTime(30000)
    vi.advanceTimersByTime(30000)
    expect(nudges).toEqual([1, -1, 1])
    ka.stop()
  })

  it('stops by itself at the stop hour and reports the change', () => {
    const changes: boolean[] = []
    const ka = new KeepActive({ nudge: () => {} }, { intervalMs: 30000, stopHour: 18 })
    ka.on('change', (a: boolean) => changes.push(a))
    ka.start()
    vi.advanceTimersByTime(2 * 60 * 1000)
    expect(ka.active).toBe(false)
    expect(changes).toEqual([true, false])
  })

  it('toggle flips the state', () => {
    const ka = new KeepActive({ nudge: () => {} }, { intervalMs: 30000, stopHour: 18 })
    expect(ka.toggle()).toBe(true)
    expect(ka.toggle()).toBe(false)
  })

  it('keeps running if the driver throws', () => {
    const ka = new KeepActive({ nudge: () => { throw new Error('no access') } }, { intervalMs: 30000, stopHour: 18 })
    expect(() => ka.start()).not.toThrow()
    expect(ka.active).toBe(true)
    ka.stop()
  })
})

describe('registerKeepActiveShortcut', () => {
  it('returns false without throwing when the key is taken', () => {
    const ka = new KeepActive({ nudge: () => {} }, { intervalMs: 30000, stopHour: 18 })
    const gs = { register: vi.fn(() => false) }
    expect(registerKeepActiveShortcut(ka, gs)).toBe(false)
    expect(gs.register).toHaveBeenCalledWith('Control+Alt+K', expect.any(Function))
  })
  it('toggles keep-active when the key is pressed', () => {
    const ka = new KeepActive({ nudge: () => {} }, { intervalMs: 30000, stopHour: 18 })
    let cb: () => void = () => {}
    registerKeepActiveShortcut(ka, { register: (_k: string, f: () => void) => ((cb = f), true) })
    cb()
    expect(ka.active).toBe(true)
    ka.stop()
  })
})
