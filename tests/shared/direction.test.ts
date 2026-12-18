import { describe, expect, it } from 'vitest'
import { edgeArrows } from '../../src/shared/direction'
import { Store } from '../../src/shared/store'

const t = { name: 'x', customName: false, cwd: '/x', startCwd: '/x', launchClaude: true }

function fiveDesktops() {
  const s = new Store()
  const ids = [0, 1, 2, 3, 4].map(() => s.addDesktop(t))
  return { s, ids }
}

describe('edgeArrows', () => {
  it('points to the nearest unseen terminal on each side', () => {
    const { s, ids } = fiveDesktops()
    s.goTo(2)
    s.setState(ids[0], 'done')
    s.setState(ids[4], 'needs-you')
    const a = edgeArrows(s.get())
    expect(a.left).toEqual({ distance: 2, state: 'done', terminalId: ids[0] })
    expect(a.right).toEqual({ distance: 2, state: 'needs-you', terminalId: ids[4] })
  })

  it('prefers needs-you over a nearer done on the same side', () => {
    const { s, ids } = fiveDesktops()
    s.goTo(0)
    s.setState(ids[1], 'done')
    s.setState(ids[3], 'needs-you')
    expect(edgeArrows(s.get()).right).toEqual({ distance: 3, state: 'needs-you', terminalId: ids[3] })
  })

  it('is empty when nothing is unseen', () => {
    const { s } = fiveDesktops()
    expect(edgeArrows(s.get())).toEqual({})
  })
})
