import { EventEmitter } from 'node:events'
import { log } from '../log'
import { nextStopTime } from './schedule'

export interface MouseDriver {
  nudge(dx: number): void
}

export interface KeepActiveOptions {
  intervalMs: number
  stopHour: number
}

/**
 * Keeps the machine and Teams "Available": moves the mouse 1 px back and forth
 * every interval, and stops by itself at stopHour. Emits 'change' (active: boolean).
 */
export class KeepActive extends EventEmitter {
  private timer?: NodeJS.Timeout
  private stopTimer?: NodeJS.Timeout
  private dir = 1
  private _active = false

  constructor(
    private driver: MouseDriver,
    private opts: KeepActiveOptions,
    private hooks: { onStart?: () => void; onStop?: () => void } = {}
  ) {
    super()
  }

  get active(): boolean {
    return this._active
  }

  start(): void {
    if (this._active) return
    this._active = true
    this.dir = 1
    this.tick()
    this.timer = setInterval(() => this.tick(), this.opts.intervalMs)
    const ms = nextStopTime(new Date(), this.opts.stopHour).getTime() - Date.now()
    this.stopTimer = setTimeout(() => this.stop(), ms)
    this.hooks.onStart?.()
    this.emit('change', true)
  }

  stop(): void {
    if (!this._active) return
    this._active = false
    clearInterval(this.timer)
    clearTimeout(this.stopTimer)
    this.hooks.onStop?.()
    this.emit('change', false)
  }

  toggle(): boolean {
    if (this._active) this.stop()
    else this.start()
    return this._active
  }

  private tick(): void {
    try {
      this.driver.nudge(this.dir)
    } catch (e) {
      log('warn', 'keep-active nudge failed', e)
    }
    this.dir = -this.dir
  }
}
