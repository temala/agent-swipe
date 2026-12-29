import { defaultName } from './naming'
import type { AgentState, Desktop, NewTerminal, StoreState, Terminal } from './types'

const MAX_REPOS = 20

let seq = 0
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`

const STATE_RANK: Record<AgentState, number> = { 'needs-you': 0, done: 1, working: 2, idle: 3, none: 4 }

/** Single source of truth for desktops and terminals. Pure: no DOM, no Electron. */
export class Store {
  private state: StoreState
  private listeners = new Set<(s: StoreState) => void>()

  constructor(initial?: StoreState) {
    this.state = initial ?? { desktops: [], terminals: {}, current: 0, sidebarPinned: false }
  }

  get(): StoreState {
    return this.state
  }

  subscribe(fn: (s: StoreState) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Replace the whole state (used on restore). */
  replace(next: StoreState): void {
    this.commit(next)
  }

  addDesktop(t: NewTerminal): string {
    const terminal = this.makeTerminal(t)
    const desktop: Desktop = { id: newId('d'), terminalIds: [terminal.id], split: 0.5 }
    const desktops = [...this.state.desktops, desktop]
    this.commit({
      ...this.state,
      desktops,
      terminals: { ...this.state.terminals, [terminal.id]: terminal },
      current: desktops.length - 1,
      focusedTerminalId: terminal.id
    })
    return terminal.id
  }

  splitCurrent(t: NewTerminal): string | null {
    const d = this.state.desktops[this.state.current]
    if (!d || d.terminalIds.length >= 2) return null
    const terminal = this.makeTerminal(t)
    const desktops = this.state.desktops.map((x) => (x === d ? { ...x, terminalIds: [...x.terminalIds, terminal.id] } : x))
    this.commit({
      ...this.state,
      desktops,
      terminals: { ...this.state.terminals, [terminal.id]: terminal },
      focusedTerminalId: terminal.id
    })
    return terminal.id
  }

  closeTerminal(id: string): void {
    if (!this.state.terminals[id]) return
    const terminals = { ...this.state.terminals }
    delete terminals[id]
    const desktops = this.state.desktops
      .map((d) => ({ ...d, terminalIds: d.terminalIds.filter((t) => t !== id) }))
      .filter((d) => d.terminalIds.length > 0)
    const current = Math.max(0, Math.min(this.state.current, desktops.length - 1))
    const focusedTerminalId = desktops[current]?.terminalIds[0]
    this.commit({ ...this.state, desktops, terminals, current, focusedTerminalId })
  }

  goTo(index: number): void {
    const current = Math.max(0, Math.min(index, this.state.desktops.length - 1))
    const visible = this.state.desktops[current]?.terminalIds ?? []
    const terminals = { ...this.state.terminals }
    for (const id of visible) if (terminals[id].unseen) terminals[id] = { ...terminals[id], unseen: false }
    const focusedTerminalId = visible.includes(this.state.focusedTerminalId ?? '') ? this.state.focusedTerminalId : visible[0]
    this.commit({ ...this.state, current, terminals, focusedTerminalId })
  }

  move(delta: -1 | 1): void {
    this.goTo(this.state.current + delta)
  }

  reorder(from: number, to: number): void {
    const desktops = [...this.state.desktops]
    if (from < 0 || from >= desktops.length || to < 0 || to >= desktops.length) return
    const currentId = desktops[this.state.current]?.id
    const [moved] = desktops.splice(from, 1)
    desktops.splice(to, 0, moved)
    this.commit({ ...this.state, desktops, current: Math.max(0, desktops.findIndex((d) => d.id === currentId)) })
  }

  setSplit(desktopId: string, split: number): void {
    const clamped = Math.max(0.15, Math.min(0.85, split))
    this.commit({ ...this.state, desktops: this.state.desktops.map((d) => (d.id === desktopId ? { ...d, split: clamped } : d)) })
  }

  rename(id: string, name: string): void {
    const t = this.state.terminals[id]
    if (!t) return
    const trimmed = name.trim()
    this.patch(id, trimmed ? { name: trimmed, customName: true } : { name: defaultName(t.cwd), customName: false })
  }

  setState(id: string, s: AgentState): void {
    const t = this.state.terminals[id]
    if (!t) return
    const visible = this.state.desktops[this.state.current]?.terminalIds.includes(id) ?? false
    const unseen = (s === 'done' || s === 'needs-you') && !visible ? true : s === 'working' ? false : t.unseen && !visible
    this.patch(id, { state: s, unseen })
  }

  setCwd(id: string, cwd: string, branch?: string): void {
    const t = this.state.terminals[id]
    if (!t) return
    const moved = t.cwdMissing ? { cwdMissing: false } : {}
    this.patch(id, t.customName ? { cwd, ...moved } : { cwd, name: defaultName(cwd, branch), ...moved })
  }

  /** Remember a repo Claude used. The last changed one comes first; one that was only read keeps its place. */
  addRepo(id: string, root: string, changed: boolean): void {
    const t = this.state.terminals[id]
    if (!t) return
    const changedRepos = t.changedRepos ?? []
    const readRepos = t.readRepos ?? []
    if (changed) {
      if (changedRepos[0] === root) return
      this.patch(id, {
        changedRepos: [root, ...changedRepos.filter((r) => r !== root)].slice(0, MAX_REPOS),
        readRepos: readRepos.filter((r) => r !== root)
      })
    } else if (!changedRepos.includes(root) && !readRepos.includes(root)) {
      this.patch(id, { readRepos: [...readRepos, root].slice(-MAX_REPOS) })
    }
  }

  /** Where to look for changes: repos Claude changed, then the terminal's folder, then repos Claude only read. */
  workFolders(id: string): string[] {
    const t = this.state.terminals[id]
    return t ? [...(t.changedRepos ?? []), t.cwd, ...(t.readRepos ?? [])] : []
  }

  setSession(id: string, sessionId: string): void {
    this.patch(id, { claudeSessionId: sessionId })
  }

  focus(id: string): void {
    if (this.state.terminals[id]) this.commit({ ...this.state, focusedTerminalId: id })
  }

  setSidebarPinned(v: boolean): void {
    this.commit({ ...this.state, sidebarPinned: v })
  }

  desktopIndexOf(terminalId: string): number {
    return this.state.desktops.findIndex((d) => d.terminalIds.includes(terminalId))
  }

  private makeTerminal(t: NewTerminal): Terminal {
    return { ...t, id: newId('t'), state: t.launchClaude ? 'idle' : 'none', unseen: false }
  }

  private patch(id: string, p: Partial<Terminal>): void {
    this.commit({ ...this.state, terminals: { ...this.state.terminals, [id]: { ...this.state.terminals[id], ...p } } })
  }

  private commit(next: StoreState): void {
    this.state = next
    for (const fn of this.listeners) fn(next)
  }
}

export interface SessionEntry {
  terminalId: string
  name: string
  state: AgentState
  desktop: number
}

/** Claude sessions for the sidebar: needs-you > done > working > idle, then by desktop. */
export function claudeSessions(s: StoreState): SessionEntry[] {
  const out: SessionEntry[] = []
  s.desktops.forEach((d, desktop) => {
    for (const id of d.terminalIds) {
      const t = s.terminals[id]
      if (t && (t.claudeSessionId || t.state !== 'none')) out.push({ terminalId: id, name: t.name, state: t.state, desktop })
    }
  })
  return out.sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || a.desktop - b.desktop)
}
