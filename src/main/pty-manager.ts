import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import * as pty from '@lydell/node-pty'
import type { SpawnOptions } from '../shared/types'
import { log } from './log'
import { parseOsc7, shellLaunch } from './shell-integration'

export function defaultShell(platform = process.platform, env = process.env): string {
  if (platform === 'win32') {
    const dirs = (env.PATH ?? env.Path ?? '').split(delimiter)
    return dirs.some((d) => d && existsSync(join(d, 'pwsh.exe'))) ? 'pwsh.exe' : 'powershell.exe'
  }
  return env.SHELL || '/bin/zsh'
}

interface Entry {
  proc: pty.IPty
  pendingCommand?: string
}

/**
 * Owns every PTY. Emits:
 *  - 'data' (id, data)  - 'exit' (id, code)  - 'cwd' (id, cwd)
 */
export class PtyManager extends EventEmitter {
  private ptys = new Map<string, Entry>()

  constructor(
    private resDir: string,
    private settingsFor: (terminalId: string) => string
  ) {
    super()
  }

  spawn(o: SpawnOptions): { cwdMissing: boolean } {
    if (this.ptys.has(o.id)) return { cwdMissing: false }
    const cwdMissing = !existsSync(o.cwd)
    const cwd = cwdMissing ? homedir() : o.cwd
    const env = { ...process.env, COLORTERM: 'truecolor', AGENT_SWIPE_TERMINAL_ID: o.id, AGENT_SWIPE_SETTINGS: this.settingsFor(o.id) } as Record<string, string>
    delete env.ELECTRON_RUN_AS_NODE
    const launch = shellLaunch(defaultShell(), process.platform, this.resDir, env)
    const proc = pty.spawn(launch.file, launch.args, {
      name: 'xterm-256color',
      cols: Math.max(2, o.cols),
      rows: Math.max(2, o.rows),
      cwd,
      env: launch.env
    })
    const entry: Entry = {
      proc,
      pendingCommand: o.resumeSessionId ? `claude --resume ${o.resumeSessionId}` : o.launchClaude ? 'claude' : undefined
    }
    this.ptys.set(o.id, entry)
    proc.onData((data) => {
      const cwdNow = parseOsc7(data)
      if (cwdNow) this.emit('cwd', o.id, cwdNow)
      this.emit('data', o.id, data)
      // The shell reported its first prompt (OSC 7 comes with the prompt): type the pending command.
      if (entry.pendingCommand && cwdNow) {
        const cmd = entry.pendingCommand
        entry.pendingCommand = undefined
        proc.write(cmd + '\r')
      }
    })
    proc.onExit(({ exitCode }) => {
      this.ptys.delete(o.id)
      this.emit('exit', o.id, exitCode)
    })
    // Fallback if the shell never emits OSC 7 (unknown shell): send after a short delay.
    if (entry.pendingCommand) {
      setTimeout(() => {
        if (entry.pendingCommand) {
          proc.write(entry.pendingCommand + '\r')
          entry.pendingCommand = undefined
        }
      }, 4000)
    }
    log('info', `pty ${o.id} spawned in ${cwd}${cwdMissing ? ` (missing ${o.cwd})` : ''}`)
    return { cwdMissing }
  }

  has(id: string): boolean {
    return this.ptys.has(id)
  }

  write(id: string, data: string): void {
    this.ptys.get(id)?.proc.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    try {
      this.ptys.get(id)?.proc.resize(Math.max(2, cols), Math.max(2, rows))
    } catch (e) {
      log('warn', `resize ${id} failed`, e)
    }
  }

  kill(id: string): void {
    const e = this.ptys.get(id)
    if (!e) return
    this.ptys.delete(id)
    try {
      e.proc.kill()
    } catch (err) {
      log('warn', `kill ${id} failed`, err)
    }
  }

  killAll(): void {
    for (const id of [...this.ptys.keys()]) this.kill(id)
  }
}
