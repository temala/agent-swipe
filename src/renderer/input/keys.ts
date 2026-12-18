export type Shortcut =
  | { type: 'move'; delta: -1 | 1 }
  | { type: 'goto'; index: number }
  | { type: 'overview' | 'new-shell' | 'new-claude' | 'split' | 'close' | 'sidebar' | 'changes' | 'rename' }

export interface KeyLike {
  code: string
  key: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

const LETTERS: Record<string, Shortcut> = {
  KeyN: { type: 'new-shell' },
  KeyC: { type: 'new-claude' },
  KeyD: { type: 'split' },
  KeyW: { type: 'close' },
  KeyB: { type: 'sidebar' },
  KeyG: { type: 'changes' }
}

/**
 * App shortcuts are Ctrl+Alt+… only. On Windows, Ctrl+Alt is also AltGr: when the combo
 * produced a symbol (AZERTY @ # \ { …), it belongs to the terminal, not to us.
 */
export function matchShortcut(e: KeyLike): Shortcut | null {
  if (e.code === 'F2' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return { type: 'rename' }
  if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey) return null
  if (e.key.length === 1 && !/^[a-z0-9]$/i.test(e.key)) return null
  switch (e.code) {
    case 'ArrowLeft':
      return { type: 'move', delta: -1 }
    case 'ArrowRight':
      return { type: 'move', delta: 1 }
    case 'ArrowUp':
      return { type: 'overview' }
  }
  const digit = /^Digit([1-9])$/.exec(e.code)
  if (digit) return { type: 'goto', index: Number(digit[1]) - 1 }
  return LETTERS[e.code] ?? null
}
