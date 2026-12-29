import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { commandFolders, trackRepos } from '../../src/main/changed-repos'
import type { HookEvent } from '../../src/shared/types'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const slash = (p: string) => p.replace(/\\/g, '/')
function tmp(): string {
  const d = slash(realpathSync.native(mkdtempSync(join(tmpdir(), 'as-repos-'))))
  dirs.push(d)
  return d
}
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd })

/** A repo whose files, committed or not, were last written an hour ago. */
function repo(): string {
  const d = tmp()
  git(d, 'init', '-q')
  mkdirSync(join(d, 'sub'))
  writeFileSync(join(d, 'sub', 'a.txt'), 'a\n')
  writeFileSync(join(d, 'del.txt'), 'x\n')
  git(d, 'add', '.')
  git(d, 'commit', '-q', '-m', 'init')
  writeFileSync(join(d, 'dirty.txt'), 'uncommitted\n')
  const old = new Date(Date.now() - 3600_000)
  for (const f of ['sub/a.txt', 'del.txt', 'dirty.txt', 'sub', '.']) utimesSync(join(d, f), old, old)
  return d
}

const used = (tool: string, input: object, cwd: string): HookEvent => ({
  terminalId: 't1',
  event: 'PostToolUse',
  payload: { tool_name: tool, tool_input: input, cwd, duration_ms: 100 }
})

async function reported(changed: boolean, ...events: HookEvent[]): Promise<string[]> {
  const out: string[] = []
  const track = trackRepos((_id, root, c) => c === changed && out.push(slash(root)))
  await Promise.all(events.map((e) => track(e)))
  return out
}
const changed = (...events: HookEvent[]) => reported(true, ...events)
const onlyRead = (...events: HookEvent[]) => reported(false, ...events)

describe('trackRepos', () => {
  it('reports the repo of an edited file, not the folder Claude started in', async () => {
    const [start, fix] = [repo(), repo()]
    expect(await changed(used('Edit', { file_path: join(fix, 'sub', 'a.txt') }, start))).toEqual([fix])
  })

  it('does not count a shell command that changes nothing as a change, even with uncommitted files', async () => {
    const d = repo()
    const e = used('Bash', { command: 'git status' }, d)
    expect(await changed(e)).toEqual([])
    expect(await onlyRead(e)).toEqual([d])
  })

  it('reports every repo a command only read', async () => {
    const [start, other] = [repo(), repo()]
    expect(await onlyRead(used('Bash', { command: `cd ${other} && git log` }, start))).toEqual([start, other])
  })

  it('reports the repo a shell command changed', async () => {
    const d = repo()
    writeFileSync(join(d, 'sub', 'a.txt'), 'b\n')
    expect(await changed(used('Bash', { command: 'sed -i s/a/b/ sub/a.txt' }, d))).toEqual([d])
  })

  it('reports a repo changed through a path in the command, from another folder', async () => {
    const [start, fix] = [repo(), repo()]
    writeFileSync(join(fix, 'new.txt'), 'n\n')
    expect(await changed(used('PowerShell', { command: `Set-Content "${fix}/new.txt" n` }, start))).toEqual([fix])
  })

  it('reports a repo where a shell command deleted a file', async () => {
    const d = repo()
    unlinkSync(join(d, 'del.txt'))
    expect(await changed(used('Bash', { command: 'rm del.txt' }, d))).toEqual([d])
  })

  it('keeps the order of the tool calls', async () => {
    const [a, b] = [repo(), repo()]
    writeFileSync(join(a, 'sub', 'a.txt'), 'b\n')
    const events = [used('Bash', { command: 'sed -i s/a/b/ sub/a.txt' }, a), used('Write', { file_path: join(b, 'n.txt') }, a)]
    expect(await changed(...events)).toEqual([a, b])
  })

  it('ignores files outside a git repo, and other tools', async () => {
    const d = tmp()
    expect(await changed(used('Write', { file_path: join(d, 'note.md') }, d), used('Read', { file_path: join(repo(), 'del.txt') }, d))).toEqual([])
  })
})

describe('commandFolders', () => {
  const none = () => true
  it('finds Windows and Git Bash paths, and starts with the current folder', () => {
    expect(commandFolders('cd /d/w/fix && sed -i x "D:\\my repo\\f"', 'D:\\start', 'win32', none)).toEqual(['D:\\start', 'D:\\w\\fix', 'D:\\my repo\\f'])
  })
  it('follows a relative cd', () => {
    expect(commandFolders('cd ../other && touch x', '/w/start', 'linux', none)).toEqual(['/w/start', '/w/other'])
  })
  it('does not take a URL for a path', () => {
    expect(commandFolders('curl https://example.com/a/b', 'D:\\start', 'win32', none)).toEqual(['D:\\start'])
  })
  it('uses the closest existing folder', () => {
    expect(commandFolders('touch /w/r/a/b.txt', '/w', 'linux', (p) => p === '/w' || p === '/w/r')).toEqual(['/w', '/w/r'])
  })
})
