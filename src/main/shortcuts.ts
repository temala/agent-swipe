import type { KeepActive } from './keep-active/index'
import { log } from './log'

export const KEEP_ACTIVE_ACCELERATOR = 'Control+Alt+K'

/** Registers the global Ctrl+Alt+K toggle. Returns false (and logs) when another app owns the key. */
export function registerKeepActiveShortcut(
  ka: KeepActive,
  gs: { register(accelerator: string, cb: () => void): boolean }
): boolean {
  let ok = false
  try {
    ok = gs.register(KEEP_ACTIVE_ACCELERATOR, () => ka.toggle())
  } catch (e) {
    log('warn', 'global shortcut registration threw', e)
  }
  if (!ok) log('warn', `${KEEP_ACTIVE_ACCELERATOR} is used by another app (remove the testRTM.lnk hotkey)`)
  return ok
}
