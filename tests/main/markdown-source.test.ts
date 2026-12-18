import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadMarkdown, watchMarkdown } from '../../src/main/markdown-source'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})
function file(content: string): string {
  const d = mkdtempSync(join(tmpdir(), 'as-md-'))
  dirs.push(d)
  const p = join(d, 'a.md')
  writeFileSync(p, content)
  return p
}

describe('loadMarkdown', () => {
  it('reads a local file with its folder as base', async () => {
    const p = file('# Hi')
    expect(await loadMarkdown({ kind: 'file', path: p })).toEqual({ text: '# Hi', baseDir: dirname(p) })
  })
  it('reports a missing file as an error message, not a throw', async () => {
    const r = await loadMarkdown({ kind: 'file', path: join(tmpdir(), 'nope-as.md') })
    expect(r.error).toMatch(/not found/i)
  })
})

describe('watchMarkdown', () => {
  it('calls back when the file changes', async () => {
    const p = file('one')
    const changed = new Promise<void>((resolve) => {
      const stop = watchMarkdown(p, () => {
        stop()
        resolve()
      })
    })
    setTimeout(() => writeFileSync(p, 'two'), 100)
    await changed
  })
})
