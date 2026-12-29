import { describe, expect, it } from 'vitest'
import { repoLabel } from '../../src/shared/naming'

describe('repoLabel', () => {
  it('shows the parent folder, because many worktrees have the same name', () => {
    expect(repoLabel('D:/Sources/bug-238151/wt')).toBe('bug-238151/wt')
    expect(repoLabel('/home/me/app/')).toBe('me/app')
  })
  it('leaves out the drive and handles a repo at the root', () => {
    expect(repoLabel('D:/app')).toBe('app')
    expect(repoLabel('/app')).toBe('app')
  })
})
