// Checks looks before Desktop sees them: makeColors (a line starting "Desktop won't
// paint" means the whole theme is ignored), the style's ranges (out of range, the
// app refuses the style and the mod falls back to colours only), and words under
// 3:1 on what lies behind them (the app draws that part in its own colours).
// node scripts/check-look.mjs looks/*.json
import { readFileSync } from 'node:fs'
import { makeColors } from '../hooks/make-colors.js'

const SOURCE = readFileSync(new URL('../hooks/make-colors.js', import.meta.url), 'utf8')
const SEM = {}
// Each design-system name: [light, dark], or one value for both ("border-strong": "alpha-3").
for (const m of SOURCE.matchAll(/"([a-z][a-z0-9-]*)": (?:\["([^"]+)", "([^"]+)"\]|"(@?[a-z][a-z0-9-]*(?:\/\d+)?)")/g)) SEM[m[1]] ??= m[4] ? [m[4], m[4]] : [m[2], m[3]]

const rgba = c => { let h = c.slice(1); if (h.length <= 4) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1) }
const toHex = v => '#' + v.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join('')
const over = (top, under) => { const a = rgba(top), b = rgba(under); return toHex(a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]))) }
const lum = c => { const v = rgba(c).slice(0, 3).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

function colour(theme, c, mode, depth = 0) {
  if (!c || c === 'transparent') return null
  if (c[0] === '#') return c
  const inputs = theme.inputs[mode] ?? {}
  if (inputs[c]) return inputs[c]
  const pair = SEM[c]
  if (!pair || depth > 8) return null
  const m = /^@?([a-z0-9-]+)(?:\/(\d+))?$/.exec(pair[mode === 'light' ? 0 : 1])
  if (!m) return null
  const base = colour(theme, m[1], mode, depth + 1)
  if (!base || !m[2]) return base
  return over(base + Math.round(+m[2] * 2.55).toString(16).padStart(2, '0'), colour(theme, 'surface-0', mode, depth + 1) ?? '#000000')
}

function ranges(look) {
  const out = []
  const s = look.style ?? {}
  const each = (part, r) => {
    const say = t => out.push(`${part}: ${t}`)
    if (r.fontSize !== undefined && (r.fontSize < 11 || r.fontSize > 28)) say('fontSize is 11 to 28')
    if (r.lineHeight !== undefined && (r.lineHeight < 12 || r.lineHeight > 48 || (r.fontSize && r.lineHeight < r.fontSize))) say('lineHeight is 12 to 48 and no less than fontSize')
    if (r.letterSpacing !== undefined && (r.letterSpacing < -1 || r.letterSpacing > 4)) say('letterSpacing is -1 to 4')
    if (r.rotate !== undefined && (r.rotate < -3 || r.rotate > 3)) say('rotate is -3 to 3')
    if (r.borderWidth !== undefined && (r.borderWidth < 0 || r.borderWidth > 8)) say('borderWidth is 0 to 8')
    for (const k of ['padding', 'paddingX', 'paddingY', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) if (r[k] !== undefined && (r[k] < 0 || r[k] > 48)) say(`${k} is 0 to 48`)
    for (const v of [].concat(r.radius ?? [])) if (v < 0 || v > 64) say('radius is 0 to 64')
    if (r.fontFamily && !(Array.isArray(r.fontFamily) && r.fontFamily.length === 1 && ['sans', 'serif', 'mono', 'code', 'cursive'].includes(r.fontFamily[0]))) say('fontFamily is one of sans, serif, mono, code, cursive')
  }
  for (const [part, r] of Object.entries(s)) for (const x of [].concat(r)) each(part, x)
  if ([].concat(s.UserMessage ?? []).length > 4 || [].concat(s.AssistantMessage ?? []).length > 4) out.push('at most 4 variants of a message')
  return out
}

function fallbacks(look, theme) {
  const out = []
  const s = look.style ?? {}
  const scene = look.session?.backdrop === true
  const modes = look.colors.only ? [look.colors.only] : ['dark', 'light'].filter(m => look.colors[m])
  for (const mode of modes) {
    const page = colour(theme, 'surface-0', mode)
    for (const part of ['Text', 'Heading', 'UserMessage', 'AssistantMessage', 'ToolUse']) {
      ;[].concat(s[part] ?? []).forEach((r, i) => {
        const bgName = r.backgroundColor ?? (scene && (part === 'AssistantMessage' || part === 'ToolUse') ? 'surface-0' : null)
        const text = colour(theme, r.color ?? (part === 'ToolUse' ? 'text-secondary' : 'text-primary'), mode)
        if (!text) return
        const behind = [bgName ? colour(theme, bgName, mode) ?? page : page]
        for (const p of r.fill?.vector?.paths ?? []) if (typeof p === 'object' && p.color) behind.push(colour(theme, p.color, mode))
        for (const st of r.fill?.gradient?.stops ?? []) behind.push(colour(theme, typeof st === 'string' ? st : st.color, mode))
        const worst = Math.min(...behind.filter(Boolean).map(b => contrast(text, over(b, page))))
        if (worst < 3) out.push(`${part}${i ? ` variant ${i + 1}` : ''} in ${mode}: words ${worst.toFixed(2)}:1, under 3:1, so the app draws it in its own colours`)
        else if (worst < 4.5 && part !== 'ToolUse') out.push(`(note) ${part}${i ? ` variant ${i + 1}` : ''} in ${mode}: words ${worst.toFixed(2)}:1, under 4.5:1`)
      })
    }
  }
  return out
}

let failed = 0
for (const file of process.argv.slice(2)) {
  const look = JSON.parse(readFileSync(file, 'utf8'))
  let made
  try { made = makeColors(look.colors) } catch (e) { console.log(`${look.name}: makeColors threw: ${e.message}`); failed++; continue }
  const blocking = made.problems.filter(p => p.startsWith("Desktop won't paint"))
  const bad = [...blocking, ...ranges(look), ...fallbacks(look, made.theme).filter(l => !l.startsWith('(note)'))]
  const notes = fallbacks(look, made.theme).filter(l => l.startsWith('(note)'))
  console.log(`${bad.length ? 'FAIL' : 'OK  '} ${look.name}: ${made.problems.length - blocking.length} minor colour notes${notes.length ? `, ${notes.length} style notes` : ''}`)
  for (const l of [...bad, ...notes]) console.log('   -', l)
  if (bad.length) failed++
}
process.exit(failed ? 1 : 0)
