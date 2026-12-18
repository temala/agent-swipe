import type { Store } from '../../shared/store'
import type { StoreState } from '../../shared/types'
import { el } from '../api'
import type { TerminalPane } from './terminal-pane'

/** Lays the panes out on the horizontal track: one full-width desktop per entry, 1 or 2 panes each. */
export class DesktopsView {
  private desktopEls = new Map<string, HTMLElement>()
  private empty = el('div', 'empty-stage')

  constructor(
    private track: HTMLElement,
    private store: Store,
    private paneOf: (id: string) => TerminalPane | undefined
  ) {
    this.empty.innerHTML =
      '<div style="font-size:18px">No terminal yet</div>' +
      '<div><kbd>Ctrl+Alt+C</kbd> new Claude session &nbsp; <kbd>Ctrl+Alt+N</kbd> new shell</div>'
  }

  render(s: StoreState): void {
    if (s.desktops.length === 0) {
      this.track.replaceChildren(this.empty)
      this.desktopEls.clear()
      this.track.style.transform = ''
      return
    }
    const seen = new Set<string>()
    const children: HTMLElement[] = []
    for (const d of s.desktops) {
      seen.add(d.id)
      let dEl = this.desktopEls.get(d.id)
      if (!dEl) {
        dEl = el('div', 'desktop')
        this.desktopEls.set(d.id, dEl)
      }
      const panes = d.terminalIds.map((id) => this.paneOf(id)).filter((p): p is TerminalPane => !!p)
      const wanted: HTMLElement[] = []
      panes.forEach((p, i) => {
        p.root.style.flex = panes.length === 2 ? `0 0 calc(${(i === 0 ? d.split : 1 - d.split) * 100}% - 2.5px)` : '1 1 100%'
        p.setFocused(p.id === s.focusedTerminalId)
        wanted.push(p.root)
        if (i === 0 && panes.length === 2) wanted.push(this.splitter(d.id, dEl!))
      })
      if (!sameChildren(dEl, wanted)) dEl.replaceChildren(...wanted)
      children.push(dEl)
    }
    for (const id of [...this.desktopEls.keys()]) if (!seen.has(id)) this.desktopEls.delete(id)
    if (!sameChildren(this.track, children)) this.track.replaceChildren(...children)
    this.track.style.transform = `translateX(${-s.current * 100}%)`
  }

  private splitters = new Map<string, HTMLElement>()
  private splitter(desktopId: string, dEl: HTMLElement): HTMLElement {
    let sp = this.splitters.get(desktopId)
    if (sp) return sp
    sp = el('div', 'splitter')
    sp.onpointerdown = (e) => {
      sp!.setPointerCapture(e.pointerId)
      const rect = dEl.getBoundingClientRect()
      const move = (ev: PointerEvent) => this.store.setSplit(desktopId, (ev.clientX - rect.left) / rect.width)
      const up = () => {
        sp!.removeEventListener('pointermove', move)
        sp!.removeEventListener('pointerup', up)
      }
      sp!.addEventListener('pointermove', move)
      sp!.addEventListener('pointerup', up)
    }
    this.splitters.set(desktopId, sp)
    return sp
  }
}

function sameChildren(parent: HTMLElement, wanted: HTMLElement[]): boolean {
  const c = parent.children
  if (c.length !== wanted.length) return false
  for (let i = 0; i < wanted.length; i++) if (c[i] !== wanted[i]) return false
  return true
}
