import './styles.css'
import { fromLayout, toLayout } from '../shared/layout'
import { Store } from '../shared/store'
import { defaultName } from '../shared/naming'
import { samePath } from '../shared/paths'
import type { NewTerminal, StoreState } from '../shared/types'
import { api } from './api'
import { matchShortcut, type Shortcut } from './input/keys'
import { createSwipeDetector, mouseButtonMove } from './input/swipe'
import { ChangesPanel } from './views/changes-panel'
import { AppBar, EdgeArrows, Sidebar } from './views/chrome'
import { DesktopsView } from './views/desktops'
import { MdPanel } from './views/md-panel'
import { Overview } from './views/overview'
import { TerminalPane } from './views/terminal-pane'

const $ = (id: string) => document.getElementById(id)!

async function boot(): Promise<void> {
  const home = await api.os.home()
  const store = new Store()
  const panes = new Map<string, TerminalPane>()
  const resumeIds = new Map<string, string>() // terminals restored from the saved layout

  // ---- restore -------------------------------------------------------------
  const saved = await api.layout.load()
  if (saved) {
    const cwds = saved.desktops.flatMap((d) => d.terminals.map((t) => t.cwd))
    const exists = await api.fs.exists(cwds)
    const known = new Map(cwds.map((c, i) => [c, exists[i]]))
    const state = fromLayout(saved, (p) => known.get(p) ?? false, home)
    // A session cannot be resumed from another folder: skip resume when the saved folder is missing.
    for (const t of Object.values(state.terminals)) if (t.claudeSessionId && !t.cwdMissing) resumeIds.set(t.id, t.claudeSessionId)
    store.replace(state)
  }

  // ---- panes ---------------------------------------------------------------
  const focusedCwd = () => {
    const s = store.get()
    return (s.focusedTerminalId && s.terminals[s.focusedTerminalId]?.cwd) || home
  }
  const newTerminal = (launchClaude: boolean): NewTerminal => {
    const cwd = focusedCwd()
    return { name: defaultName(cwd), customName: false, cwd, startCwd: cwd, launchClaude }
  }

  /** Where to look for changes: folders Claude edited (most recent first), then the terminal's cwd. */
  const changeFolders = (id: string): string[] => {
    const t = store.get().terminals[id]
    return t ? [...(t.workDirs ?? []), t.cwd] : [home]
  }

  const overlay = $('overlay')
  const changes = new ChangesPanel(overlay, () => changes.close())
  const mdPanel = new MdPanel(overlay, () => mdPanel.close())
  const overview = new Overview(overlay, store)

  const pick = (terminalId: string) => {
    const i = store.desktopIndexOf(terminalId)
    if (i < 0) return
    overview.close()
    store.goTo(i)
    store.focus(terminalId)
  }

  const callbacks = {
    onFocus: (id: string) => {
      if (store.get().focusedTerminalId !== id) store.focus(id)
    },
    onRename: (id: string, name: string) => store.rename(id, name),
    onChanges: (id: string) => void changes.open(changeFolders(id)),
    onSplit: () => store.splitCurrent(newTerminal(false)),
    onClose: (id: string) => store.closeTerminal(id),
    onOpenMarkdown: (id: string, target: string, external: boolean) => {
      const t = panes.get(id)?.resolve(target)
      if (!t) return
      if (external) t.kind === 'file' ? api.openPath(t.path) : api.openExternal(t.url)
      else void mdPanel.open(t)
    }
  }

  const syncPanes = (s: StoreState) => {
    for (const [id, p] of panes) {
      if (!s.terminals[id]) {
        p.dispose()
        panes.delete(id)
      }
    }
    for (const t of Object.values(s.terminals)) {
      const p = panes.get(t.id)
      if (p) p.update(t)
      else panes.set(t.id, new TerminalPane(t, callbacks))
    }
  }

  const desktops = new DesktopsView($('track'), store, (id) => panes.get(id))
  const appbar = new AppBar($('appbar'), store, {
    newShell: () => store.addDesktop(newTerminal(false)),
    newClaude: () => store.addDesktop(newTerminal(true)),
    overview: () => overview.toggle()
  })
  const sidebar = new Sidebar($('sidebar'), $('body'), store, pick)
  const arrows = new EdgeArrows($('arrows'), pick)

  // ---- render loop ---------------------------------------------------------
  let lastFocus: string | undefined
  let lastCurrent = -1
  let saveTimer: number | undefined
  const render = (s: StoreState) => {
    syncPanes(s)
    desktops.render(s)
    appbar.render(s)
    sidebar.render(s)
    arrows.render(s)
    overview.render(s)
    for (const id of s.desktops.flatMap((d) => d.terminalIds)) {
      void panes.get(id)?.attach(resumeIds.get(id)).then(() => resumeIds.delete(id))
    }
    if (s.focusedTerminalId !== lastFocus || s.current !== lastCurrent) {
      lastFocus = s.focusedTerminalId
      lastCurrent = s.current
      requestAnimationFrame(() => {
        for (const id of s.desktops[s.current]?.terminalIds ?? []) panes.get(id)?.refit()
        if (!changes.isOpen && !mdPanel.isOpen && s.focusedTerminalId) panes.get(s.focusedTerminalId)?.focus()
      })
    }
    window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => void api.layout.save(toLayout(store.get())), 1000)
  }
  store.subscribe(render)
  render(store.get())
  window.addEventListener('beforeunload', () => void api.layout.save(toLayout(store.get())))

  // ---- PTY and agent events --------------------------------------------------
  api.pty.onData((id, data) => panes.get(id)?.write(data))
  api.pty.onExit((id, code) => panes.get(id)?.markExited(code))
  const moveTo = async (id: string, cwd: string) => {
    const t = store.get().terminals[id]
    if (!t || samePath(t.cwd, cwd, api.platform)) return
    const branch = (await api.git.branch(cwd)) ?? undefined
    if (samePath(store.get().terminals[id]?.cwd ?? '', cwd, api.platform)) return
    store.setCwd(id, cwd, branch)
  }
  api.pty.onCwd((id, cwd) => void moveTo(id, cwd))
  api.agent.onEvent((id, e) => {
    const before = store.get().terminals[id]
    if (!before) return
    if (e.sessionId) store.setSession(id, e.sessionId)
    if (e.cwd) void moveTo(id, e.cwd)
    if (e.workPath) store.addWorkPath(id, e.workPath)
    if (e.workDir) store.addWorkDir(id, e.workDir)
    if (e.state) {
      store.setState(id, e.state)
      if ((e.state === 'done' || e.state === 'needs-you') && !document.hasFocus()) {
        const n = new Notification(`${before.name}: ${e.state === 'done' ? 'finished' : 'needs you'}`, {
          body: `Desktop ${store.desktopIndexOf(id) + 1}`,
          silent: e.state === 'done'
        })
        n.onclick = () => {
          api.focusWindow()
          pick(id)
        }
      }
    }
  })

  // ---- keyboard and swipe ----------------------------------------------------
  const run = (sc: Shortcut) => {
    const s = store.get()
    switch (sc.type) {
      case 'move':
        return store.move(sc.delta)
      case 'goto':
        return store.goTo(sc.index)
      case 'overview':
        return overview.toggle()
      case 'new-shell':
        return void store.addDesktop(newTerminal(false))
      case 'new-claude':
        return void store.addDesktop(newTerminal(true))
      case 'split':
        return void store.splitCurrent(newTerminal(false))
      case 'close':
        return s.focusedTerminalId && store.closeTerminal(s.focusedTerminalId)
      case 'sidebar':
        return store.setSidebarPinned(!s.sidebarPinned)
      case 'changes':
        return void (changes.isOpen ? changes.close() : changes.open(s.focusedTerminalId ? changeFolders(s.focusedTerminalId) : [home]))
      case 'rename':
        return s.focusedTerminalId && panes.get(s.focusedTerminalId)?.startRename()
    }
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (mdPanel.handleKey(e)) return e.preventDefault()
      if (e.key === 'Escape' && changes.isOpen) return changes.close(), e.preventDefault()
      if (e.key === 'Escape' && overview.isOpen) return overview.close(), e.preventDefault()
      const sc = matchShortcut(e)
      if (!sc) return
      if (sc.type === 'rename' && (e.target as HTMLElement)?.tagName === 'INPUT') return
      e.preventDefault()
      e.stopPropagation()
      if (changes.isOpen && sc.type !== 'changes') changes.close()
      if (mdPanel.isOpen) mdPanel.close()
      run(sc)
    },
    true
  )

  // Mouse side buttons (Back/Forward). Swallow mousedown too so nothing else reacts to them.
  for (const type of ['mousedown', 'mouseup'] as const) {
    window.addEventListener(
      type,
      (e) => {
        const dir = mouseButtonMove(e.button)
        if (dir === null) return
        e.preventDefault()
        e.stopPropagation()
        if (type === 'mouseup' && !changes.isOpen && !mdPanel.isOpen && !overview.isOpen) store.move(dir)
      },
      true
    )
  }

  const swipe = createSwipeDetector((dir) => store.move(dir))
  $('stage').addEventListener(
    'wheel',
    (e) => {
      if (changes.isOpen || mdPanel.isOpen || overview.isOpen) return
      if (swipe(e)) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    { capture: true, passive: false }
  )
}

void boot().catch((e) => api.log('error', `boot failed: ${(e as Error).stack ?? e}`))
