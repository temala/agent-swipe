import type { LayoutFile, StoreState, Terminal } from './types'

export function toLayout(s: StoreState): LayoutFile {
  return {
    version: 1,
    current: s.current,
    sidebarPinned: s.sidebarPinned,
    desktops: s.desktops.map((d) => ({
      split: d.split,
      terminals: d.terminalIds.map((id) => {
        const t = s.terminals[id]
        // A folder missing at startup (late drive, VPN share) keeps its saved path until the user moves.
        const cwd = t.cwdMissing ? t.startCwd : t.cwd
        const out: LayoutFile['desktops'][number]['terminals'][number] = { name: t.name, customName: t.customName, cwd }
        if (t.claudeSessionId) out.claudeSessionId = t.claudeSessionId
        if (t.changedRepos?.length) out.changedRepos = t.changedRepos
        if (t.readRepos?.length) out.readRepos = t.readRepos
        return out
      })
    }))
  }
}

/** Rebuild the store state. A cwd that no longer exists falls back to home and is flagged. */
export function fromLayout(f: LayoutFile, exists: (p: string) => boolean, home: string): StoreState {
  const terminals: Record<string, Terminal> = {}
  let n = 0
  const desktops = f.desktops
    .filter((d) => d.terminals.length > 0)
    .map((d, i) => ({
      id: `d${i}`,
      split: d.split,
      terminalIds: d.terminals.slice(0, 2).map((t) => {
        const id = `r${n++}`
        const ok = exists(t.cwd)
        terminals[id] = {
          id,
          name: t.name,
          customName: t.customName,
          cwd: ok ? t.cwd : home,
          startCwd: t.cwd,
          claudeSessionId: t.claudeSessionId,
          state: t.claudeSessionId ? 'idle' : 'none',
          unseen: false,
          launchClaude: false,
          ...(ok ? {} : { cwdMissing: true })
        }
        if (!t.claudeSessionId) delete terminals[id].claudeSessionId
        if (t.changedRepos?.length) terminals[id].changedRepos = t.changedRepos
        if (t.readRepos?.length) terminals[id].readRepos = t.readRepos
        return id
      })
    }))
  const current = Math.max(0, Math.min(f.current, desktops.length - 1))
  return { desktops, terminals, current, sidebarPinned: f.sidebarPinned, focusedTerminalId: desktops[current]?.terminalIds[0] }
}
