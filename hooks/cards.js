// Edit and shell results drawn as cards: plain functions returning SVG markup,
// shared by the mod and the editor's preview. The desktop draws an Svg as an image,
// so a card carries its own fonts and colours, sized to the reply column.
// A card style is { palette, mono, density, motion }: palette holds sheet, sheet2,
// rule, ink, ink2, ink3, accent, ok, err, wait (hex), mono a CSS font list.

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const attr = s => esc(s).replace(/'/g, '&#39;')

/** The card's width in CSS pixels from the reply's width in columns; errs narrow. */
export const cardWidth = columns => Math.round(Math.min(1100, Math.max(320, (columns ?? 100) * 6.4)))

const MONO_SIZE = 12
const CHAR = MONO_SIZE * 0.6
const fit = (text, px) => {
  const max = Math.max(4, Math.floor(px / CHAR))
  const t = text.replace(/\t/g, '  ')
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

const metrics = k =>
  k.density === 'compact' ? { row: 17, head: 26, pad: 4, radius: 7 }
    : k.density === 'roomy' ? { row: 21, head: 32, pad: 8, radius: 11 }
      : { row: 19, head: 28, pad: 6, radius: 9 }

const style = k => k.motion === 'off' ? '' : `<style>
.r{opacity:0;animation:rise ${k.motion === 'lively' ? '.35' : '.55'}s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.r{animation:none;opacity:1}}
</style>`
const delay = (k, i) => k.motion === 'off' ? '' : ` style="animation-delay:${Math.min(i, 20) * (k.motion === 'lively' ? 25 : 40)}ms"`

// Each card's clip gets its own id, so cards drawn on one page never share one.
let cardSeq = 0

function frame(k, width, height, body) {
  const p = k.palette, m = metrics(k)
  const clip = `af${(++cardSeq).toString(36)}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${style(k)}
<defs><clipPath id="${clip}"><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${m.radius}"/></clipPath></defs>
<g clip-path="url(#${clip})"><rect width="${width}" height="${height}" fill="${p.sheet}"/>${body}</g>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${m.radius}" fill="none" stroke="${p.rule}"/></svg>`
}

function header(k, width, left, right) {
  const p = k.palette, m = metrics(k)
  const y = m.head / 2 + 4
  return `<rect width="${width}" height="${m.head}" fill="${p.sheet2}"/><line x1="0" y1="${m.head - 0.5}" x2="${width}" y2="${m.head - 0.5}" stroke="${p.rule}"/>
<text x="12" y="${y}" font-family="${attr(k.mono)}" font-size="12" fill="${p.ink}">${left}</text>
<text x="${width - 12}" y="${y}" text-anchor="end" font-family="${attr(k.mono)}" font-size="11.5">${right}</text>`
}

// ---------- Edits ----------

/** An Edit / MultiEdit / Write result as hunks, or null when it carries none. */
export function diffOf(output) {
  const o = output
  if (!o || typeof o.filePath !== 'string') return null
  let hunks = Array.isArray(o.structuredPatch)
    ? o.structuredPatch.filter(h => h && Array.isArray(h.lines)).map(h => ({ oldStart: h.oldStart ?? 1, newStart: h.newStart ?? 1, lines: h.lines.map(String) }))
    : []
  const isNew = o.type === 'create'
  if (hunks.length === 0 && isNew && typeof o.content === 'string') {
    hunks = [{ oldStart: 0, newStart: 1, lines: o.content.split('\n').map(l => '+' + l) }]
  }
  if (hunks.length === 0) return null
  let added = 0, removed = 0
  for (const h of hunks) for (const l of h.lines) { if (l[0] === '+') added++; else if (l[0] === '-') removed++ }
  return { path: o.filePath, hunks, added, removed, isNew }
}

export const shortPath = (path, cwd) => {
  const c = cwd.replace(/\/+$/, '') + '/'
  return path.startsWith(c) ? path.slice(c.length) : path.replace(/^\/Users\/[^/]+/, '~')
}

export const EDIT_LIMIT = 14

/** The diff card, and how many lines it left out. */
export function diffCard(k, diff, path, columns, showAll) {
  const p = k.palette, m = metrics(k), width = cardWidth(columns)
  const rows = []
  diff.hunks.forEach((h, i) => {
    if (i > 0) rows.push({ kind: 'gap', text: '⋯' })
    let oldN = h.oldStart, newN = h.newStart
    for (const l of h.lines) {
      const sign = l[0], text = l.slice(1)
      if (sign === '+') rows.push({ kind: 'a', n: newN++, text })
      else if (sign === '-') rows.push({ kind: 'r', n: oldN++, text })
      else if (sign === '\\') continue
      else { rows.push({ kind: 'c', n: newN++, text }); oldN++ }
    }
  })
  const shown = showAll ? rows : rows.slice(0, EDIT_LIMIT)
  const hidden = rows.length - shown.length
  const height = m.head + m.pad * 2 + shown.length * m.row
  const mono = attr(k.mono)
  const numW = 40, signX = numW + 6, codeX = numW + 20
  const body = shown.map((r, i) => {
    const y = m.head + m.pad + i * m.row
    const ty = y + m.row / 2 + 4
    if (r.kind === 'gap') return `<text class="r"${delay(k, i)} x="${codeX}" y="${ty}" font-family="${mono}" font-size="12" fill="${p.ink3}">⋯</text>`
    const tint = r.kind === 'a' ? p.ok : r.kind === 'r' ? p.err : null
    const ink = r.kind === 'c' ? p.ink2 : tint
    const sign = r.kind === 'a' ? '+' : r.kind === 'r' ? '−' : ''
    return `<g class="r"${delay(k, i)}>${tint ? `<rect x="0" y="${y}" width="${width}" height="${m.row}" fill="${tint}" fill-opacity="0.13"/>` : ''}
<text x="${numW - 4}" y="${ty}" text-anchor="end" font-family="${mono}" font-size="11" fill="${p.ink3}">${r.n ?? ''}</text>
<text x="${signX}" y="${ty}" font-family="${mono}" font-size="12" fill="${ink}">${sign}</text>
<text x="${codeX}" y="${ty}" font-family="${mono}" font-size="12" fill="${ink}" xml:space="preserve">${esc(fit(r.text, width - codeX - 12))}</text></g>`
  }).join('\n')
  const label = (diff.isNew ? 'new  ' : '') + fit(path, width - 140)
  const right = `<tspan fill="${p.ok}">+${diff.added}</tspan><tspan fill="${p.ink3}">  </tspan><tspan fill="${p.err}">−${diff.removed}</tspan>`
  return { svg: frame(k, width, height, header(k, width, esc(label), right) + body), hidden, height, width }
}

// ---------- Shell output ----------

export function shellOf(output, isErrored) {
  if (typeof output === 'string') return isErrored ? { stdout: '', stderr: output, interrupted: false } : { stdout: output, stderr: '', interrupted: false }
  const o = output
  if (!o || typeof o.stdout !== 'string' || o.isImage || o.backgroundTaskId) return null
  return { stdout: o.stdout, stderr: typeof o.stderr === 'string' ? o.stderr : '', interrupted: o.interrupted === true }
}

export const SHELL_HEAD = 10
export const SHELL_TAIL = 4

/** The terminal card, and how many lines it folded away. */
export function shellCard(k, out, command, isErrored, time, columns, showAll) {
  const p = k.palette, m = metrics(k), width = cardWidth(columns)
  const clean = s => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\s+$/, '')
  const lines = [
    ...(clean(out.stdout) ? clean(out.stdout).split('\n').map(text => ({ text, err: false })) : []),
    ...(clean(out.stderr) ? clean(out.stderr).split('\n').map(text => ({ text, err: true })) : []),
  ]
  let shown = lines, hidden = 0
  if (!showAll && lines.length > SHELL_HEAD + SHELL_TAIL + 1) {
    hidden = lines.length - SHELL_HEAD - SHELL_TAIL
    shown = [...lines.slice(0, SHELL_HEAD), { text: `⋯ ${hidden} more lines`, err: false }, ...lines.slice(-SHELL_TAIL)]
  }
  const empty = shown.length === 0
  const height = m.head + (empty ? 0 : m.pad * 2 + shown.length * m.row)
  const mono = attr(k.mono)
  const body = shown.map((l, i) => {
    const ty = m.head + m.pad + i * m.row + m.row / 2 + 4
    const fold = hidden > 0 && i === SHELL_HEAD
    return `<text class="r"${delay(k, i)} x="12" y="${ty}" font-family="${mono}" font-size="12" fill="${fold ? p.ink3 : l.err ? p.err : p.ink2}" xml:space="preserve">${esc(fit(l.text, width - 24))}</text>`
  }).join('\n')
  const status = out.interrupted ? `<tspan fill="${p.wait}">interrupted</tspan>`
    : isErrored ? `<tspan fill="${p.err}">failed</tspan>` : ''
  const right = [time ? `<tspan fill="${p.ink3}">${esc(time)}</tspan>` : '', status].filter(Boolean).join(`<tspan fill="${p.ink3}">  ·  </tspan>`)
  const left = `<tspan fill="${p.accent}">$ </tspan>${esc(fit(command.replace(/\s+/g, ' ').trim(), width - 150))}`
  return { svg: frame(k, width, height, header(k, width, left, right) + body), hidden, height, width }
}
