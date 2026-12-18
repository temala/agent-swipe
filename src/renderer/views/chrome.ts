import { edgeArrows } from '../../shared/direction'
import { claudeSessions, type Store } from '../../shared/store'
import type { StoreState } from '../../shared/types'
import { api, el } from '../api'

/** Top bar: brand, desktop strip (one pill per desktop), new buttons, keep-active toggle. */
export class AppBar {
  private strip = el('div', 'strip')
  private ka = el('button', 'ka', '⚡ Keep active')
  private hint = el('span', 'hint')

  constructor(root: HTMLElement, private store: Store, actions: { newShell(): void; newClaude(): void; overview(): void }) {
    const brand = el('span', 'brand', 'agent-swipe')
    const box = el('div', 'actions')
    const mk = (label: string, title: string, fn: () => void) => {
      const b = el('button', '', label)
      b.title = title
      b.onclick = fn
      return b
    }
    this.ka.title = 'Keep the PC and Teams active until 18:00 (Ctrl+Alt+K, works everywhere)'
    this.ka.onclick = async () => this.setKa(await api.keepActive.toggle())
    box.append(
      mk('⧉', 'Overview of all desktops (Ctrl+Alt+↑)', actions.overview),
      mk('+ Shell', 'New desktop with a shell (Ctrl+Alt+N)', actions.newShell),
      mk('+ Claude', 'New desktop running claude (Ctrl+Alt+C)', actions.newClaude),
      this.hint,
      this.ka
    )
    root.append(brand, this.strip, box)
    api.keepActive.onChange((a) => this.setKa(a))
    void api.keepActive.info().then((i) => {
      this.setKa(i.active)
      if (!i.shortcutOk) {
        this.hint.textContent = 'Ctrl+Alt+K taken'
        this.hint.title = 'Another app uses Ctrl+Alt+K (the testRTM.lnk desktop shortcut?). Remove that hotkey, then restart agent-swipe.'
      }
    })
  }

  private setKa(active: boolean): void {
    this.ka.classList.toggle('on', active)
    this.ka.textContent = active ? '⚡ Active' : '⚡ Keep active'
  }

  render(s: StoreState): void {
    const pills = s.desktops.map((d, i) => {
      const p = el('div', `pill${i === s.current ? ' current' : ''}`)
      p.append(el('span', 'num', String(i + 1)))
      for (const id of d.terminalIds) {
        const t = s.terminals[id]
        if (!t) continue
        const dot = el('span', `dot ${t.state}`)
        p.append(dot, el('span', '', t.name))
      }
      p.onclick = () => this.store.goTo(i)
      return p
    })
    this.strip.replaceChildren(...pills)
    const cur = pills[s.current]
    if (cur) {
      const left = cur.offsetLeft - this.strip.offsetLeft
      if (left < this.strip.scrollLeft) this.strip.scrollLeft = left
      else if (left + cur.offsetWidth > this.strip.scrollLeft + this.strip.clientWidth)
        this.strip.scrollLeft = left + cur.offsetWidth - this.strip.clientWidth
    }
  }
}

/** Left sidebar: Claude sessions, most urgent first. Click → that desktop and terminal. */
export class Sidebar {
  constructor(private root: HTMLElement, private body: HTMLElement, private store: Store, private onPick: (terminalId: string) => void) {}

  render(s: StoreState): void {
    this.root.classList.toggle('pinned', s.sidebarPinned)
    this.body.classList.toggle('pinned', s.sidebarPinned)
    const head = el('div', 'head')
    head.append(el('span', '', 'Claude sessions'))
    const pin = el('button', '', s.sidebarPinned ? '⇤' : '📌')
    pin.title = 'Pin / unpin (Ctrl+Alt+B)'
    pin.onclick = () => this.store.setSidebarPinned(!s.sidebarPinned)
    head.append(pin)
    const items = claudeSessions(s).map((e) => {
      const it = el('div', `item${e.desktop === s.current ? ' current' : ''}`)
      it.title = `${e.name} - desktop ${e.desktop + 1} - ${e.state}`
      it.append(el('span', `dot ${e.state}`), el('span', 'name', e.name), el('span', 'desk', String(e.desktop + 1)))
      it.onclick = () => this.onPick(e.terminalId)
      return it
    })
    this.root.replaceChildren(head, ...(items.length ? items : [el('div', 'empty', 'No Claude session yet')]))
  }
}

/** Left/right edge arrows towards the nearest finished or waiting agent. */
export class EdgeArrows {
  constructor(private root: HTMLElement, private onGo: (terminalId: string) => void) {}

  render(s: StoreState): void {
    const a = edgeArrows(s)
    const out: HTMLElement[] = []
    for (const side of ['left', 'right'] as const) {
      const arrow = a[side]
      if (!arrow) continue
      const t = s.terminals[arrow.terminalId]
      const b = el('div', `arrow ${side} ${arrow.state}`)
      b.textContent = side === 'left' ? `← ${arrow.distance}` : `${arrow.distance} →`
      b.title = `${t?.name ?? ''}: ${arrow.state === 'done' ? 'finished' : 'needs you'}`
      b.onclick = () => this.onGo(arrow.terminalId)
      out.push(b)
    }
    this.root.replaceChildren(...out)
  }
}
