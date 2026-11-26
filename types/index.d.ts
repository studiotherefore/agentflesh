/** This session's own choice: follow the look in use, or off. (`skin` is from v0.2's sessions.json.) */
export type SessionChoice = { mode: 'inherit' } | { mode: 'off' } | { mode: 'skin'; id: string }

/** Where the session stands, as the backdrop shows it. */
export type Phase = 'working' | 'yours' | 'needs' | 'error'

/** What the session backdrop is drawn from: the look's page colours, accent and danger. */
export type SceneParams = { page: { dark?: string; light?: string }; accent: string; danger: string; strength: number }

/** The custom parts a look turns on, each off unless it says so. */
export type Parts = { editCards?: boolean; shellCards?: boolean; quietRows?: boolean; spinnerWords?: boolean }

/** What the custom parts draw with: the look's parts and words, and its colours in the mode showing. */
export type PartsState = {
  parts: Parts
  words: string[]
  card: {
    palette: { sheet: string; sheet2: string; rule: string; ink: string; ink2: string; ink3: string; accent: string; ok: string; err: string; wait: string }
    mono: string
    density?: 'compact' | 'regular' | 'roomy'
    motion?: 'off' | 'subtle' | 'lively'
  }
  /** Each tool kind's colour on a quiet row. */
  kinds: Record<'read' | 'write' | 'run' | 'search' | 'web' | 'mcp' | 'other', string>
}

declare module 'claude-code' {
  interface PluginState {
    agentflesh: {
      phase: Phase
      scene: SceneParams | null
      parts: PartsState | null
      durations: Record<string, number>
      commands: Record<string, string>
      expanded: string[]
    }
  }
}
