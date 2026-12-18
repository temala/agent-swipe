import type { Store } from '../../shared/store'
import type { StoreState } from '../../shared/types'
import { el } from '../api'

/** Mission-Control-like grid of desktops. Click to go, drag to reorder, Esc to close. */
export class Overview {
  private root = el('div', 'overview')
  private visible = false

  constructor(private host: HTMLElement, private store: Store) {
    this.root.onclick = (e) => {
      if (e.target === this.root) this.close()
    }
  }

  get isOpen(): boolean {
    return this.visible
  }

  toggle(): void {
    if (this.visible) this.close()
    else this.open()
  }

  open(): void {
    this.visible = true
    this.render(this.store.get())
    this.host.append(this.root)
  }

  close(): void {
    this.visible = false
    this.root.remove()
  }

  render(s: StoreState): void {
    if (!this.visible) return
    const cards = s.desktops.map((d, i) => {
      const card = el('div', `card${i === s.current ? ' current' : ''}`)
      card.draggable = true
      card.append(el('div', 'cnum', `Desktop ${i + 1}`))
      for (const id of d.terminalIds) {
        const t = s.terminals[id]
        if (!t) continue
        const row = el('div', 'cterm')
        row.append(el('span', `dot ${t.state}`), el('span', '', t.name))
        card.append(row)
      }
      card.onclick = () => {
        this.store.goTo(i)
        this.close()
      }
      card.ondragstart = (e) => e.dataTransfer?.setData('text/plain', String(i))
      card.ondragover = (e) => {
        e.preventDefault()
        card.classList.add('dragover')
      }
      card.ondragleave = () => card.classList.remove('dragover')
      card.ondrop = (e) => {
        e.preventDefault()
        const from = Number(e.dataTransfer?.getData('text/plain'))
        if (!Number.isNaN(from)) this.store.reorder(from, i)
      }
      return card
    })
    this.root.replaceChildren(...cards)
  }
}
