import { describe, expect, it } from 'vitest'
import { clipboardAction, matchShortcut } from '../../src/renderer/input/keys'

const k = (code: string, key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) => ({
  code,
  key,
  ctrlKey: true,
  altKey: true,
  shiftKey: false,
  metaKey: false,
  ...mods
})

describe('matchShortcut', () => {
  it('maps Ctrl+Alt+arrows and letters', () => {
    expect(matchShortcut(k('ArrowLeft', 'ArrowLeft'))).toEqual({ type: 'move', delta: -1 })
    expect(matchShortcut(k('ArrowRight', 'ArrowRight'))).toEqual({ type: 'move', delta: 1 })
    expect(matchShortcut(k('ArrowUp', 'ArrowUp'))).toEqual({ type: 'overview' })
    expect(matchShortcut(k('KeyN', 'n'))).toEqual({ type: 'new-shell' })
    expect(matchShortcut(k('KeyC', 'c'))).toEqual({ type: 'new-claude' })
    expect(matchShortcut(k('KeyD', 'd'))).toEqual({ type: 'split' })
    expect(matchShortcut(k('KeyW', 'w'))).toEqual({ type: 'close' })
    expect(matchShortcut(k('KeyB', 'b'))).toEqual({ type: 'sidebar' })
    expect(matchShortcut(k('KeyG', 'g'))).toEqual({ type: 'changes' })
  })

  it('maps Ctrl+Alt+digit to a desktop jump on QWERTY', () => {
    expect(matchShortcut(k('Digit3', '3'))).toEqual({ type: 'goto', index: 2 })
  })

  it('lets AltGr characters through (AZERTY @ # \\ { )', () => {
    expect(matchShortcut(k('Digit0', '@'))).toBeNull()
    expect(matchShortcut(k('Digit3', '#'))).toBeNull()
    expect(matchShortcut(k('Digit8', '\\'))).toBeNull()
    expect(matchShortcut(k('Digit4', '{'))).toBeNull()
  })

  it('ignores combos without both Ctrl and Alt, or with Shift/Meta', () => {
    expect(matchShortcut(k('KeyN', 'n', { altKey: false }))).toBeNull()
    expect(matchShortcut(k('KeyN', 'N', { shiftKey: true }))).toBeNull()
    expect(matchShortcut(k('KeyN', 'n', { metaKey: true }))).toBeNull()
  })

  it('maps F2 alone to rename', () => {
    expect(matchShortcut(k('F2', 'F2', { ctrlKey: false, altKey: false }))).toEqual({ type: 'rename' })
  })
})

describe('clipboardAction', () => {
  const c = (code: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; metaKey: boolean; altKey: boolean }> = {}) =>
    k(code, code.slice(3).toLowerCase(), { ctrlKey: false, altKey: false, ...mods })

  it('copies with Ctrl+C only when text is selected, so Ctrl+C still interrupts otherwise', () => {
    expect(clipboardAction(c('KeyC', { ctrlKey: true }), true, 'win32')).toBe('copy')
    expect(clipboardAction(c('KeyC', { ctrlKey: true }), false, 'win32')).toBeNull()
  })
  it('pastes with Ctrl+V and Ctrl+Shift+V', () => {
    expect(clipboardAction(c('KeyV', { ctrlKey: true }), false, 'win32')).toBe('paste')
    expect(clipboardAction(c('KeyV', { ctrlKey: true, shiftKey: true }), false, 'win32')).toBe('paste')
    expect(clipboardAction(c('KeyC', { ctrlKey: true, shiftKey: true }), true, 'win32')).toBe('copy')
  })
  it('uses Cmd on the Mac and leaves Ctrl+C to the shell there', () => {
    expect(clipboardAction(c('KeyC', { metaKey: true }), true, 'darwin')).toBe('copy')
    expect(clipboardAction(c('KeyV', { metaKey: true }), false, 'darwin')).toBe('paste')
    expect(clipboardAction(c('KeyC', { ctrlKey: true }), true, 'darwin')).toBeNull()
  })
  it('ignores Ctrl+Alt combos (app shortcuts and AltGr)', () => {
    expect(clipboardAction(c('KeyC', { ctrlKey: true, altKey: true }), true, 'win32')).toBeNull()
    expect(clipboardAction(c('KeyV', { ctrlKey: true, altKey: true }), false, 'win32')).toBeNull()
  })
})
