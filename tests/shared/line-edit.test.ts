import { describe, expect, it } from 'vitest'
import { lineEdit } from '../../src/shared/line-edit'

/** Applies the edit the way an editor does: whole lines are replaced. */
function apply(from: string, to: string): string {
  const e = lineEdit(from, to)
  const lines = from.split(/\r\n|\r|\n/)
  lines.splice(e.startLine - 1, e.endLine - e.startLine + 1, ...e.text.split('\n'))
  return lines.join('\n')
}

describe('lineEdit', () => {
  it('only covers the lines that changed', () => {
    expect(lineEdit('a\nb\nc\nd', 'a\nB\nc\nd')).toEqual({ startLine: 2, endLine: 2, text: 'B' })
  })
  it('ignores line ending differences', () => {
    expect(lineEdit('a\r\nb\r\nc', 'a\nB\nc')).toEqual({ startLine: 2, endLine: 2, text: 'B' })
  })
  it('rebuilds the new text for insertions, deletions and repeated lines', () => {
    const texts = ['', 'a', 'a\n', 'a\na', 'a\na\na\n', 'x\na\nb', 'a\nb\nx', 'a\nx\nb\n', '\n\n']
    for (const from of texts) for (const to of texts) expect(apply(from, to)).toBe(to)
  })
})
