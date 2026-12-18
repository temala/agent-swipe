import DOMPurify from 'dompurify'
import hljs from 'highlight.js'
import 'highlight.js/styles/github-dark.css'
import MarkdownIt from 'markdown-it'
import anchor from 'markdown-it-anchor'
import footnote from 'markdown-it-footnote'
import taskLists from 'markdown-it-task-lists'
import type { MdTarget } from '../../shared/types'
import { api, el } from '../api'

const md: MarkdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
  highlight: (code, lang) => {
    if (lang === 'mermaid') return `<pre class="mermaid">${md.utils.escapeHtml(code)}</pre>`
    if (lang && hljs.getLanguage(lang)) return `<pre><code class="hljs">${hljs.highlight(code, { language: lang }).value}</code></pre>`
    return `<pre><code class="hljs">${md.utils.escapeHtml(code)}</code></pre>`
  }
})
  .use(anchor, { slugify: (s: string) => s.trim().toLowerCase().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') })
  .use(footnote)
  .use(taskLists, { enabled: false })

const sep = (base: string) => (base.includes('\\') ? '\\' : '/')
const joinPath = (base: string, rel: string) => {
  const s = sep(base)
  const parts = (base.replace(/[\\/]+$/, '') + s + rel.replace(/[\\/]/g, s)).split(s)
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.') out.push(p)
  }
  return out.join(s)
}
const isAbs = (p: string) => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\\\')

/** Markdown reader: TOC on the left, rendered GFM, live reload, history, find. */
export class MdPanel {
  readonly root = el('div', 'panel')
  private sub = el('span', 'sub')
  private toc = el('nav', 'toc')
  private scroll = el('div', 'mdscroll')
  private article = el('article', 'md')
  private findInput = el('input')
  private history: MdTarget[] = []
  private index = -1
  private watched?: string
  private backBtn = el('button', '', '←')
  private fwdBtn = el('button', '', '→')

  constructor(host: HTMLElement, private onClose: () => void) {
    const head = el('div', 'phead')
    this.backBtn.title = 'Back (Alt+←)'
    this.fwdBtn.title = 'Forward (Alt+→)'
    this.backBtn.onclick = () => this.go(-1)
    this.fwdBtn.onclick = () => this.go(1)
    const ext = el('button', '', 'Open with…')
    ext.title = 'Open with the default app'
    ext.onclick = () => {
      const t = this.history[this.index]
      if (t?.kind === 'file') api.openPath(t.path)
      else if (t) api.openExternal(t.url)
    }
    const find = el('div', 'findbar')
    this.findInput.placeholder = 'Find (Ctrl+F)'
    this.findInput.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Enter') api.find(this.findInput.value, !e.shiftKey)
      if (e.key === 'Escape') {
        api.stopFind()
        this.findInput.value = ''
        this.scroll.focus({ preventScroll: true })
      }
    }
    find.append(this.findInput)
    const close = el('button', '', 'Close (Esc)')
    close.onclick = () => this.onClose()
    head.append(this.backBtn, this.fwdBtn, el('span', 'title', 'Markdown'), this.sub, find, ext, close)
    this.scroll.tabIndex = -1
    this.scroll.append(this.article)
    const body = el('div', 'pbody')
    body.append(this.toc, this.scroll)
    this.root.append(head, body)
    host.append(this.root)
    this.article.addEventListener('click', (e) => this.onLinkClick(e))
    api.md.onChanged((path) => {
      const t = this.history[this.index]
      if (this.isOpen && t?.kind === 'file' && t.path === path) void this.render(t, true)
    })
  }

  get isOpen(): boolean {
    return this.root.classList.contains('open')
  }

  /** Keys while open: Esc closes, Ctrl+F finds, Alt+←/→ history. Returns true if handled. */
  handleKey(e: KeyboardEvent): boolean {
    if (!this.isOpen) return false
    if (e.key === 'Escape') return this.onClose(), true
    if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') return this.findInput.focus(), this.findInput.select(), true
    if (e.altKey && !e.ctrlKey && e.key === 'ArrowLeft') return this.go(-1), true
    if (e.altKey && !e.ctrlKey && e.key === 'ArrowRight') return this.go(1), true
    return false
  }

  async open(t: MdTarget): Promise<void> {
    this.history = this.history.slice(0, this.index + 1)
    this.history.push(t)
    this.index = this.history.length - 1
    this.root.classList.add('open')
    await this.render(t, false)
    this.scroll.focus({ preventScroll: true })
  }

  close(): void {
    this.root.classList.remove('open')
    api.stopFind()
    if (this.watched) api.md.unwatch(this.watched)
    this.watched = undefined
  }

  private go(delta: number): void {
    const i = this.index + delta
    if (i < 0 || i >= this.history.length) return
    this.index = i
    void this.render(this.history[i], false)
  }

  private async render(t: MdTarget, keepScroll: boolean): Promise<void> {
    const top = this.scroll.scrollTop
    this.backBtn.disabled = this.index <= 0
    this.fwdBtn.disabled = this.index >= this.history.length - 1
    this.sub.textContent = t.kind === 'file' ? t.path : t.url
    const c = await api.md.load(t)
    if (c.error) {
      this.article.innerHTML = ''
      this.article.append(el('p', 'error', c.error))
      this.toc.replaceChildren()
      return
    }
    this.article.innerHTML = DOMPurify.sanitize(md.render(c.text))
    this.fixImages(c.baseDir, c.baseUrl)
    this.article.dataset.baseDir = c.baseDir ?? ''
    this.article.dataset.baseUrl = c.baseUrl ?? ''
    this.buildToc()
    await this.renderMermaid()
    this.scroll.scrollTop = keepScroll ? top : 0
    if (t.kind === 'file' && this.watched !== t.path) {
      if (this.watched) api.md.unwatch(this.watched)
      api.md.watch(t.path)
      this.watched = t.path
    }
  }

  private fixImages(baseDir?: string, baseUrl?: string): void {
    for (const img of this.article.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? ''
      if (/^(https?:|data:)/i.test(src)) continue
      if (baseUrl) img.src = new URL(src, baseUrl).toString()
      else if (baseDir) {
        const path = isAbs(src) ? src : joinPath(baseDir, decodeURIComponent(src))
        img.src = `md-asset://img/?p=${encodeURIComponent(path)}`
      }
    }
  }

  private buildToc(): void {
    const links = [...this.article.querySelectorAll<HTMLElement>('h1, h2, h3')].map((h) => {
      const a = el('a', h.tagName.toLowerCase(), h.textContent ?? '')
      a.href = '#'
      a.onclick = (e) => {
        e.preventDefault()
        h.scrollIntoView({ block: 'start' })
      }
      return a
    })
    this.toc.replaceChildren(...links)
  }

  private async renderMermaid(): Promise<void> {
    const nodes = this.article.querySelectorAll<HTMLElement>('pre.mermaid')
    if (nodes.length === 0) return
    try {
      const { default: mermaid } = await import('mermaid')
      mermaid.initialize({ startOnLoad: false, theme: 'dark', securityLevel: 'strict' })
      await mermaid.run({ nodes: [...nodes] })
    } catch (e) {
      api.log('warn', `mermaid failed: ${(e as Error).message}`)
    }
  }

  private onLinkClick(e: MouseEvent): void {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const href = a.getAttribute('href') ?? ''
    if (href.startsWith('#')) {
      this.article.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`)?.scrollIntoView({ block: 'start' })
      return
    }
    const baseUrl = this.article.dataset.baseUrl
    const baseDir = this.article.dataset.baseDir
    const [pathPart] = href.split('#')
    if (/^https?:/i.test(href) || baseUrl) {
      const url = baseUrl ? new URL(href, baseUrl).toString() : href
      if (/\.(md|markdown)$/i.test(new URL(url).pathname) && !e.shiftKey) void this.open({ kind: 'url', url })
      else api.openExternal(url)
      return
    }
    if (!baseDir || /^[a-z]+:/i.test(href)) return
    const path = isAbs(pathPart) ? pathPart : joinPath(baseDir, decodeURIComponent(pathPart))
    if (/\.(md|markdown)$/i.test(path) && !e.shiftKey) void this.open({ kind: 'file', path })
    else api.openPath(path)
  }
}
