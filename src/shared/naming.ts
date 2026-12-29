/** Default terminal name: "<folder> · <branch>" or "<folder>". */
export function defaultName(cwd: string, branch?: string): string {
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  const base = parts[parts.length - 1] ?? cwd
  return branch ? `${base} · ${branch}` : base
}

/** "<parent>/<repo>": many worktrees share the same folder name. */
export function repoLabel(root: string): string {
  const parts = root.split(/[\\/]+/).filter((p) => p && !/^[A-Za-z]:$/.test(p))
  return parts.slice(-2).join('/') || root
}
