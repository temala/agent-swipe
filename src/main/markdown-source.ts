import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { MdTarget } from '../shared/types'

export interface MdContent {
  text: string
  baseDir?: string
  baseUrl?: string
  error?: string
}

const MAX_SIZE = 5 * 1024 * 1024

export async function loadMarkdown(t: MdTarget): Promise<MdContent> {
  if (t.kind === 'url') {
    try {
      const r = await fetch(t.url, { signal: AbortSignal.timeout(10000) })
      if (!r.ok) return { text: '', error: `HTTP ${r.status} for ${t.url}` }
      const text = await r.text()
      return { text: text.slice(0, MAX_SIZE), baseUrl: t.url }
    } catch (e) {
      return { text: '', error: `Could not load ${t.url}: ${(e as Error).message}` }
    }
  }
  try {
    const buf = await readFile(t.path)
    return { text: buf.subarray(0, MAX_SIZE).toString('utf8'), baseDir: dirname(t.path) }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return { text: '', error: code === 'ENOENT' ? `File not found: ${t.path}` : `Could not read ${t.path}: ${(e as Error).message}` }
  }
}

/** Calls onChange (debounced) when the file changes. Returns a stop function. */
export function watchMarkdown(path: string, onChange: () => void): () => void {
  let timer: NodeJS.Timeout | undefined
  let w: ReturnType<typeof watch> | undefined
  try {
    w = watch(path, () => {
      clearTimeout(timer)
      timer = setTimeout(onChange, 150)
    })
    w.on('error', () => {})
  } catch {
    return () => {}
  }
  return () => {
    clearTimeout(timer)
    w?.close()
  }
}
