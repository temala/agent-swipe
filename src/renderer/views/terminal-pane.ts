import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal as XTerm, type ILink } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { findMarkdownLinks, resolveTarget } from '../../shared/links'
import type { Terminal } from '../../shared/types'
import { api, el, shortPath } from '../api'
import { clipboardAction, matchShortcut } from '../input/keys'

export interface PaneCallbacks {
  onFocus(id: string): void
  onRename(id: string, name: string): void
  onChanges(id: string): void
  onSplit(): void
  onClose(id: string): void
  onOpenMarkdown(id: string, target: string, external: boolean): void
}

const THEME = {
  background: '#111317',
  foreground: '#d7dae0',
  cursor: '#58a6ff',
  selectionBackground: '#58a6ff55',
  black: '#1e222a', red: '#f85149', green: '#3fb950', yellow: '#d29922', blue: '#58a6ff', magenta: '#bc8cff', cyan: '#39c5cf', white: '#d7dae0',
  brightBlack: '#6e7681', brightRed: '#ff7b72', brightGreen: '#56d364', brightYellow: '#e3b341', brightBlue: '#79c0ff', brightMagenta: '#d2a8ff', brightCyan: '#56d4dd', brightWhite: '#ffffff'
}

/** One terminal: title bar (name, state, cwd, actions) + xterm bound to a PTY in main. */
export class TerminalPane {
  readonly root = el('div', 'pane')
  private titleName = el('span', 'name')
  private dot = el('span', 'dot')
  private cwdEl = el('span', 'cwd')
  private warnEl = el('span', 'warn')
  private termHost = el('div', 'term')
  private xterm: XTerm
  private fit = new FitAddon()
  private spawned = false
  private exited = false
  private model: Terminal
  private resizeObs: ResizeObserver

