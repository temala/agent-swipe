import { describe, expect, it } from 'vitest'
import { findMarkdownLinks, resolveTarget } from '../../src/shared/links'

const targets = (line: string) => findMarkdownLinks(line).map((l) => l.target)

describe('findMarkdownLinks', () => {
  it('finds a relative path', () => {
    const [l] = findMarkdownLinks('see docs/plan.md for details')
    expect(l).toEqual({ start: 4, end: 16, target: 'docs/plan.md' })
  })
  it('does not take an unquoted path with spaces, but takes a quoted one', () => {
    expect(targets('see docs/a b.md here')).toEqual(['b.md'])
    expect(targets('see "docs/a b.md" here')).toEqual(['docs/a b.md'])
  })
  it('strips a :line[:col] suffix', () => {
    expect(targets('C:\\x\\README.md:12')).toEqual(['C:\\x\\README.md'])
    expect(targets('src/a.md:3:7,')).toEqual(['src/a.md'])
  })
  it('finds urls and file urls', () => {
    expect(targets('open https://h.io/x/README.md now')).toEqual(['https://h.io/x/README.md'])
    expect(targets('file:///Users/a/b.markdown')).toEqual(['file:///Users/a/b.markdown'])
  })
  it('strips surrounding punctuation and backticks', () => {
    expect(targets('Wrote `docs/specs/x-design.md`.')).toEqual(['docs/specs/x-design.md'])
    expect(targets('(./notes.md)')).toEqual(['./notes.md'])
  })
  it('ignores other extensions', () => {
    expect(targets('src/main.ts and mdfile.mdx')).toEqual([])
  })
})

describe('resolveTarget', () => {
  it('resolves relative paths against the cwd', () => {
    expect(resolveTarget('docs/x.md', '/repo')).toEqual({ kind: 'file', path: '/repo/docs/x.md' })
    expect(resolveTarget('docs\\x.md', 'C:\\repo')).toEqual({ kind: 'file', path: 'C:\\repo\\docs\\x.md' })
  })
  it('keeps absolute paths', () => {
    expect(resolveTarget('C:\\x\\README.md', '/repo')).toEqual({ kind: 'file', path: 'C:\\x\\README.md' })
    expect(resolveTarget('/abs/a.md', '/repo')).toEqual({ kind: 'file', path: '/abs/a.md' })
  })
  it('turns file urls into paths and keeps http urls', () => {
    expect(resolveTarget('file:///Users/a/b.md', '/')).toEqual({ kind: 'file', path: '/Users/a/b.md' })
    expect(resolveTarget('file:///C:/a/b%20c.md', '/')).toEqual({ kind: 'file', path: 'C:/a/b c.md' })
    expect(resolveTarget('https://h/x.md', '/')).toEqual({ kind: 'url', url: 'https://h/x.md' })
  })
})
