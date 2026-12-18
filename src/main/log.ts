import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

let logDir: string | undefined

export function initLog(userDataDir: string): void {
  logDir = join(userDataDir, 'logs')
  mkdirSync(logDir, { recursive: true })
}

/** Append a line to <userData>/logs/agent-swipe.log. Never throws, never shows UI. */
export function log(level: 'info' | 'warn' | 'error', msg: string, err?: unknown): void {
  const detail = err instanceof Error ? ` ${err.stack ?? err.message}` : err !== undefined ? ` ${String(err)}` : ''
  const line = `${new Date().toISOString()} [${level}] ${msg}${detail}\n`
  if (!logDir) {
    if (level !== 'info') console.error(line.trimEnd())
    return
  }
  try {
    appendFileSync(join(logDir, 'agent-swipe.log'), line)
  } catch {
    /* logging must never break the app */
  }
}
