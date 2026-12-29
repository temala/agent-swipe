import { statSync } from 'node:fs'
import { posix, win32 } from 'node:path'
import type { HookEvent } from '../shared/types'
import { findRepoRoot, lastChangeSince } from './git-changes'

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])
/** Time the hook itself needs to reach us after the command ended. */
const HOOK_DELAY_MS = 3000
const MAX_FOLDERS = 10

const isFolder = (p: string): boolean => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

interface RepoUse {
  root: string
  /** False when the tool call only read the repo. */
  changed: boolean
}

/** Folders a shell command may have used: its current folder, then the paths written in the command. */
export function commandFolders(command: string, cwd: string, platform: NodeJS.Platform, exists: (p: string) => boolean = isFolder): string[] {
  const p = platform === 'win32' ? win32 : posix
  const found = [cwd]
  // Quoted text may contain spaces; other words end at a space or a shell operator.
  const words = [...command.matchAll(/"([^"\n]*)"|'([^'\n]*)'|[^\s"'`;|&<>()=,]+/g)].map((m) => m[1] ?? m[2] ?? m[0])
  words.forEach((word, i) => {
    // Git Bash writes D:\x as /d/x.
    const path = platform === 'win32' ? word.replace(/^\/([A-Za-z])(?=\/|$)/, (_m, d: string) => `${d.toUpperCase()}:/`) : word
    const absolute = platform === 'win32' ? /^[A-Za-z]:[\\/]/.test(path) : path.startsWith('/')
    if (absolute || words[i - 1] === 'cd') found.push(p.resolve(cwd, path))
  })
  const folders = new Set<string>()
  for (let f of found) {
    while (!exists(f) && p.dirname(f) !== f) f = p.dirname(f)
    folders.add(f)
    if (folders.size === MAX_FOLDERS) break
  }
  return [...folders]
}

/** Repos used by one tool call, the last changed one at the end. */
async function reposOf(e: HookEvent, since: number): Promise<RepoUse[]> {
  const tool = String(e.payload.tool_name)
  const input = (e.payload.tool_input ?? {}) as Record<string, unknown>
  if (EDIT_TOOLS.has(tool)) {
    const file = input.file_path ?? input.notebook_path
    if (typeof file !== 'string') return []
    const root = await findRepoRoot((process.platform === 'win32' ? win32 : posix).dirname(file))
    return root ? [{ root, changed: true }] : []
  }
  if (!SHELL_TOOLS.has(tool) || typeof e.payload.cwd !== 'string') return []
  const folders = commandFolders(String(input.command ?? ''), e.payload.cwd, process.platform)
  const roots = new Set((await Promise.all(folders.map(findRepoRoot))).filter((r) => r !== null))
  const uses = await Promise.all([...roots].map(async (root) => ({ root, at: await lastChangeSince(root, since) })))
  return uses.sort((a, b) => a.at - b.at).map(({ root, at }) => ({ root, changed: at > 0 }))
}

/**
 * Finds the repos each Claude session works on. An edited file counts as a change; a shell command counts
 * as one only when a file really changed while it ran. Calls onRepo in the order of the tool calls.
 */
export function trackRepos(onRepo: (terminalId: string, root: string, changed: boolean) => void): (e: HookEvent) => Promise<void> {
  const lastEvent = new Map<string, number>()
  const queue = new Map<string, Promise<void>>()
  return (e) => {
    const now = Date.now()
    const duration = e.payload.duration_ms
    // Without a duration, the command started after the previous event of this terminal.
    const since = typeof duration === 'number' ? now - duration - HOOK_DELAY_MS : (lastEvent.get(e.terminalId) ?? now - HOOK_DELAY_MS)
    lastEvent.set(e.terminalId, now)
    if (e.event !== 'PostToolUse') return Promise.resolve()
    const used = reposOf(e, since)
    const next = Promise.all([used, queue.get(e.terminalId)]).then(([repos]) =>
      repos.forEach((r) => onRepo(e.terminalId, r.root, r.changed))
    )
    // A failure must not block the next events; the caller logs it.
    queue.set(e.terminalId, next.catch(() => undefined))
    return next
  }
}
