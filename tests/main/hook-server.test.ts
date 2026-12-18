import { afterEach, describe, expect, it } from 'vitest'
import { mapHookToState, startHookServer } from '../../src/main/hook-server'
import type { HookEvent } from '../../src/shared/types'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function server() {
  const events: HookEvent[] = []
  const s = await startHookServer((e) => events.push(e), (id) => id === 't1')
  close = s.close
  return { ...s, events }
}

const post = (port: number, path: string, body: object) =>
  fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body) })

describe('hook server', () => {
  it('accepts a valid event', async () => {
    const s = await server()
    const r = await post(s.port, `/hook/t1/Stop?token=${s.token}`, { session_id: 'abc' })
    expect(r.status).toBe(204)
    expect(s.events).toEqual([{ terminalId: 't1', event: 'Stop', payload: { session_id: 'abc' } }])
  })

  it('rejects a wrong token with 403', async () => {
    const s = await server()
    const r = await post(s.port, `/hook/t1/Stop?token=nope`, {})
    expect(r.status).toBe(403)
    expect(s.events).toHaveLength(0)
  })

  it('rejects an unknown terminal with 404', async () => {
    const s = await server()
    const r = await post(s.port, `/hook/t9/Stop?token=${s.token}`, {})
    expect(r.status).toBe(404)
    expect(s.events).toHaveLength(0)
  })

  it('rejects an unknown event with 400', async () => {
    const s = await server()
    const r = await post(s.port, `/hook/t1/Bogus?token=${s.token}`, {})
    expect(r.status).toBe(400)
  })

  it('tolerates an invalid JSON body', async () => {
    const s = await server()
    const r = await fetch(`http://127.0.0.1:${s.port}/hook/t1/Stop?token=${s.token}`, { method: 'POST', body: 'not json' })
    expect(r.status).toBe(204)
    expect(s.events[0].payload).toEqual({})
  })
})

const ev = (event: HookEvent['event'], payload: Record<string, unknown> = {}): HookEvent => ({ terminalId: 't1', event, payload })

describe('mapHookToState', () => {
  it('maps prompt submit to working and stop to done', () => {
    expect(mapHookToState(ev('UserPromptSubmit')).state).toBe('working')
    expect(mapHookToState(ev('Stop')).state).toBe('done')
  })
  it('maps permission notifications to needs-you', () => {
    expect(mapHookToState(ev('Notification', { notification_type: 'permission_prompt' })).state).toBe('needs-you')
    expect(mapHookToState(ev('Notification', { message: 'Claude needs your permission to use Bash' })).state).toBe('needs-you')
  })
  it('ignores the idle reminder', () => {
    expect(mapHookToState(ev('Notification', { notification_type: 'idle_prompt' })).state).toBeUndefined()
    expect(mapHookToState(ev('Notification', { message: 'Claude is waiting for your input' })).state).toBeUndefined()
  })
  it('records the session id on session start', () => {
    expect(mapHookToState(ev('SessionStart', { session_id: 's-1' }))).toMatchObject({ sessionId: 's-1', state: 'idle' })
  })
  it('reports the file Claude edited, without changing the state', () => {
    const e = ev('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: 'D:\\Other\\repo\\a.ts' } })
    expect(mapHookToState(e)).toEqual({ workPath: 'D:\\Other\\repo\\a.ts' })
    expect(mapHookToState(ev('PostToolUse', { tool_name: 'NotebookEdit', tool_input: { notebook_path: '/r/n.ipynb' } })).workPath).toBe('/r/n.ipynb')
    expect(mapHookToState(ev('PostToolUse', { tool_name: 'Read', tool_input: { file_path: '/r/x' } })).workPath).toBeUndefined()
  })
  it('reports the folder a shell command ran in', () => {
    expect(mapHookToState(ev('PostToolUse', { tool_name: 'Bash', cwd: 'D:\\Other\\repo', tool_input: { command: 'git status' } }))).toEqual({ workDir: 'D:\\Other\\repo' })
    expect(mapHookToState(ev('PostToolUse', { tool_name: 'PowerShell', cwd: '/r' })).workDir).toBe('/r')
  })
  it('passes the cwd through', () => {
    expect(mapHookToState(ev('Stop', { cwd: '/repo' })).cwd).toBe('/repo')
  })
})
