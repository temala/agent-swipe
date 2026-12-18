import { mkdirSync, writeFileSync } from 'node:fs'
import { join, posix, win32 } from 'node:path'
import type { HookEventName } from '../shared/types'

const HOOK_EVENTS: HookEventName[] = ['UserPromptSubmit', 'Stop', 'Notification', 'SessionStart']

export interface HookTarget {
  port: number
  token: string
  terminalId: string
  platform: NodeJS.Platform
}

/**
 * Claude Code settings passed with `claude --settings <file>`.
 * Values are literal so the command works in bash, cmd and PowerShell alike.
 */
export function hooksSettings(o: HookTarget): object {
  const curl = o.platform === 'win32' ? 'curl.exe' : 'curl'
  const hook = (event: HookEventName) => ({
    hooks: [
      {
        type: 'command',
        command: `${curl} -s -m 2 -X POST -H "Content-Type: application/json" --data-binary "@-" "http://127.0.0.1:${o.port}/hook/${o.terminalId}/${event}?token=${o.token}"`,
        timeout: 5,
        // On Windows, Claude Code runs hooks with Git Bash by default; PowerShell avoids depending on it.
        ...(o.platform === 'win32' ? { shell: 'powershell' } : {})
      }
    ]
  })
  return {
    hooks: {
      ...Object.fromEntries(HOOK_EVENTS.map((e) => [e, [hook(e)]])),
      PostToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell', ...hook('PostToolUse') }]
    }
  }
}

export function writeTerminalSettings(dir: string, o: HookTarget): string {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${o.terminalId}.json`)
  writeFileSync(file, JSON.stringify(hooksSettings(o), null, 2))
  return file
}

// OSC 7: ESC ] 7 ; file://host/path (BEL | ESC \)
const OSC7 = /\x1b\]7;file:\/\/[^/\x07\x1b]*([^\x07\x1b]*)(?:\x07|\x1b\\)/g

/** Last cwd reported via OSC 7 in a chunk of terminal output. */
export function parseOsc7(data: string): string | undefined {
  let last: string | undefined
  for (const m of data.matchAll(OSC7)) last = m[1]
  if (last === undefined) return undefined
  let path: string
  try {
    path = decodeURIComponent(last)
  } catch {
    path = last // e.g. a folder named "100%done" that the shell did not escape
  }
  if (/^\/[A-Za-z]:/.test(path)) path = path.slice(1) // /C:/x → C:/x
  return path
}

export interface ShellLaunch {
  file: string
  args: string[]
  env: Record<string, string>
}

/** How to start a shell so that it loads agent-swipe's integration (claude wrapper + OSC 7). */
export function shellLaunch(shell: string, platform: NodeJS.Platform, resDir: string, env: Record<string, string>): ShellLaunch {
  const p = platform === 'win32' ? win32 : posix
  const name = p.basename(shell).toLowerCase()
  if (name.startsWith('pwsh') || name.startsWith('powershell')) {
    const script = p.join(resDir, 'agent-swipe.ps1')
    return { file: shell, args: ['-NoLogo', '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', `. '${script.replace(/'/g, "''")}'`], env }
  }
  if (name.startsWith('zsh')) {
    const next: Record<string, string> = { ...env, ZDOTDIR: p.join(resDir, 'zsh') }
    if (env.ZDOTDIR) next.AGENT_SWIPE_USER_ZDOTDIR = env.ZDOTDIR
    return { file: shell, args: ['-l'], env: next }
  }
  if (name.startsWith('bash')) {
    return { file: shell, args: ['--rcfile', p.join(resDir, 'bashrc'), '-i'], env }
  }
  return { file: shell, args: [], env }
}

/**
 * Environment of a terminal. Asks for true colors (Claude Code shows its colors only then).
 * When the app itself was started from a Claude Code tool shell, that shell's variables
 * (NO_COLOR, CLAUDECODE, ...) leaked into the app: drop them so terminals behave normally.
 */
export function terminalEnv(base: Record<string, string | undefined>, extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) if (v !== undefined) env[k] = v
  delete env.ELECTRON_RUN_AS_NODE
  if (env.CLAUDECODE) {
    for (const k of Object.keys(env)) if (k === 'CLAUDECODE' || k === 'CLAUDE_PID' || k.startsWith('CLAUDE_CODE_')) delete env[k]
    delete env.NO_COLOR
    delete env.GIT_TERMINAL_PROMPT
  }
  return { ...env, COLORTERM: 'truecolor', ...extra }
}