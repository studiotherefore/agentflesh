import type { CardStyle } from './cards.js'
export type NameTable = Record<string, [string, string]>
type Theme = { inputs: { light?: Record<string, string>; dark?: Record<string, string> } }
export function nameTable(source: string): NameTable
export function over(top: string, under: string): string
export function resolve(theme: Theme, table: NameTable, name: string | undefined, mode: 'dark' | 'light'): string | null
export function cardStyle(theme: Theme, table: NameTable, mode: 'dark' | 'light', fallback?: { accent?: string; success?: string; danger?: string; warning?: string }): CardStyle
