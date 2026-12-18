import { describe, expect, it } from 'vitest'
import { hooksSettings, parseOsc7, shellLaunch, terminalEnv } from '../../src/main/shell-integration'

const opts = { port: 4567, token: 'tok123', terminalId: 't1' }

describe('hooksSettings', () => {
  const events = ['UserPromptSubmit', 'Stop', 'Notification', 'SessionStart'] as const

  it('posts every event to the local hook server with the token', () => {
    const s = hooksSettings({ ...opts, platform: 'darwin' }) as any
    for (const e of events) {
      const cmd: string = s.hooks[e][0].hooks[0].command
      expect(cmd).toContain(`http://127.0.0.1:4567/hook/t1/${e}?token=tok123`)
      expect(cmd).toContain('--data-binary "@-"')
      expect(cmd.startsWith('curl ')).toBe(true)
      expect(s.hooks[e][0].hooks[0].type).toBe('command')
    }
  })

  it('reports file edits with a PostToolUse hook limited to editing tools', () => {
    const s = hooksSettings({ ...opts, platform: 'darwin' }) as any
    expect(s.hooks.PostToolUse[0].matcher).toBe('Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell')
    expect(s.hooks.PostToolUse[0].hooks[0].command).toContain('/hook/t1/PostToolUse?token=tok123')
  })

  it('uses curl.exe through PowerShell on Windows (Git Bash may be broken)', () => {
    const s = hooksSettings({ ...opts, platform: 'win32' }) as any
    expect(s.hooks.Stop[0].hooks[0].command.startsWith('curl.exe ')).toBe(true)
    expect(s.hooks.Stop[0].hooks[0].shell).toBe('powershell')
  })

  it('does not set a shell on macOS', () => {
    const s = hooksSettings({ ...opts, platform: 'darwin' }) as any
    expect(s.hooks.Stop[0].hooks[0].shell).toBeUndefined()
  })
})

describe('parseOsc7', () => {
  it('decodes a Windows path', () => {
    expect(parseOsc7('abc\x1b]7;file://host/C:/Users/x%20y\x07def')).toBe('C:/Users/x y')
  })
  it('decodes a posix path terminated by ST', () => {
    expect(parseOsc7('\x1b]7;file://mac/Users/a\x1b\\')).toBe('/Users/a')
  })
  it('returns the last cwd when several are present', () => {
    expect(parseOsc7('\x1b]7;file://h/a\x07 \x1b]7;file://h/b\x07')).toBe('/b')
  })
  it('does not throw on a bad percent escape (folder named 100%done)', () => {
    expect(parseOsc7('\x1b]7;file://h/home/me/100%done\x07')).toBe('/home/me/100%done')
  })
  it('returns undefined without OSC 7', () => {
    expect(parseOsc7('plain output')).toBeUndefined()
  })
})

describe('shellLaunch', () => {
  it('dot-sources the init script in pwsh', () => {
    const l = shellLaunch('pwsh.exe', 'win32', 'R:/res', { AGENT_SWIPE_SETTINGS: 's.json' })
    expect(l.file).toBe('pwsh.exe')
    expect(l.args).toContain('-NoExit')
    expect(l.args.join(' ')).toContain('-ExecutionPolicy Bypass')
    expect(l.args).toContain('-Command')
    expect(l.args.join(' ')).toContain('agent-swipe.ps1')
    expect(l.env.AGENT_SWIPE_SETTINGS).toBe('s.json')
  })

  it('redirects ZDOTDIR for zsh and keeps the original', () => {
    const l = shellLaunch('/bin/zsh', 'darwin', '/res', { ZDOTDIR: '/home/me/zdot' })
    expect(l.env.ZDOTDIR).toBe('/res/zsh')
    expect(l.env.AGENT_SWIPE_USER_ZDOTDIR).toBe('/home/me/zdot')
    expect(l.args).toContain('-l')
  })

  it('uses an rcfile for bash', () => {
    const l = shellLaunch('/bin/bash', 'linux', '/res', {})
    expect(l.args).toEqual(['--rcfile', '/res/bashrc', '-i'])
  })
})

describe('terminalEnv', () => {
  it('asks for true colors and adds the terminal variables', () => {
    const env = terminalEnv({ PATH: 'p', ELECTRON_RUN_AS_NODE: '1' }, { AGENT_SWIPE_TERMINAL_ID: 't1' })
    expect(env).toEqual({ PATH: 'p', COLORTERM: 'truecolor', AGENT_SWIPE_TERMINAL_ID: 't1' })
  })
  it('drops what a Claude Code tool shell leaked when it started the app', () => {
    const env = terminalEnv(
      { PATH: 'p', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_PID: '9', NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0', CLAUDE_CONFIG_DIR: 'c' },
      {}
    )
    expect(env).toEqual({ PATH: 'p', COLORTERM: 'truecolor', CLAUDE_CONFIG_DIR: 'c' })
  })
  it('keeps a NO_COLOR the user chose', () => {
    expect(terminalEnv({ NO_COLOR: '1' }, {}).NO_COLOR).toBe('1')
  })
})