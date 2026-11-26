// The session backdrop: the page colour, and light at the foot of the window only
// where something needs the person. Plain JS so the editor draws the same scene.
//   working  nothing: the page alone
//   yours    a faint hairline: Claude has finished, the next move is yours
//   needs    the hairline bright and a soft glow breathing up from the foot:
//            a permission prompt or a question is waiting
//   error    the hairline in the danger colour, a faint glow, still
// Each state fades in once; with reduced motion it simply stands, finished.

export const PHASES = ['working', 'yours', 'needs', 'error']

const LEVELS = {
  working: { line: 0, glow: 0 },
  yours: { line: 0.32, glow: 0 },
  needs: { line: 0.9, glow: 0.16 },
  error: { line: 0.7, glow: 0.07 },
}

const hex = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#000000')

/**
 * The scene's SVG.
 * @param {{ phase: string, page: { dark?: string, light?: string }, accent: string, danger: string, strength?: number }} o
 *   page: the page colour in each mode the look has; strength 0 to 1 scales the light (default 1).
 */
export function sceneSvg(o) {
  const level = LEVELS[o.phase] ?? LEVELS.working
  const k = Math.max(0, Math.min(1, o.strength ?? 1))
  const ink = hex(o.phase === 'error' ? o.danger : o.accent)
  const line = (level.line * k).toFixed(3)
  const glow = (level.glow * k).toFixed(3)
  const dark = hex(o.page.dark ?? o.page.light ?? '#101215')
  const light = hex(o.page.light ?? o.page.dark ?? '#ffffff')
  const breathe = o.phase === 'needs'
  // The root stretches to any window: the light runs along the whole foot.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="none">
<style>
.page { fill: ${dark} }
@media (prefers-color-scheme: light) { .page { fill: ${light} } }
.in { animation: in 1.6s ease-out both }
.br { animation: in 1.6s ease-out both, br 4.8s ease-in-out 1.6s infinite alternate }
@keyframes in { from { opacity: 0 } }
@keyframes br { from { opacity: ${glow} } to { opacity: ${(level.glow * k * 0.45).toFixed(3)} } }
@media (prefers-reduced-motion: reduce) { .in, .br { animation: none } }
</style>
<defs><linearGradient id="foot" x1="0" y1="1" x2="0" y2="0">
<stop offset="0" stop-color="${ink}" stop-opacity="1"/>
<stop offset="0.22" stop-color="${ink}" stop-opacity="0.35"/>
<stop offset="0.5" stop-color="${ink}" stop-opacity="0"/>
</linearGradient></defs>
<rect class="page" width="1000" height="1000"/>
${level.glow > 0 && k > 0 ? `<rect class="${breathe ? 'br' : 'in'}" width="1000" height="1000" fill="url(#foot)" opacity="${glow}"/>` : ''}
${level.line > 0 && k > 0 ? `<rect class="in" y="997" width="1000" height="3" fill="${ink}" opacity="${line}"/>` : ''}
</svg>`
}

/**
 * The page colour the app paints for `surface-0` in a mode, from a makeColors theme:
 * the name table in make-colors.js says which grey step it is.
 * @param {{ inputs: Record<string, Record<string, string>> }} theme
 * @param {'dark' | 'light'} mode
 * @param {string} source make-colors.js's text
 */
export function pageColour(theme, mode, source) {
  const m = /"surface-0": \["([a-z0-9-]+)", "([a-z0-9-]+)"\]/.exec(source ?? '')
  const step = m ? m[mode === 'light' ? 1 : 2] : mode === 'light' ? 'gray-20' : 'gray-900'
  return theme?.inputs?.[mode]?.[step]
}
