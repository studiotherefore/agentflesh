// A look's shape: one file in looks/, set as the session's theme.
import type { ThemeBackdrop, ThemeSound, ThemeStyle } from 'claude-code'
import type { makeColors } from './make-colors.js'

export type Look = {
  id: string
  name: string
  about?: string
  /** What makeColors takes: anchors and roles, never the app's own colour names. */
  colors: Parameters<typeof makeColors>[0]
  style?: ThemeStyle
  backdrop?: ThemeBackdrop
  sound?: ThemeSound
  /** AgentFlesh's own: the backdrop that follows the session, in place of `backdrop`. */
  session?: { backdrop: boolean; strength?: number }
  /** AgentFlesh's own: custom parts the theme can't draw, each off unless set. */
  parts?: { editCards?: boolean; shellCards?: boolean; quietRows?: boolean; spinnerWords?: boolean }
  /** The spinner's words, when `parts.spinnerWords` is on. */
  words?: string[]
}
