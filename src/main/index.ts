import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, net, powerSaveBlocker, protocol, shell, systemPreferences } from 'electron'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isSafeToOpen } from '../shared/paths'
import type { HookEvent, LayoutFile, MdTarget, SpawnOptions } from '../shared/types'
import { trackChangedRepos } from './changed-repos'
import { fileVersions, findRepoRoot, listChanges } from './git-changes'
import { mapHookToState, startHookServer, type HookServer } from './hook-server'
import { KeepActive, type MouseDriver } from './keep-active/index'
import { createMacDriver } from './keep-active/mac'
import { createWindowsDriver } from './keep-active/win'
import { loadLayout, saveLayout } from './layout-store'
import { initLog, log } from './log'
import { loadMarkdown, watchMarkdown } from './markdown-source'
import { PtyManager } from './pty-manager'
import { writeTerminalSettings } from './shell-integration'
import { registerKeepActiveShortcut } from './shortcuts'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp', '.ico'])

protocol.registerSchemesAsPrivileged([{ scheme: 'md-asset', privileges: { standard: false, supportFetchAPI: true, stream: true } }])

// Background errors go to the log file, never to an error dialog.
process.on('uncaughtException', (e) => log('error', 'uncaught exception', e))
process.on('unhandledRejection', (e) => log('error', 'unhandled rejection', e))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let win: BrowserWindow | null = null
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.whenReady().then(() => start((w) => (win = w)))
  app.on('window-all-closed', () => app.quit())
}

function resourcesDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'shell') : join(app.getAppPath(), 'resources', 'shell')
}

function createDriver(): MouseDriver {
  if (process.platform === 'win32') return createWindowsDriver()
  if (process.platform === 'darwin') return createMacDriver()
  return { nudge: () => log('warn', 'keep-active: no mouse driver for this platform') }
}

