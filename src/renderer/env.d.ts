/// <reference types="vite/client" />

declare module 'markdown-it-footnote' {
  import type { PluginSimple } from 'markdown-it'
  const plugin: PluginSimple
  export default plugin
}

declare module 'markdown-it-task-lists' {
  import type { PluginWithOptions } from 'markdown-it'
  const plugin: PluginWithOptions<{ enabled?: boolean; label?: boolean }>
  export default plugin
}

declare module 'monaco-editor/editor/editor.worker?worker' {
  const WorkerCtor: { new (): Worker }
  export default WorkerCtor
}
