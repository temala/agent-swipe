/** Same folder? Ignores slash style and trailing slash; ignores case on Windows. */
export function samePath(a: string, b: string, platform: string): boolean {
  const norm = (p: string) => {
    const n = p.replace(/\\/g, '/').replace(/\/+$/, '')
    return platform === 'win32' ? n.toLowerCase() : n
  }
  return norm(a) === norm(b)
}

const UNSAFE = new Set([
  'exe', 'bat', 'cmd', 'com', 'scr', 'msi', 'msp', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta',
  'lnk', 'url', 'reg', 'cpl', 'jar', 'sh', 'bash', 'zsh', 'command', 'app', 'pkg', 'dmg', 'scpt', 'py', 'pl', 'rb', 'appref-ms'
])

/** Whether a local file may be opened with the OS default app on a click (never run programs or scripts). */
export function isSafeToOpen(path: string): boolean {
  const name = path.split(/[\\/]/).pop() ?? ''
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return false
  return !UNSAFE.has(name.slice(dot + 1).toLowerCase())
}
