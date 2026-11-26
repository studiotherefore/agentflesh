export type Phase = 'working' | 'yours' | 'needs' | 'error'
export const PHASES: readonly Phase[]
export function sceneSvg(o: {
  phase: Phase
  page: { dark?: string; light?: string }
  accent: string
  danger: string
  strength?: number
}): string
export function pageColour(theme: { inputs: { light?: Record<string, string>; dark?: Record<string, string> } }, mode: 'dark' | 'light', source: string): string | undefined
