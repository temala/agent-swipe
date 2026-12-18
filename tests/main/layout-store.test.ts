import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadLayout, saveLayout } from '../../src/main/layout-store'
import { fromLayout, toLayout } from '../../src/shared/layout'
import { Store } from '../../src/shared/store'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'as-layout-'))
  dirs.push(d)
  return d
}

function sample() {
  const s = new Store()
  const a = s.addDesktop({ name: 'api', customName: true, cwd: '/w/api', startCwd: '/w/api', launchClaude: true })
  s.splitCurrent({ name: 'web', customName: false, cwd: '/w/web', startCwd: '/w/web', launchClaude: false })
  s.setSession(a, 'sess-1')
  s.addDesktop({ name: 'gone', customName: false, cwd: '/w/gone', startCwd: '/w/gone', launchClaude: false })
  s.setSplit(s.get().desktops[0].id, 0.3)
  s.goTo(0)
  s.setSidebarPinned(true)
  return s
}

describe('toLayout / fromLayout', () => {
  it('round-trips desktops, names, splits, cwd and session ids', () => {
    const f = toLayout(sample().get())
    expect(f).toEqual({
      version: 1,
      current: 0,
      sidebarPinned: true,
      desktops: [
        { split: 0.3, terminals: [{ name: 'api', customName: true, cwd: '/w/api', claudeSessionId: 'sess-1' }, { name: 'web', customName: false, cwd: '/w/web' }] },
        { split: 0.5, terminals: [{ name: 'gone', customName: false, cwd: '/w/gone' }] }
      ]
    })
    const s = fromLayout(f, () => true, '/home')
    expect(toLayout(s)).toEqual(f)
    const api = Object.values(s.terminals).find((t) => t.name === 'api')!
    expect(api).toMatchObject({ claudeSessionId: 'sess-1', state: 'idle', launchClaude: false })
  })

  it('falls back to home and flags a missing cwd', () => {
    const s = fromLayout(toLayout(sample().get()), (p) => p !== '/w/gone', '/home')
    const gone = Object.values(s.terminals).find((t) => t.name === 'gone')!
    expect(gone).toMatchObject({ cwd: '/home', cwdMissing: true })
  })

  it('keeps the saved path of a missing cwd in the next save (late drive / VPN share)', () => {
    const s = fromLayout(toLayout(sample().get()), (p) => p !== '/w/gone', '/home')
    expect(toLayout(s).desktops[1].terminals[0].cwd).toBe('/w/gone')
  })

  it('forgets the missing flag once the user moves the terminal', () => {
    const store = new Store(fromLayout(toLayout(sample().get()), (p) => p !== '/w/gone', '/home'))
    const id = Object.values(store.get().terminals).find((t) => t.name === 'gone')!.id
    store.setCwd(id, '/w/new')
    expect(store.get().terminals[id].cwdMissing).toBeFalsy()
    expect(toLayout(store.get()).desktops[1].terminals[0].cwd).toBe('/w/new')
  })
})

describe('saveLayout / loadLayout', () => {
  it('saves and loads', async () => {
    const p = join(tmp(), 'layout.json')
    const f = toLayout(sample().get())
    await saveLayout(p, f)
    expect(await loadLayout(p)).toEqual(f)
  })
  it('returns null for a corrupt file', async () => {
    const p = join(tmp(), 'layout.json')
    writeFileSync(p, '{ not json')
    expect(await loadLayout(p)).toBeNull()
  })
  it('returns null for an unknown version or a missing file', async () => {
    const p = join(tmp(), 'layout.json')
    writeFileSync(p, JSON.stringify({ version: 99, desktops: [] }))
    expect(await loadLayout(p)).toBeNull()
    expect(await loadLayout(join(tmp(), 'none.json'))).toBeNull()
  })
})
