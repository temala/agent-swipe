import type { MdTarget } from './types'

export interface MdLink {
  start: number
  end: number
  target: string
}

const QUOTED = /(["'`])([^"'`\n]+?\.(?:md|markdown))(?::\d+){0,2}\1/gi
const BARE = /[^\s"'`()<>[\]{}|,;]+?\.(?:md|markdown)(?=(?::\d+){0,2}(?:[\s"'`()<>[\]{}|,;.!?:]|$))/gi

/** Markdown file paths and URLs in one terminal line (quoted paths may contain spaces). */
export function findMarkdownLinks(line: string): MdLink[] {
  const out: MdLink[] = []
  const taken: Array<[number, number]> = []
  for (const m of line.matchAll(QUOTED)) {
    const start = m.index! + 1
    out.push({ start, end: start + m[2].length, target: m[2] })
    taken.push([m.index!, m.index! + m[0].length])
  }
  for (const m of line.matchAll(BARE)) {
    const start = m.index!
    const end = start + m[0].length
    if (taken.some(([a, b]) => start < b && end > a)) continue
    out.push({ start, end, target: m[0] })
  }
  return out.sort((a, b) => a.start - b.start)
}

const isWinAbs = (p: string) => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\')

/** Turn a link target into a file path (relative to cwd) or a URL. */
export function resolveTarget(target: string, cwd: string): MdTarget {
  if (/^https?:\/\//i.test(target)) return { kind: 'url', url: target }
  if (/^file:\/\//i.test(target)) {
    let p = decodeURIComponent(target.replace(/^file:\/\/[^/]*/i, ''))
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1)
    return { kind: 'file', path: p }
  }
  if (isWinAbs(target) || target.startsWith('/')) return { kind: 'file', path: target }
  const sep = cwd.includes('\\') ? '\\' : '/'
  const rel = target.replace(/^\.[\\/]/, '').replace(/[\\/]/g, sep)
  return { kind: 'file', path: cwd.replace(/[\\/]+$/, '') + sep + rel }
}
