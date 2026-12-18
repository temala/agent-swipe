import { describe, expect, it } from 'vitest'
import { Store, claudeSessions } from '../../src/shared/store'
import { defaultName } from '../../src/shared/naming'

const term = (cwd = '/repo/app') => ({ name: defaultName(cwd), customName: false, cwd, startCwd: cwd, launchClaude: false })

describe('Store', () => {
  it('splitCurrent returns null when the desktop already has 2 terminals', () => {
    const s = new Store()
    s.addDesktop(term())
    expect(s.splitCurrent(term())).toBeTypeOf('string')
    expect(s.splitCurrent(term())).toBeNull()
    expect(s.get().desktops[0].terminalIds).toHaveLength(2)
  })

  it('closing the last terminal of a desktop removes it and keeps current in range', () => {
    const s = new Store()
    s.addDesktop(term())
    const t2 = s.addDesktop(term())
    expect(s.get().current).toBe(1)
    s.closeTerminal(t2)
    expect(s.get().desktops).toHaveLength(1)
    expect(s.get().current).toBe(0)
    expect(s.get().terminals[t2]).toBeUndefined()
  })

  it('done on a non-visible terminal is unseen until its desktop is shown', () => {
    const s = new Store()
    const t1 = s.addDesktop(term())
    s.addDesktop(term())
    s.setState(t1, 'done')
    expect(s.get().terminals[t1].unseen).toBe(true)
    s.goTo(0)
    expect(s.get().terminals[t1].unseen).toBe(false)
  })

  it('done on the visible terminal is not unseen', () => {
    const s = new Store()
    const t1 = s.addDesktop(term())
    s.setState(t1, 'done')
    expect(s.get().terminals[t1].unseen).toBe(false)
  })

  it('renaming to blank reverts to the default name', () => {
    const s = new Store()
    const t1 = s.addDesktop(term('/repo/app'))
    s.rename(t1, 'my agent')
    expect(s.get().terminals[t1]).toMatchObject({ name: 'my agent', customName: true })
    s.rename(t1, '   ')
    expect(s.get().terminals[t1]).toMatchObject({ name: defaultName('/repo/app'), customName: false })
  })

  it('setCwd updates the default name only when not custom', () => {
    const s = new Store()
    const t1 = s.addDesktop(term('/a/one'))
    s.setCwd(t1, '/a/two')
    expect(s.get().terminals[t1].name).toBe('two')
    s.rename(t1, 'keep')
    s.setCwd(t1, '/a/three')
    expect(s.get().terminals[t1].name).toBe('keep')
  })

  it('reorder keeps current pointing at the same desktop', () => {
    const s = new Store()
    const a = s.addDesktop(term())
    s.addDesktop(term())
    s.addDesktop(term())
    s.goTo(0)
    s.reorder(0, 2)
    expect(s.get().desktops[2].terminalIds).toEqual([a])
    expect(s.get().current).toBe(2)
  })

  it('move and goTo clamp to the existing desktops', () => {
    const s = new Store()
    s.addDesktop(term())
    s.addDesktop(term())
    s.move(1)
    expect(s.get().current).toBe(1)
    s.goTo(-5)
    expect(s.get().current).toBe(0)
    s.move(-1)
    expect(s.get().current).toBe(0)
  })

  it('keeps the folders Claude edited, most recent first, without duplicates, max 5', () => {
    const s = new Store()
    const t1 = s.addDesktop(term())
    for (const f of ['/a/x.ts', '/b/y.ts', '/a/z.ts', '/c/1', '/d/1', '/e/1', '/f/1']) s.addWorkPath(t1, f)
    expect(s.get().terminals[t1].workDirs).toEqual(['/f', '/e', '/d', '/c', '/a'])
    s.addWorkPath(t1, 'C:\\w\\r\\f.cs')
    expect(s.get().terminals[t1].workDirs?.[0]).toBe('C:\\w\\r')
  })

  it('adds a work folder directly, most recent first', () => {
    const s = new Store()
    const t1 = s.addDesktop(term())
    s.addWorkDir(t1, '/a')
    s.addWorkDir(t1, '/b')
    s.addWorkDir(t1, '/a')
    expect(s.get().terminals[t1].workDirs).toEqual(['/a', '/b'])
  })

  it('notifies subscribers on change', () => {
    const s = new Store()
    let calls = 0
    const off = s.subscribe(() => calls++)
    s.addDesktop(term())
    off()
    s.addDesktop(term())
    expect(calls).toBe(1)
  })
})

describe('claudeSessions', () => {
  it('lists claude terminals sorted needs-you > done > working > idle, then by desktop', () => {
    const s = new Store()
    const a = s.addDesktop(term()) // d0 idle
    const b = s.addDesktop(term()) // d1 working
    const c = s.addDesktop(term()) // d2 done
    const d = s.addDesktop(term()) // d3 needs-you
    const plain = s.addDesktop(term()) // d4 plain shell
    s.setSession(a, 'sa')
    s.setState(a, 'idle')
    s.setState(b, 'working')
    s.setState(c, 'done')
    s.setState(d, 'needs-you')
    const list = claudeSessions(s.get())
    expect(list.map((x) => x.terminalId)).toEqual([d, c, b, a])
    expect(list[0].desktop).toBe(3)
    expect(list.find((x) => x.terminalId === plain)).toBeUndefined()
  })
})

describe('defaultName', () => {
  it('uses folder and branch', () => {
    expect(defaultName('/x/agent-swipe', 'main')).toBe('agent-swipe · main')
    expect(defaultName('C:\\Users\\me\\proj')).toBe('proj')
  })
})
