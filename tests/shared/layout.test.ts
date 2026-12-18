import { describe, expect, it } from 'vitest'
import { Store } from '../../src/shared/store'
import { fromLayout, toLayout } from '../../src/shared/layout'

describe('layout', () => {
  it('keeps the folders Claude worked in across a restart', () => {
    const s = new Store()
    const id = s.addDesktop({ name: 'app', customName: false, cwd: '/start', startCwd: '/start', launchClaude: false })
    s.addWorkDir(id, '/other/repo')
    const back = fromLayout(toLayout(s.get()), () => true, '/home')
    expect(Object.values(back.terminals)[0].workDirs).toEqual(['/other/repo'])
  })
})
