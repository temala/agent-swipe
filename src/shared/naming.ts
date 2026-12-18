/** Default terminal name: "<folder> · <branch>" or "<folder>". */
export function defaultName(cwd: string, branch?: string): string {
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  const base = parts[parts.length - 1] ?? cwd
  return branch ? `${base} · ${branch}` : base
}