  constructor(model: Terminal, private cb: PaneCallbacks) {
    this.model = model
    const bar = el('div', 'titlebar')
    const changes = el('button', '', 'Changes')
    changes.title = 'Git changes of this folder (Ctrl+Alt+G)'
    changes.onclick = () => cb.onChanges(this.model.id)
    const split = el('button', '', '⊞')
    split.title = 'Split this desktop (Ctrl+Alt+D)'
    split.onclick = () => cb.onSplit()
    const close = el('button', '', '✕')
    close.title = 'Close this terminal (Ctrl+Alt+W)'
    close.onclick = () => cb.onClose(this.model.id)
    this.titleName.title = 'Double-click or F2 to rename'
    this.titleName.ondblclick = () => this.startRename()
    bar.append(this.dot, this.titleName, this.warnEl, this.cwdEl, changes, split, close)
    this.root.append(bar, this.termHost)
    this.root.addEventListener('mousedown', () => cb.onFocus(this.model.id))

    this.xterm = new XTerm({
      fontFamily: "'Cascadia Mono', 'Cascadia Code', Menlo, Consolas, monospace",
      fontSize: 13,
      cursorBlink: true,
      scrollback: 10000,
      allowProposedApi: true,
      theme: THEME
    })
    this.xterm.loadAddon(this.fit)
    this.xterm.loadAddon(new WebLinksAddon((ev, uri) => this.openUri(ev, uri)))
    this.xterm.registerLinkProvider({ provideLinks: (y, done) => done(this.markdownLinks(y)) })
    // Keep our Ctrl+Alt shortcuts and F2 away from the shell.
    this.xterm.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true
      if (matchShortcut(e)) return false
      const action = clipboardAction(e, this.xterm.hasSelection(), api.platform)
      if (!action) return true
      e.preventDefault()
      if (action === 'copy') {
        api.clipboard.write(this.xterm.getSelection())
        this.xterm.clearSelection()
      } else {
        void api.clipboard.read().then((text) => text && this.xterm.paste(text))
      }
      return false
    })
    // Copy as soon as a selection is made with the mouse, like in Claude Code.
    // (xterm keeps mouseup to itself, so wait until the selection stops changing.)
    let copyTimer: number | undefined
    this.xterm.onSelectionChange(() => {
      window.clearTimeout(copyTimer)
      copyTimer = window.setTimeout(() => {
        if (this.xterm.hasSelection()) api.clipboard.write(this.xterm.getSelection())
      }, 200)
    })
    this.xterm.onData((d) => api.pty.write(this.model.id, d))
    this.xterm.onResize(({ cols, rows }) => api.pty.resize(this.model.id, cols, rows))
    this.xterm.textarea?.addEventListener('focus', () => cb.onFocus(this.model.id))
    this.resizeObs = new ResizeObserver(() => this.refit())
    this.update(model)
  }

  get id(): string {
    return this.model.id
  }

  /** Opens xterm and the PTY the first time the pane is attached to the DOM. */
  async attach(resumeSessionId?: string): Promise<void> {
    if (this.spawned) return
    this.spawned = true
    this.xterm.open(this.termHost)
    try {
      this.xterm.loadAddon(new WebglAddon())
    } catch {
      /* canvas fallback */
    }
    this.resizeObs.observe(this.termHost)
    this.refit()
    const r = await api.pty.spawn({
      id: this.model.id,
      cwd: this.model.cwd,
      cols: this.xterm.cols,
      rows: this.xterm.rows,
      launchClaude: this.model.launchClaude,
      resumeSessionId
    })
    if (r.cwdMissing) {
      this.warnEl.textContent = '⚠'
      this.warnEl.title = `Saved folder not found: ${this.model.startCwd}`
    }
  }

  write(data: string): void {
    this.xterm.write(data)
  }

  markExited(code: number): void {
    if (this.exited) return
    this.exited = true
    this.xterm.write(`\r\n\x1b[90m[process exited with code ${code} - press Ctrl+Alt+W to close]\x1b[0m\r\n`)
  }

  update(m: Terminal): void {
    this.model = m
    if (!this.titleName.querySelector('input')) this.titleName.textContent = m.name
    this.dot.className = `dot ${m.state}`
    this.dot.title = m.state === 'none' ? 'shell' : m.state
    this.cwdEl.textContent = shortPath(m.cwd)
    this.cwdEl.title = m.cwd
    if (m.cwdMissing && !this.warnEl.textContent) {
      this.warnEl.textContent = '⚠'
      this.warnEl.title = 'Saved folder not found: opened in your home folder'
    }
  }

  setFocused(f: boolean): void {
    this.root.classList.toggle('focused', f)
  }

  focus(): void {
    this.xterm.focus()
  }

  refit(): void {
    if (!this.spawned || this.termHost.clientWidth === 0) return
    try {
      this.fit.fit()
    } catch {
      /* not visible yet */
    }
  }

  startRename(): void {
    if (this.titleName.querySelector('input')) return
    const input = el('input', 'rename')
    input.value = this.model.name
    this.titleName.textContent = ''
    this.titleName.append(input)
    input.focus()
    input.select()
    let done = false
    const finish = (save: boolean) => {
      if (done) return
      done = true
      const value = input.value
      input.remove()
      this.titleName.textContent = this.model.name
      if (save) this.cb.onRename(this.model.id, value)
      this.focus()
    }
    input.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Enter') finish(true)
      if (e.key === 'Escape') finish(false)
    }
    input.onblur = () => finish(true)
  }

  dispose(): void {
    this.resizeObs.disconnect()
    this.xterm.dispose()
    api.pty.kill(this.model.id)
    this.root.remove()
  }

  private openUri(ev: MouseEvent, uri: string): void {
    if (/\.(md|markdown)$/i.test(new URL(uri).pathname)) this.cb.onOpenMarkdown(this.model.id, uri, ev.shiftKey)
    else api.openExternal(uri)
  }

  private markdownLinks(y: number): ILink[] {
    const line = this.xterm.buffer.active.getLine(y - 1)?.translateToString(true) ?? ''
    return findMarkdownLinks(line)
      .filter((l) => !/^https?:/i.test(l.target)) // http(s) handled by the web-links addon
      .map((l) => ({
        range: { start: { x: l.start + 1, y }, end: { x: l.end, y } },
        text: l.target,
        decorations: { underline: true, pointerCursor: true },
        activate: (ev: MouseEvent) => this.cb.onOpenMarkdown(this.model.id, l.target, ev.shiftKey)
      }))
  }

  /** Resolve a link target against this terminal's current cwd. */
  resolve(target: string) {
    return resolveTarget(target, this.model.cwd)
  }
}
