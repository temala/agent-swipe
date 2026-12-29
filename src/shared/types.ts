export type AgentState = 'none' | 'idle' | 'working' | 'done' | 'needs-you'

export interface Terminal {
  id: string
  name: string
  customName: boolean
  cwd: string
  startCwd: string
  claudeSessionId?: string
  state: AgentState
  unseen: boolean
  launchClaude: boolean
  cwdMissing?: boolean
  /** Git repos Claude changed, most recent first. */
  changedRepos?: string[]
  /** Git repos Claude only read. */
  readRepos?: string[]
}

export type NewTerminal = Omit<Terminal, 'id' | 'state' | 'unseen'>

export interface Desktop {
  id: string
  terminalIds: string[]
  /** Width fraction of the first terminal, 0..1. */
  split: number
}

export interface StoreState {
  desktops: Desktop[]
  terminals: Record<string, Terminal>
  current: number
  focusedTerminalId?: string
  sidebarPinned: boolean
}

export interface LayoutFile {
  version: 1
  current: number
  sidebarPinned: boolean
  desktops: Array<{
    split: number
    terminals: Array<{ name: string; customName: boolean; cwd: string; claudeSessionId?: string; changedRepos?: string[]; readRepos?: string[] }>
  }>
}

export type HookEventName = 'UserPromptSubmit' | 'Stop' | 'Notification' | 'SessionStart' | 'PostToolUse'

export interface HookEvent {
  terminalId: string
  event: HookEventName
  payload: Record<string, unknown>
}

export type ChangeKind = 'A' | 'M' | 'D' | 'R'

export interface FileChange {
  path: string
  oldPath?: string
  kind: ChangeKind
  added: number
  removed: number
}

export interface FileVersions {
  original: string
  modified: string
  binary: boolean
}

export type MdTarget = { kind: 'file'; path: string } | { kind: 'url'; url: string }

export interface SpawnOptions {
  id: string
  cwd: string
  cols: number
  rows: number
  launchClaude?: boolean
  resumeSessionId?: string
}
