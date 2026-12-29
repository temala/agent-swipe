import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import type { FileChange } from '../../shared/types'
import { lineEdit } from '../../shared/line-edit'
import { repoLabel } from '../../shared/naming'
import { samePath } from '../../shared/paths'
import { api, el } from '../api'

;(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = { getWorker: () => new EditorWorker() }

const LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json',
  cs: 'csharp', py: 'python', md: 'markdown', css: 'css', scss: 'scss', html: 'html', xml: 'xml', csproj: 'xml', yml: 'yaml',
  yaml: 'yaml', sql: 'sql', ps1: 'powershell', sh: 'shell', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', cpp: 'cpp', c: 'c', h: 'cpp'
}
const langOf = (p: string) => LANG[p.split('.').pop()?.toLowerCase() ?? ''] ?? 'plaintext'

/** Changes the text in place, so that the editor keeps its scroll position. */
function updateModel(model: monaco.editor.ITextModel, text: string): void {
  // Monaco drops the BOM when it creates a model.
  const e = lineEdit(model.getValue(), text.replace(/^\uFEFF/, ''))
  model.applyEdits([{ range: new monaco.Range(e.startLine, 1, e.endLine, model.getLineMaxColumn(e.endLine)), text: e.text }])
}

/** Azure DevOps-like "Files" view: tree of changed files on the left, side-by-side diff on the right. */
export class ChangesPanel {
  readonly root = el('div', 'panel')
  private sub = el('span', 'sub')
  private repos = el('div', 'repos')
  private files = el('div', 'files')
  private diffHost = el('div', 'diff')
  private body = el('div', 'pbody')
  private editor?: monaco.editor.IStandaloneDiffEditor
  private root_?: string
  private selected?: string
  private poll?: number
  private lastSig = ''
  /** What the editor shows, as read from git: Monaco normalizes the BOM and line endings, so its own text cannot be compared. */
  private shown?: { root: string; path: string; original: string; modified: string }

  constructor(host: HTMLElement, private onClose: () => void) {
    const head = el('div', 'phead')
    const refresh = el('button', '', '⟳ Refresh')
    refresh.onclick = () => void this.refresh(true)
    const close = el('button', '', 'Close (Esc)')
    close.onclick = () => this.onClose()
    head.append(el('span', 'title', 'Changes'), this.sub, refresh, close)
    this.root.append(head, this.repos, this.body)
    host.append(this.root)
  }

  get isOpen(): boolean {
    return this.root.classList.contains('open')
  }

  /**
   * folders: repos Claude changed (most recent first), then the terminal's cwd, then repos Claude only read.
   * Each is resolved to its git repo; the first repo is shown, the others become tabs.
   */
  async open(folders: string[]): Promise<void> {
    this.root.classList.add('open')
    const roots: string[] = []
    for (const r of await Promise.all(folders.map((f) => api.git.root(f)))) {
      if (r && !roots.some((x) => samePath(x, r, api.platform))) roots.push(r)
    }
    if (roots.length === 0) {
      this.repos.replaceChildren()
      this.sub.textContent = folders[0] ?? ''
      this.body.replaceChildren(el('div', 'message', 'Not a git repository'))
      return
    }
    this.renderRepoTabs(roots)
    await this.showRepo(roots[0])
  }

  /** One tab per repo; no tabs when there is nothing to choose. */
  private renderRepoTabs(roots: string[]): void {
    const tabs = roots.map((r) => {
      const b = el('button', 'repo-tab', repoLabel(r))
      b.title = r
      b.dataset.root = r
      b.onclick = () => void this.showRepo(r)
      return b
    })
    this.repos.replaceChildren(...(tabs.length > 1 ? tabs : []))
  }

