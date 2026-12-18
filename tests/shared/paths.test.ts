import { describe, expect, it } from 'vitest'
import { isSafeToOpen, samePath } from '../../src/shared/paths'

describe('samePath', () => {
  it('treats slash styles and Windows case as equal', () => {
    expect(samePath('D:\\Sources\\x', 'D:/Sources/x', 'win32')).toBe(true)
    expect(samePath('d:/sources/X/', 'D:\\Sources\\x', 'win32')).toBe(true)
  })
  it('is case sensitive elsewhere', () => {
    expect(samePath('/a/B', '/a/b', 'darwin')).toBe(false)
    expect(samePath('/a/b/', '/a/b', 'darwin')).toBe(true)
  })
})

describe('isSafeToOpen', () => {
  it('allows documents and images', () => {
    for (const p of ['a.pdf', 'b.png', 'c.txt', 'd.MD', 'e.html', 'f.json']) expect(isSafeToOpen(p)).toBe(true)
  })
  it('refuses executables and scripts', () => {
    for (const p of ['setup.bat', 'x.cmd', 'y.EXE', 'z.ps1', 'a.vbs', 'b.js', 'c.lnk', 'd.msi', 'e.sh', 'f.app', 'g.command', 'h.jar', 'i.scr'])
      expect(isSafeToOpen(p)).toBe(false)
  })
  it('refuses files without an extension', () => {
    expect(isSafeToOpen('/usr/local/bin/tool')).toBe(false)
  })
})
