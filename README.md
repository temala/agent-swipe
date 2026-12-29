# agent-swipe

Run many Claude Code sessions at once. agent-swipe puts terminals on full-screen **desktops**, with one or two terminals per desktop, and you swipe between them like macOS desktops. When an agent finishes or needs you, an arrow at the edge of the screen shows which way to swipe.

Works on Windows and macOS.

## What it does

- **Desktops**: as many as you want, each full screen with 1 or 2 terminals. Swipe with two fingers on the trackpad, or use the keys below.
- **Agent state**: each terminal shows whether Claude is working, done, or waiting for you. The left sidebar lists every Claude session, the most urgent first. Click one to jump to it.
- **Edge arrows**: `← 2` means a session two desktops to the left needs attention. Green = done, orange = needs you.
- **Changes**: a side-by-side git diff, like the Files tab of an Azure DevOps pull request. It opens on the last repo this session changed, even when Claude started in another folder. Commands that only read files do not count. If the session changed several repos, each one gets a tab, most recent first.
- **Markdown reader**: click any `.md` path or link in a terminal to read it rendered. It supports tables, code, Mermaid, a table of contents and live reload. `Shift+click` opens the file in your default app.
- **Keep active**: moves the mouse by 1 px every 30 s, so Teams and the screen stay awake. It stops by itself at 18:00.
- **Restore**: when you start agent-swipe again, your desktops, names and folders come back, and each Claude session resumes with `claude --resume`.
- **Never opens anything by itself**: no built-in browser, no pop-up windows. Links open in your own browser, only when you click them.

## Shortcuts

| Keys | Action |
| --- | --- |
| Two-finger swipe, horizontal mouse wheel, mouse Back/Forward buttons, `Ctrl+Alt+←` / `→` | Previous / next desktop |
| `Ctrl+Alt+1` … `9` | Go to desktop 1–9 (QWERTY layouts) |
| `Ctrl+Alt+↑` | Overview of all desktops (drag to reorder) |
| `Ctrl+Alt+N` | New desktop with a shell |
| `Ctrl+Alt+C` | New desktop running `claude` |
| `Ctrl+Alt+D` | Split the desktop (2 terminals) |
| `Ctrl+Alt+W` | Close the focused terminal |
| `Ctrl+Alt+G` | Changes view |
| `Ctrl+Alt+B` | Pin or unpin the sessions sidebar |
| `F2` or double-click the name | Rename the terminal |
| `Ctrl+Alt+K` (works everywhere) | Turn Keep active on or off |
| `Esc` | Close a panel |

All app shortcuts use `Ctrl+Alt`, so every other key stays with your shell and with Claude. On AZERTY keyboards, `Ctrl+Alt+digit` types `@ # { [ …`, so those keys stay in the terminal. Use the sidebar or the overview to jump instead.

## How Claude state works

Each terminal starts its shell with a small integration script, the way VS Code does. The script defines a `claude` function that runs the real `claude` with `--settings <file>`. That file holds hooks that POST to agent-swipe on `127.0.0.1` with a per-launch token. Your own `~/.claude/settings.json` is never changed.

On Windows, these hooks run with PowerShell (`"shell": "powershell"`), not with Git Bash, so a broken Git Bash does not stop them.

## Install

Download the installer from the Releases page, or build it yourself:

```bash
npm install
npm run dist      # release/agent-swipe Setup x.y.z.exe or .dmg
```

Development:

```bash
npm run dev       # hot reload
npm test          # unit tests
```

## Notes

- **Ctrl+Alt+K already taken**: if another app or a desktop shortcut uses Ctrl+Alt+K, the top bar shows "Ctrl+Alt+K taken". Remove the other hotkey and restart agent-swipe. The ⚡ button always works.
- **macOS**: Keep active needs the Accessibility permission. macOS asks for it the first time you turn Keep active on.
- **Logs**: errors go to `<app data>/agent-swipe/logs/agent-swipe.log`. They never appear as pop-ups.

## Troubleshooting

- **No state dots for Claude**: run `claude --debug-file debug.log` inside agent-swipe and look for `Hooks:` lines that contain `127.0.0.1`.

## License

MIT
