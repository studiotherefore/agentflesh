// The app's colours for a look, worked out the way the app does: a design-system
// name ("surface-1", "text-accent") → its grey or role step in each mode, read from
// make-colors.js's own name table, → the hex in the theme makeColors made.
// Plain JS, shared by the mod and the editor.

/** Each name: [light, dark], or one value for both ("border-strong": "alpha-3"). */
export function nameTable(source) {
  const table = {}
  for (const m of (source ?? '').matchAll(/"([a-z][a-z0-9-]*)": (?:\["([^"]+)", "([^"]+)"\]|"(@?[a-z][a-z0-9-]*(?:\/\d+)?)")/g)) {
    table[m[1]] ??= m[4] ? [m[4], m[4]] : [m[2], m[3]]
  }
  return table
}

const rgba = c => { let h = c.slice(1); if (h.length <= 4) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1) }
const toHex = v => '#' + v.slice(0, 3).map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')
/** A colour with alpha laid over another. */
export const over = (top, under) => { const a = rgba(top), b = rgba(under); return toHex(a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]))) }

/** A raw colour as is; a name worked out in `mode` from the theme; null when unknown. */
export function resolve(theme, table, name, mode, depth = 0) {
  if (!name || name === 'transparent') return null
  if (name[0] === '#') return name
  const inputs = theme?.inputs?.[mode] ?? {}
  if (inputs[name]) return inputs[name]
  const pair = table[name]
  if (!pair || depth > 8) return null
  const m = /^@?([a-z0-9-]+)(?:\/(\d+))?$/.exec(pair[mode === 'light' ? 0 : 1])
  if (!m) return null
  const base = resolve(theme, table, m[1], mode, depth + 1)
  if (!base || !m[2]) return base
  const page = resolve(theme, table, 'surface-0', mode, depth + 1) ?? '#000000'
  return over(base + Math.round(+m[2] * 2.55).toString(16).padStart(2, '0'), page)
}

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace'

/** The edit and shell cards' style for a look in one mode. */
export function cardStyle(theme, table, mode, fallback = {}) {
  const c = (name, alt) => resolve(theme, table, name, mode) ?? alt
  const ink = c('text-primary', '#e9ebef')
  return {
    palette: {
      sheet: c('surface-1', '#181b20'),
      sheet2: c('surface-2', '#1f232a'),
      rule: c('border-strong', '#2a2f37'),
      ink,
      ink2: c('text-secondary', ink),
      ink3: c('text-muted', ink),
      accent: c('text-accent', fallback.accent ?? ink),
      ok: c('text-success', fallback.success ?? ink),
      err: c('text-danger', fallback.danger ?? ink),
      wait: c('text-warning', fallback.warning ?? ink),
    },
    mono: MONO,
    density: 'regular',
    motion: 'subtle',
  }
}
