import { describe, expect, it } from 'vitest'
import { Store } from '../../src/shared/store'
import { fromLayout, toLayout } from '../../src/shared/layout'

describe('layout', () => {
  it('keeps the repos Claude worked on across a restart', () => {
    const s = new Store()
    const id = s.addDesktop({ name: 'app', customName: false, cwd: '/start', startCwd: '/start', launchClaude: false })
    s.addRepo(id, '/other/repo', true)
    s.addRepo(id, '/read/repo', false)
    const back = fromLayout(toLayout(s.get()), () => true, '/home')
    const t = Object.values(back.terminals)[0]
    expect(t.changedRepos).toEqual(['/other/repo'])
    expect(t.readRepos).toEqual(['/read/repo'])
  })
})
