import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { AgentState, HookEvent, HookEventName } from '../shared/types'

const EVENTS: HookEventName[] = ['UserPromptSubmit', 'Stop', 'Notification', 'SessionStart', 'PostToolUse']
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const MAX_BODY = 64 * 1024

export interface AgentUpdate {
  state?: AgentState
  sessionId?: string
  cwd?: string
  /** A file Claude just edited. */
  workPath?: string
  /** A folder Claude ran a shell command in. */
  workDir?: string
}

export interface HookServer {
  port: number
  token: string
  close(): Promise<void>
}

/** Local HTTP endpoint the Claude Code hooks POST to: /hook/<terminalId>/<event>?token=<token>. */
export function startHookServer(onEvent: (e: HookEvent) => void, isKnown: (id: string) => boolean): Promise<HookServer> {
  const token = randomBytes(16).toString('hex')
  const tokenBuf = Buffer.from(token)
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const m = /^\/hook\/([^/]+)\/([^/]+)$/.exec(url.pathname)
    if (req.method !== 'POST' || !m) return void res.writeHead(404).end()
    const given = Buffer.from(url.searchParams.get('token') ?? '')
    if (given.length !== tokenBuf.length || !timingSafeEqual(given, tokenBuf)) return void res.writeHead(403).end()
    const [, terminalId, event] = m
    if (!EVENTS.includes(event as HookEventName)) return void res.writeHead(400).end()
    if (!isKnown(terminalId)) return void res.writeHead(404).end()
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        res.writeHead(413).end()
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      if (size > MAX_BODY) return
      let payload: Record<string, unknown> = {}
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (parsed && typeof parsed === 'object') payload = parsed
      } catch {
        /* hooks may send nothing; keep {} */
      }
      res.writeHead(204).end()
      onEvent({ terminalId, event: event as HookEventName, payload })
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      resolve({ port, token, close: () => new Promise((r) => server.close(() => r())) })
    })
  })
}

/** Translate a hook event into the terminal's new state / session / cwd. */
export function mapHookToState(e: HookEvent): AgentUpdate {
  const out: AgentUpdate = {}
  if (e.event === 'PostToolUse') {
    // Only the edited file matters here: Claude may work in another repo than the one it started in.
    const input = (e.payload.tool_input ?? {}) as Record<string, unknown>
    const path = input.file_path ?? input.notebook_path
    if (EDIT_TOOLS.has(String(e.payload.tool_name))) {
      if (typeof path === 'string') out.workPath = path
    } else if (typeof e.payload.cwd === 'string') {
      // A shell command: Claude's cwd follows its cd, so it is where Claude works now.
      out.workDir = e.payload.cwd
    }
    return out
  }
  if (typeof e.payload.cwd === 'string') out.cwd = e.payload.cwd
  switch (e.event) {
    case 'UserPromptSubmit':
      out.state = 'working'
      break
    case 'Stop':
      out.state = 'done'
      break
    case 'SessionStart':
      out.state = 'idle'
      if (typeof e.payload.session_id === 'string') out.sessionId = e.payload.session_id
      break
    case 'Notification': {
      const type = String(e.payload.notification_type ?? '')
      const msg = String(e.payload.message ?? '').toLowerCase()
      const idle = type === 'idle_prompt' || msg.includes('waiting for your input')
      if (!idle && (type === 'permission_prompt' || type === 'elicitation_dialog' || msg.includes('permission') || type === '')) {
        out.state = 'needs-you'
      }
      break
    }
  }
  return out
}
