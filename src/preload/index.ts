import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AgentUpdate } from '../main/hook-server'
import type { FileChange, FileVersions, LayoutFile, MdTarget, SpawnOptions } from '../shared/types'
import type { MdContent } from '../main/markdown-source'

type Unsub = () => void
function on<T extends unknown[]>(channel: string, fn: (...args: T) => void): Unsub {
  const h = (_e: IpcRendererEvent, ...args: unknown[]) => fn(...(args as T))
  ipcRenderer.on(channel, h)
  return () => ipcRenderer.removeListener(channel, h)
}

const api = {
  pty: {
    spawn: (o: SpawnOptions): Promise<{ cwdMissing: boolean }> => ipcRenderer.invoke('pty:spawn', o),
    write: (id: string, data: string) => ipcRenderer.send('pty:write', id, data),
    resize: (id: string, cols: number, rows: number) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id: string) => ipcRenderer.send('pty:kill', id),
    onData: (fn: (id: string, data: string) => void) => on('pty:data', fn),
    onExit: (fn: (id: string, code: number) => void) => on('pty:exit', fn),
    onCwd: (fn: (id: string, cwd: string) => void) => on('pty:cwd', fn)
  },
  agent: {
    onEvent: (fn: (id: string, e: AgentUpdate) => void) => on('agent:event', fn)
  },
  git: {
    root: (cwd: string): Promise<string | null> => ipcRenderer.invoke('git:root', cwd),
    changes: (root: string): Promise<FileChange[]> => ipcRenderer.invoke('git:changes', root),
    file: (root: string, path: string, oldPath?: string): Promise<FileVersions> => ipcRenderer.invoke('git:file', root, path, oldPath),
    branch: (cwd: string): Promise<string | null> => ipcRenderer.invoke('git:branch', cwd)
  },
  md: {
    load: (t: MdTarget): Promise<MdContent> => ipcRenderer.invoke('md:load', t),
    watch: (path: string) => ipcRenderer.send('md:watch', path),
    unwatch: (path: string) => ipcRenderer.send('md:unwatch', path),
    onChanged: (fn: (path: string) => void) => on('md:changed', fn)
  },
  keepActive: {
    toggle: (): Promise<boolean> => ipcRenderer.invoke('ka:toggle'),
    info: (): Promise<{ active: boolean; shortcutOk: boolean }> => ipcRenderer.invoke('ka:info'),
    onChange: (fn: (active: boolean) => void) => on('ka:state', fn)
  },
  layout: {
    load: (): Promise<LayoutFile | null> => ipcRenderer.invoke('layout:load'),
    save: (f: LayoutFile): Promise<void> => ipcRenderer.invoke('layout:save', f)
  },
  fs: { exists: (paths: string[]): Promise<boolean[]> => ipcRenderer.invoke('fs:exists', paths) },
  os: { home: (): Promise<string> => ipcRenderer.invoke('os:home') },
  clipboard: {
    read: (): Promise<string> => ipcRenderer.invoke('clipboard:read'),
    write: (text: string) => ipcRenderer.send('clipboard:write', text)
  },
  openExternal: (url: string) => ipcRenderer.send('shell:openExternal', url),
  openPath: (path: string) => ipcRenderer.send('shell:openPath', path),
  focusWindow: () => ipcRenderer.send('win:focus'),
  find: (text: string, forward = true) => ipcRenderer.send('find:start', text, forward),
  stopFind: () => ipcRenderer.send('find:stop'),
  log: (level: 'info' | 'warn' | 'error', msg: string) => ipcRenderer.send('log', level, msg),
  platform: process.platform
}

export type AgentSwipeApi = typeof api
contextBridge.exposeInMainWorld('agentSwipe', api)
