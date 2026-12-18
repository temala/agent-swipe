import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fileVersions, findRepoRoot, listChanges } from '../../src/main/git-changes'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function tmp(): string {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'as-git-')))
  dirs.push(d)
  return d
}
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd })

function repoWithCommit(): string {
  const d = tmp()
  git(d, 'init', '-q')
  writeFileSync(join(d, 'mod.txt'), 'a\nb\nc\n')
  writeFileSync(join(d, 'del.txt'), 'gone\n')
  writeFileSync(join(d, 'old.txt'), 'rename me\nline2\nline3\n')
  git(d, 'add', '.')
  git(d, 'commit', '-q', '-m', 'init')
  return d
}

describe('findRepoRoot', () => {
  it('finds the root from a subfolder', async () => {
    const d = repoWithCommit()
    mkdirSync(join(d, 'sub'))
    expect((await findRepoRoot(join(d, 'sub')))?.replace(/\\/g, '/')).toBe(d.replace(/\\/g, '/'))
  })
  it('returns null outside a repo', async () => {
    expect(await findRepoRoot(tmp())).toBeNull()
  })
})

describe('listChanges', () => {
  it('reports modified, added, untracked, deleted and renamed files', async () => {
    const d = repoWithCommit()
    writeFileSync(join(d, 'mod.txt'), 'a\nB\nc\nd\n')
    writeFileSync(join(d, 'staged.txt'), 'new\n')
    git(d, 'add', 'staged.txt')
    writeFileSync(join(d, 'untracked.txt'), 'u1\nu2\n')
    unlinkSync(join(d, 'del.txt'))
    git(d, 'mv', 'old.txt', 'new.txt')

    const byPath = Object.fromEntries((await listChanges(d)).map((c) => [c.path, c]))
    expect(byPath['mod.txt']).toMatchObject({ kind: 'M', added: 2, removed: 1 })
    expect(byPath['staged.txt']).toMatchObject({ kind: 'A', added: 1, removed: 0 })
    expect(byPath['untracked.txt']).toMatchObject({ kind: 'A', added: 2, removed: 0 })
    expect(byPath['del.txt']).toMatchObject({ kind: 'D', added: 0, removed: 1 })
    expect(byPath['new.txt']).toMatchObject({ kind: 'R', oldPath: 'old.txt' })
  })

  it('treats every file as added in a repo without commits', async () => {
    const d = tmp()
    git(d, 'init', '-q')
    writeFileSync(join(d, 'a.txt'), '1\n2\n')
    const changes = await listChanges(d)
    expect(changes).toEqual([{ path: 'a.txt', kind: 'A', added: 2, removed: 0 }])
    expect(await fileVersions(d, 'a.txt')).toEqual({ original: '', modified: '1\n2\n', binary: false })
  })
})

describe('fileVersions', () => {
  it('returns HEAD and working copies', async () => {
    const d = repoWithCommit()
    writeFileSync(join(d, 'mod.txt'), 'x\n')
    expect(await fileVersions(d, 'mod.txt')).toEqual({ original: 'a\nb\nc\n', modified: 'x\n', binary: false })
  })
  it('uses the old path for a rename and empty text for a deletion', async () => {
    const d = repoWithCommit()
    git(d, 'mv', 'old.txt', 'new.txt')
    unlinkSync(join(d, 'del.txt'))
    expect((await fileVersions(d, 'new.txt', 'old.txt')).original).toBe('rename me\nline2\nline3\n')
    expect(await fileVersions(d, 'del.txt')).toEqual({ original: 'gone\n', modified: '', binary: false })
  })
  it('flags binary files', async () => {
    const d = repoWithCommit()
    writeFileSync(join(d, 'bin.dat'), Buffer.from([1, 0, 2, 3]))
    expect((await fileVersions(d, 'bin.dat')).binary).toBe(true)
  })
})