async function start(setWin: (w: BrowserWindow) => void): Promise<void> {
  initLog(app.getPath('userData'))
  log('info', `agent-swipe ${app.getVersion()} starting`)
  const layoutPath = join(app.getPath('userData'), 'layout.json')
  const hooksDir = join(app.getPath('userData'), 'hooks')

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false,
    backgroundColor: '#111317',
    autoHideMenuBar: true,
    title: 'agent-swipe',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: false }
  })
  setWin(win)
  win.setMenuBarVisibility(false)
  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })
  // Never open windows: http(s) goes to the user's browser, everything else is refused.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  const send = (channel: string, ...args: unknown[]) => {
    if (!win.isDestroyed()) win.webContents.send(channel, ...args)
  }

  // Hook server must run before any PTY: the per-terminal settings embed its port and token.
  let hooks: HookServer
  const ptys = new PtyManager(resourcesDir(), (id) =>
    writeTerminalSettings(hooksDir, { port: hooks.port, token: hooks.token, terminalId: id, platform: process.platform })
  )
  const track = trackChangedRepos((id, changedRepo) => send('agent:event', id, { changedRepo }))
  hooks = await startHookServer(
    (e: HookEvent) => {
      send('agent:event', e.terminalId, mapHookToState(e))
      track(e).catch((err) => log('warn', 'changed repo not found', err))
    },
    (id) => ptys.has(id)
  )
  ptys.on('data', (id, data) => send('pty:data', id, data))
  ptys.on('exit', (id, code) => send('pty:exit', id, code))
  ptys.on('cwd', (id, cwd) => send('pty:cwd', id, cwd))

  ipcMain.handle('pty:spawn', (_e, o: SpawnOptions) => ptys.spawn(o))
  ipcMain.on('pty:write', (_e, id: string, data: string) => ptys.write(id, data))
  ipcMain.on('pty:resize', (_e, id: string, cols: number, rows: number) => ptys.resize(id, cols, rows))
  ipcMain.on('pty:kill', (_e, id: string) => ptys.kill(id))

  ipcMain.handle('git:root', (_e, cwd: string) => findRepoRoot(cwd))
  ipcMain.handle('git:changes', (_e, root: string) => listChanges(root))
  ipcMain.handle('git:file', (_e, root: string, path: string, oldPath?: string) => fileVersions(root, path, oldPath))
  ipcMain.handle('git:branch', async (_e, cwd: string) => {
    const root = await findRepoRoot(cwd)
    if (!root) return null
    try {
      const { execFileSync } = await import('node:child_process')
      return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, windowsHide: true }).toString().trim() || null
    } catch {
      return null
    }
  })

  const mdWatchers = new Map<string, () => void>()
  ipcMain.handle('md:load', (_e, t: MdTarget) => loadMarkdown(t))
  ipcMain.on('md:watch', (_e, path: string) => {
    mdWatchers.get(path)?.()
    mdWatchers.set(path, watchMarkdown(path, () => send('md:changed', path)))
  })
  ipcMain.on('md:unwatch', (_e, path: string) => {
    mdWatchers.get(path)?.()
    mdWatchers.delete(path)
  })
  protocol.handle('md-asset', (req) => {
    const path = decodeURIComponent(new URL(req.url).searchParams.get('p') ?? '')
    if (!IMAGE_EXT.has(extname(path).toLowerCase())) return new Response('forbidden', { status: 403 })
    return net.fetch(pathToFileURL(path).toString())
  })

  ipcMain.handle('layout:load', () => loadLayout(layoutPath))
  ipcMain.handle('layout:save', (_e, f: LayoutFile) => saveLayout(layoutPath, f).catch((e) => log('error', 'layout save failed', e)))
  ipcMain.handle('fs:exists', (_e, paths: string[]) => paths.map((p) => existsSync(p)))
  ipcMain.handle('os:home', () => homedir())

  ipcMain.handle('clipboard:read', () => clipboard.readText())
  ipcMain.on('clipboard:write', (_e, text: string) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })
  ipcMain.on('shell:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  // Never run programs or scripts from a click: those are only shown in the file manager.
  ipcMain.on('shell:openPath', (_e, path: string) => {
    if (isSafeToOpen(path)) void shell.openPath(path)
    else shell.showItemInFolder(path)
  })
  ipcMain.on('win:focus', () => {
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  ipcMain.on('find:start', (_e, text: string, forward: boolean) => {
    if (text) win.webContents.findInPage(text, { forward, findNext: true })
  })
  ipcMain.on('find:stop', () => win.webContents.stopFindInPage('clearSelection'))
  ipcMain.on('log', (_e, level: 'info' | 'warn' | 'error', msg: string) => log(level, `[renderer] ${msg}`))

  // Keep active
  let blocker: number | undefined
  let accessibilityAsked = false
  let driver: MouseDriver
  try {
    driver = createDriver()
  } catch (e) {
    log('error', 'keep-active driver failed to load', e)
    driver = { nudge: () => {} }
  }
  const keepActive = new KeepActive(
    driver,
    { intervalMs: 30_000, stopHour: 18 },
    {
      onStart: () => {
        blocker = powerSaveBlocker.start('prevent-display-sleep')
        if (process.platform === 'darwin' && !accessibilityAsked) {
          accessibilityAsked = true
          systemPreferences.isTrustedAccessibilityClient(true)
        }
      },
      onStop: () => {
        if (blocker !== undefined) powerSaveBlocker.stop(blocker)
        blocker = undefined
      }
    }
  )
  keepActive.on('change', (active: boolean) => send('ka:state', active))
  const shortcutOk = registerKeepActiveShortcut(keepActive, globalShortcut)
  ipcMain.handle('ka:toggle', () => keepActive.toggle())
  ipcMain.handle('ka:info', () => ({ active: keepActive.active, shortcutOk }))

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    keepActive.stop()
    ptys.killAll()
    void hooks.close()
  })

  if (process.env.ELECTRON_RENDERER_URL) await win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else await win.loadFile(join(__dirname, '../renderer/index.html'))
}
