export interface LineEdit {
  /** 1-based, inclusive. */
  startLine: number
  endLine: number
  /** New content of these lines, separated by \n. */
  text: string
}

const splitLines = (s: string) => s.split(/\r\n|\r|\n/)

/** Smallest block of whole lines to replace to turn `from` into `to`. Line endings are ignored. */
export function lineEdit(from: string, to: string): LineEdit {
  const a = splitLines(from)
  const b = splitLines(to)
  // Keep at least one line on each side, so that the edit always replaces lines by lines.
  const max = Math.min(a.length, b.length) - 1
  let start = 0
  while (start < max && a[start] === b[start]) start++
  let end = 0
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return { startLine: start + 1, endLine: a.length - end, text: b.slice(start, b.length - end).join('\n') }
}
