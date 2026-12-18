import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { LayoutFile } from '../shared/types'
import { log } from './log'

/** Atomic save: write a temp file then rename over the real one. */
export async function saveLayout(path: string, f: LayoutFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(f, null, 2))
  await rename(tmp, path)
}

/** Returns null for a missing, corrupt or unknown-version file. */
export async function loadLayout(path: string): Promise<LayoutFile | null> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return null
  }
  try {
    const f = JSON.parse(text)
    if (f?.version !== 1 || !Array.isArray(f.desktops)) {
      log('warn', `layout ${path} has an unknown format, ignored`)
      return null
    }
    return f as LayoutFile
  } catch (e) {
    log('warn', `layout ${path} is corrupt, ignored`, e)
    return null
  }
}
