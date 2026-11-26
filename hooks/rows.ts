// What a quiet tool row says, and the spinner's words: plain functions, no engine.

export type Kind = 'read' | 'write' | 'run' | 'search' | 'web' | 'mcp' | 'other'

const KINDS: Record<string, Kind> = {
  Read: 'read', NotebookRead: 'read', LS: 'read',
  Edit: 'write', Write: 'write', MultiEdit: 'write', NotebookEdit: 'write',
  Bash: 'run', PowerShell: 'run', BashOutput: 'run', KillShell: 'run',
  Grep: 'search', Glob: 'search', ToolSearch: 'search',
  WebFetch: 'web', WebSearch: 'web',
}

export function kindOf(tool: string): Kind {
  if (tool.startsWith('mcp__')) return 'mcp'
  return KINDS[tool] ?? 'other'
}

const VERBS: Record<string, string> = {
  Read: 'Read', Edit: 'Edit', MultiEdit: 'Edit', Write: 'Write', NotebookEdit: 'Edit',
  Bash: 'Shell', PowerShell: 'Shell', BashOutput: 'Output', KillShell: 'Stop',
  Grep: 'Search', Glob: 'Find', WebFetch: 'Fetch', WebSearch: 'Search web',
  Agent: 'Agent', Task: 'Agent', TodoWrite: 'Tasks', ToolSearch: 'Tools',
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const base = (path: string) => path.replace(/\/+$/, '').split('/').pop() || path
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** What a tool row says: a short verb and its target. */
export function describe(tool: string, input: unknown): { verb: string; target: string } {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (tool.startsWith('mcp__')) {
    const [, server = '', name = tool] = tool.split('__')
    return { verb: name.replace(/_/g, ' '), target: server.replace(/^[0-9a-f-]{20,}$/, 'connector') }
  }
  const verb = VERBS[tool] ?? tool
  switch (tool) {
    case 'Read': case 'Edit': case 'MultiEdit': case 'Write': case 'NotebookEdit':
      return { verb, target: base(str(i.file_path) || str(i.notebook_path)) }
    case 'Bash': case 'PowerShell':
      return { verb, target: oneLine(str(i.description) || str(i.command)) }
    case 'Grep':
      return { verb, target: `"${str(i.pattern)}"${i.path ? ` in ${base(str(i.path))}` : ''}` }
    case 'Glob':
      return { verb, target: str(i.pattern) }
    case 'WebFetch': {
      const host = str(i.url).replace(/^https?:\/\//, '').split('/')[0] ?? ''
      return { verb, target: host }
    }
    case 'WebSearch':
      return { verb, target: str(i.query) }
    case 'Agent': case 'Task':
      return { verb, target: str(i.description) }
    default:
      return { verb, target: oneLine(str(i.description) || str(i.name) || str(i.query) || '') }
  }
}

export function seconds(ms: number | undefined): string {
  if (ms === undefined) return ''
  if (ms < 1000) return `${(ms / 1000).toFixed(1)}s`
  if (ms < 60_000) return `${Math.round(ms / 100) / 10}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

/** The look's word for a spinner state; step descriptions the app gives are kept. */
export function spinnerWord(words: readonly string[], word: string, message: string | null, mode: string, tick: number): string {
  if (message) return message
  const generic = word === 'Working' || mode === 'thinking' || mode === 'requesting' || mode === 'responding'
  if (!generic || words.length === 0) return word
  return words[tick % words.length]!
}