  private async showRepo(root: string): Promise<void> {
    this.root_ = root
    this.selected = undefined
    this.lastSig = ''
    this.sub.textContent = root
    for (const b of this.repos.querySelectorAll<HTMLElement>('.repo-tab')) b.classList.toggle('active', b.dataset.root === root)
    this.body.replaceChildren(this.files, this.diffHost)
    if (!this.editor) {
      this.editor = monaco.editor.createDiffEditor(this.diffHost, {
        readOnly: true,
        renderSideBySide: true,
        automaticLayout: true,
        theme: 'vs-dark',
        originalEditable: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        fontSize: 13
      })
    }
    // A large repo takes a moment: do not leave the previous repo's files on screen.
    this.files.replaceChildren(el('div', 'folder', 'Loading…'))
    const old = this.editor.getModel()
    this.editor.setModel(null)
    old?.original.dispose()
    old?.modified.dispose()
    this.shown = undefined
    await this.refresh(true)
    if (this.root_ !== root) return
    window.clearInterval(this.poll)
    this.poll = window.setInterval(() => void this.refresh(false), 3000)
  }

  close(): void {
    window.clearInterval(this.poll)
    this.root.classList.remove('open')
  }

  private async refresh(force: boolean): Promise<void> {
    if (!this.root_ || !this.isOpen) return
    const root = this.root_
    let changes: FileChange[]
    try {
      changes = await api.git.changes(root)
    } catch (e) {
      if (this.root_ !== root) return
      this.files.replaceChildren(el('div', 'folder', `git failed: ${(e as Error).message}`))
      return
    }
    // Another repo was picked in the meantime.
    if (this.root_ !== root) return
    const sig = JSON.stringify(changes)
    if (!force && sig === this.lastSig) {
      if (this.selected) void this.show(changes.find((c) => c.path === this.selected), false)
      return
    }
    this.lastSig = sig
    this.renderTree(changes)
    if (changes.length === 0) {
      this.editor?.setModel(null)
      this.shown = undefined
      this.files.replaceChildren(el('div', 'folder', 'No changes'))
      return
    }
    const keep = changes.find((c) => c.path === this.selected) ?? changes[0]
    await this.show(keep, true)
  }

  private renderTree(changes: FileChange[]): void {
    const byFolder = new Map<string, FileChange[]>()
    for (const c of changes) {
      const i = c.path.lastIndexOf('/')
      const folder = i < 0 ? '' : c.path.slice(0, i)
      byFolder.set(folder, [...(byFolder.get(folder) ?? []), c])
    }
    const out: HTMLElement[] = []
    for (const [folder, list] of [...byFolder].sort(([a], [b]) => a.localeCompare(b))) {
      if (folder) out.push(el('div', 'folder', folder + '/'))
      for (const c of list) {
        const row = el('div', `file${c.path === this.selected ? ' sel' : ''}`)
        row.dataset.path = c.path
        row.title = c.oldPath ? `${c.oldPath} → ${c.path}` : c.path
        const stat = el('span', 'stat')
        stat.append(el('span', 'add', `+${c.added}`), document.createTextNode(' '), el('span', 'del', `−${c.removed}`))
        row.append(el('span', `badge ${c.kind}`, c.kind), el('span', 'fname', c.path.slice(c.path.lastIndexOf('/') + 1)), stat)
        row.onclick = () => void this.show(c, true)
        out.push(row)
      }
    }
    this.files.replaceChildren(...out)
  }

  private async show(c: FileChange | undefined, select: boolean): Promise<void> {
    if (!c || !this.root_ || !this.editor) return
    this.selected = c.path
    if (select) for (const r of this.files.querySelectorAll<HTMLElement>('.file')) r.classList.toggle('sel', r.dataset.path === c.path)
    const root = this.root_
    const v = await api.git.file(root, c.path, c.oldPath)
    // Another file or repo was picked in the meantime.
    if (this.root_ !== root || this.selected !== c.path) return
    const original = v.binary ? '(binary file)' : v.original
    const modified = v.binary ? '(binary file)' : v.modified
    const cur = this.editor.getModel()
    const shown = this.shown
    this.shown = { root, path: c.path, original, modified }
    if (cur && shown?.root === root && shown.path === c.path) {
      if (shown.original !== original) updateModel(cur.original, original)
      if (shown.modified !== modified) updateModel(cur.modified, modified)
      return
    }
    const lang = langOf(c.path)
    this.editor.setModel({ original: monaco.editor.createModel(original, lang), modified: monaco.editor.createModel(modified, lang) })
    cur?.original.dispose()
    cur?.modified.dispose()
  }
}
