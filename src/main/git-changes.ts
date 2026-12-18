import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChangeKind, FileChange, FileVersions } from '../shared/types'

const MAX_BUFFER = 64 * 1024 * 1024

function git(cwd: string, args: string[], encoding: 'utf8' | 'buffer' = 'utf8'): Promise<string | Buffer> {
  return new Promise((resolve, reject) => {
    execFile('git', ['-c', 'core.quotepath=false', ...args], { cwd, maxBuffer: MAX_BUFFER, encoding, windowsHide: true }, (err, stdout) =>
      err ? reject(err) : resolve(stdout)
    )
  })
}
const gitText = (cwd: string, args: string[]) => git(cwd, args) as Promise<string>

export async function findRepoRoot(cwd: string): Promise<string | null> {
  try {
    const out = (await gitText(cwd, ['rev-parse', '--show-toplevel'])).trim()
    return out || null
  } catch {
    return null
  }
}

async function hasHead(root: string): Promise<boolean> {
  try {
    await gitText(root, ['rev-parse', '--verify', '-q', 'HEAD'])
    return true
  } catch {
    return false
  }
}

function countLines(buf: Buffer): number {
  if (buf.length === 0) return 0
  let n = 0
  for (const b of buf) if (b === 10) n++
  return buf[buf.length - 1] === 10 ? n : n + 1
}

const isBinary = (buf: Buffer) => buf.subarray(0, 8192).includes(0)

async function readWorking(root: string, path: string): Promise<Buffer | null> {
  try {
    return await readFile(join(root, path))
  } catch {
    return null
  }
}

async function untrackedAsAdded(root: string, args: string[]): Promise<FileChange[]> {
  const files = (await gitText(root, args)).split('\0').filter(Boolean)
  return Promise.all(
    files.map(async (path) => {
      const buf = await readWorking(root, path)
      return { path, kind: 'A' as ChangeKind, added: buf && !isBinary(buf) ? countLines(buf) : 0, removed: 0 }
    })
  )
}

/** Working tree + index vs HEAD, untracked files included. */
export async function listChanges(root: string): Promise<FileChange[]> {
  if (!(await hasHead(root))) {
    return untrackedAsAdded(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
  }
  const [nameStatus, numstat] = await Promise.all([
    gitText(root, ['diff', 'HEAD', '--name-status', '-z', '-M']),
    gitText(root, ['diff', 'HEAD', '--numstat', '-z', '-M'])
  ])

  const counts = new Map<string, { added: number; removed: number }>()
  const ns = numstat.split('\0')
  for (let i = 0; i < ns.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t(.*)$/.exec(ns[i])
    if (!m) continue
    let path = m[3]
    if (path === '') {
      // rename: "a\tr\t" then old, new
      path = ns[i + 2]
      i += 2
    }
    counts.set(path, { added: m[1] === '-' ? 0 : +m[1], removed: m[2] === '-' ? 0 : +m[2] })
  }

  const out: FileChange[] = []
  const parts = nameStatus.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i]
    if (!code) continue
    const letter = code[0]
    if (letter === 'R' || letter === 'C') {
      const oldPath = parts[++i]
      const path = parts[++i]
      out.push({ path, oldPath, kind: 'R', ...(counts.get(path) ?? { added: 0, removed: 0 }) })
    } else {
      const path = parts[++i]
      const kind: ChangeKind = letter === 'A' ? 'A' : letter === 'D' ? 'D' : 'M'
      out.push({ path, kind, ...(counts.get(path) ?? { added: 0, removed: 0 }) })
    }
  }
  out.push(...(await untrackedAsAdded(root, ['ls-files', '-z', '--others', '--exclude-standard'])))
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

/** Original (HEAD) and modified (disk) contents of one changed file. */
export async function fileVersions(root: string, path: string, oldPath?: string): Promise<FileVersions> {
  let original: Buffer = Buffer.alloc(0)
  if (await hasHead(root)) {
    try {
      original = (await git(root, ['show', `HEAD:${oldPath ?? path}`], 'buffer')) as Buffer
    } catch {
      /* new file */
    }
  }
  const modified = (await readWorking(root, path)) ?? Buffer.alloc(0)
  const binary = isBinary(original) || isBinary(modified)
  return binary
    ? { original: '', modified: '', binary }
    : { original: original.toString('utf8'), modified: modified.toString('utf8'), binary }
}
