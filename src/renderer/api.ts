import type { AgentSwipeApi } from '../preload/index'

declare global {
  interface Window {
    agentSwipe: AgentSwipeApi
  }
}

export const api = window.agentSwipe

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

export function shortPath(p: string): string {
  const home = /^(?:[A-Za-z]:)?[\\/]+Users[\\/]+[^\\/]+/i
  return p.replace(home, '~')
}
