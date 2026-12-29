import { describe, expect, it } from 'vitest'
import { Store } from '../../src/shared/store'
import { fromLayout, toLayout } from '../../src/shared/layout'

describe('layout', () => {
  it('keeps the repos Claude changed across a restart', () => {
    const s = new Store()
    const id = s.addDesktop({ name: 'app', customName: false, cwd: '/start', startCwd: '/start', launchClaude: false })
    s.addChangedRepo(id, '/other/repo')
    const back = fromLayout(toLayout(s.get()), () => true, '/home')
    expect(Object.values(back.terminals)[0].changedRepos).toEqual(['/other/repo'])
  })
})
