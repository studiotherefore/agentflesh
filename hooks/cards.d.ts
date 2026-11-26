export type CardPalette = { sheet: string; sheet2: string; rule: string; ink: string; ink2: string; ink3: string; accent: string; ok: string; err: string; wait: string }
export type CardStyle = { palette: CardPalette; mono: string; density?: 'compact' | 'regular' | 'roomy'; motion?: 'off' | 'subtle' | 'lively' }
export type Hunk = { oldStart: number; newStart: number; lines: string[] }
export type Diff = { path: string; hunks: Hunk[]; added: number; removed: number; isNew: boolean }
export type ShellOut = { stdout: string; stderr: string; interrupted: boolean }
export type Card = { svg: string; hidden: number; height: number; width: number }
export function cardWidth(columns: number | undefined): number
export function diffOf(output: unknown): Diff | null
export function shortPath(path: string, cwd: string): string
export const EDIT_LIMIT: number
export function diffCard(k: CardStyle, diff: Diff, path: string, columns: number | undefined, showAll: boolean): Card
export function shellOf(output: unknown, isErrored: boolean): ShellOut | null
export const SHELL_HEAD: number
export const SHELL_TAIL: number
export function shellCard(k: CardStyle, out: ShellOut, command: string, isErrored: boolean, time: string, columns: number | undefined, showAll: boolean): Card
