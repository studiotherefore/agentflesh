import { atom, read, update } from 'claude-code'
import type { Register, ThemeSetArgs } from 'claude-code'

import type { PartsState, Phase, SceneParams, SessionChoice } from '../types'
import { diffCard, diffOf, shellCard, shellOf, shortPath } from './cards.js'
import type { Look } from './look'
import { makeColors } from './make-colors.js'
import { cardStyle, nameTable, resolve } from './palette.js'
import { describe, kindOf, seconds, spinnerWord } from './rows'
import { pageColour, sceneSvg } from './scene.js'

// AgentFlesh: looks for the desktop Code tab.
// Where things live: the looks that ship are in looks/ beside the mod, read-only; your
// looks, edits and choices are in the data folder, ~/.claude/agentflesh (or
// $AGENTFLESH_DATA), so an update never touches them. A look there with a built-in's
// id is your edited copy and wins.
// A look is one JSON file in looks/: colour seeds for makeColors, a style for the
// conversation's own rows, optionally a backdrop that follows the session, and later
// sound. using.json names the one
// every session uses (Lightbox when unset). At session start the mod sets it as
// the session's theme. The words stay the app's real text.
// Live: using.json and the look file are checked every second, and a change is set
// again at once, so a look can be designed in the editor against the real app.
// /agentflesh opens the editor; off | on | status changes or reports this session.
// The session backdrop (look.session.backdrop) is the page colour, with light at the
// window's foot only when something needs the person: see scene.js.
// Custom parts (look.parts), each off unless the look turns it on: edit and shell
// results as cards under the app's own row, quiet one-line tool rows (these replace
// the app's row, and with it the theme's ToolUse style), and the spinner's words.

const DEFAULT_LOOK = 'lightbox'
// Looks renamed since a choice was saved: an old id still finds its look.
const RENAMED: Record<string, string> = { lighttable: 'lightbox' }
const SESSION_DAYS = 14
const WATCH_MS = 1000
const PORT = 8140
const URL = `http://localhost:${PORT}/`
const SCENE = 'session'
// A permission ask that auto mode's classifier settles in a moment never shows.
const ASK_SHOWS_MS = 1200

const phase = atom({ plugin: 'agentflesh', key: 'phase' } as const, 'yours' as Phase)
const scene = atom({ plugin: 'agentflesh', key: 'scene' } as const, null as SceneParams | null)
const partsState = atom({ plugin: 'agentflesh', key: 'parts' } as const, null as PartsState | null)
const durations = atom({ plugin: 'agentflesh', key: 'durations' } as const, {} as Record<string, number>)
const commands = atom({ plugin: 'agentflesh', key: 'commands' } as const, {} as Record<string, string>)
const expanded = atom({ plugin: 'agentflesh', key: 'expanded' } as const, [] as string[])
const EDITS = new Set(['Edit', 'MultiEdit', 'Write'])
// A look made for both modes draws its cards for the mode showing, looked at this often.
const MODE_MS = 30_000
// Tool calls waiting on the person (a permission prompt or a question), by id.
const asking = new Set<string>()
let makeColorsSource: string | null = null

// What this session last set, so an unchanged look is never set twice, and the
// files' times when last read. A reload starts these over and sets it once.
let lastSet = ''
let lastMtime = ''
let lastProblem = ''
// The look and theme last set, so the parts can follow a change of mode.
let current: { look: Look; theme: any } | null = null
let lastModeCheck = -Infinity
let systemDark = true

async function readJson($: any, path: string): Promise<any> {
  try { return JSON.parse(await $.fs.read(path)) } catch { return null }
}

let dataFolder: string | null = null
/** Your looks and choices: $AGENTFLESH_DATA, else ~/.claude/agentflesh. */
async function data($: any): Promise<string> {
  if (dataFolder) return dataFolder
  const own = await $.env.get('AGENTFLESH_DATA')
  const home = await $.env.get('HOME')
  const folder = (own || `${home ?? ''}/.claude/agentflesh`).replace(/\/+$/, '')
  dataFolder = folder
  return folder
}

/** The look every session uses: using.json's (an old id followed to its new name), else Lightbox. */
async function usingId($: any): Promise<string> {
  const using = await readJson($, `${await data($)}/using.json`)
  const id = typeof using?.look === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(using.look) ? using.look : DEFAULT_LOOK
  return RENAMED[id] ?? id
}

/** A look's file: your copy in the data folder, else the one that ships. */
async function lookPath($: any, id: string): Promise<string | null> {
  for (const path of [`${await data($)}/looks/${id}.json`, `${$.plugin.root}/looks/${id}.json`]) {
    if (await $.fs.exists(path).catch(() => false)) return path
  }
  return null
}

async function loadLook($: any, id: string): Promise<Look | null> {
  const path = await lookPath($, id)
  const look = path ? await readJson($, path) : null
  return look && look.id && look.colors ? look : null
}

type SessionFile = Record<string, SessionChoice & { at: number }>

// This session's own choice, as /agentflesh last set it.
async function sessionChoice($: any): Promise<SessionChoice> {
  const all: SessionFile = (await readJson($, `${await data($)}/sessions.json`)) ?? {}
  const mine = all[await $.session.id()]
  if (!mine || mine.mode === 'inherit') return { mode: 'inherit' }
  return mine.mode === 'off' ? { mode: 'off' } : { mode: 'skin', id: (mine as any).id }
}

async function writeSessionChoice($: any, choice: SessionChoice): Promise<void> {
  const path = `${await data($)}/sessions.json`
  const all: SessionFile = (await readJson($, path)) ?? {}
  const now = await $.clock.now()
  const kept = Object.fromEntries(Object.entries(all).filter(([, v]) => now - (v.at ?? 0) < SESSION_DAYS * 86_400_000))
  const id = await $.session.id()
  if (choice.mode === 'inherit') delete kept[id]
  else kept[id] = { ...choice, at: now }
  await $.fs.write(path, JSON.stringify(kept, null, 2))
}

/**
 * Over a backdrop the app draws a row's words only on a fill solid enough, so
 * Claude's replies and tool rows without a background get the page colour. It
 * matches the scene's page, so nothing shows but the words.
 */
function solidOverScene(style: Look['style']): Look['style'] {
  const out: any = { ...(style ?? {}) }
  const solid = (r: any) => (r?.backgroundColor ? r : { ...(r ?? {}), backgroundColor: 'surface-0' })
  out.AssistantMessage = Array.isArray(out.AssistantMessage) ? out.AssistantMessage.map(solid) : solid(out.AssistantMessage)
  out.ToolUse = solid(out.ToolUse)
  return out
}

/** The mode the look draws in: its only one, else the app's setting, else the Mac's. */
async function modeFor($: any, look: Look): Promise<'dark' | 'light'> {
  if (look.colors.only) return look.colors.only
  if (!look.colors.light) return 'dark'
  if (!look.colors.dark) return 'light'
  let theme = ''
  try { theme = String((await $.config.list()).find((r: any) => r.key === 'theme')?.value ?? '').toLowerCase() } catch {}
  if (theme.includes('light')) return 'light'
  if (theme.includes('dark')) return 'dark'
  try {
    const r = await $.process.run(['/usr/bin/defaults', 'read', '-g', 'AppleInterfaceStyle'], { timeoutMs: 2000 })
    systemDark = r.stdout.trim() === 'Dark'
  } catch { systemDark = true }
  return systemDark ? 'dark' : 'light'
}

/** What the custom parts draw with, or null when the look turns none on. */
async function setParts($: any, look: Look | null, theme: any): Promise<void> {
  const parts = look?.parts ?? {}
  let next: PartsState | null = null
  if (look && Object.values(parts).some(Boolean)) {
    makeColorsSource ??= await $.fs.read(`${$.plugin.root}/hooks/make-colors.js`).catch(() => '')
    const table = nameTable(makeColorsSource ?? '')
    const mode = await modeFor($, look)
    const card = cardStyle(theme, table, mode)
    const c = (name: string) => resolve(theme, table, name, mode) ?? card.palette.ink2
    next = {
      parts,
      words: Array.isArray(look.words) ? look.words.filter(w => typeof w === 'string' && w.trim()).slice(0, 24) : [],
      card,
      kinds: { read: c('text-secondary'), write: c('text-accent'), run: c('text-success'), search: c('text-pro'), web: c('text-accent'), mcp: c('text-pro'), other: c('text-secondary') },
    }
  }
  if (JSON.stringify(next) !== JSON.stringify(await read($, partsState))) await update($, partsState, () => next)
}

/** Sets the look as this session's theme: whether it took, and a line saying what happened. */
async function applyLook($: any, look: Look): Promise<{ ok: boolean; line: string }> {
  let made: ReturnType<typeof makeColors>
  try { made = makeColors(look.colors) } catch (error) {
    return { ok: false, line: `AgentFlesh: ${look.name} not set. ${String(error)}` }
  }
  const unpainted = made.problems.find(line => line.startsWith("Desktop won't paint"))
  if (unpainted) return { ok: false, line: `AgentFlesh: ${look.name} not set. ${unpainted}` }
  const withScene = look.session?.backdrop === true
  let style = look.style
  if (withScene) {
    makeColorsSource ??= await $.fs.read(`${$.plugin.root}/hooks/make-colors.js`).catch(() => '')
    const modes = (['dark', 'light'] as const).filter(m => made.theme.inputs[m])
    const page = Object.fromEntries(modes.map(m => [m, pageColour(made.theme, m, makeColorsSource ?? '') ?? look.colors[m]?.gray?.anchors?.['surface-0']]))
    const roles = (look.colors.roles ?? {}) as Record<string, unknown>
    const seed = (r: unknown, fallback: string) => typeof r === 'string' ? r : typeof (r as any)?.seed === 'string' ? (r as any).seed : fallback
    const params: SceneParams = { page, accent: seed(roles.accent, '#93a6ff'), danger: seed(roles.danger, '#f07a7a'), strength: look.session?.strength ?? 1 }
    if (JSON.stringify(params) !== JSON.stringify(await read($, scene))) await update($, scene, () => params)
    style = solidOverScene(look.style)
  } else if ((await read($, scene)) !== null) await update($, scene, () => null)
  current = { look, theme: made.theme }
  await setParts($, look, made.theme)
  const backdrop = withScene ? { scene: SCENE, glass: false as const } : look.backdrop
  const full = { colors: made.theme, style, backdrop, sound: look.sound } as ThemeSetArgs
  const parts = Object.fromEntries(Object.entries(full).filter(([, v]) => v !== undefined)) as ThemeSetArgs
  try {
    const set = await $.theme.set(parts)
    return { ok: true, line: set.isDrawn ? `AgentFlesh: ${look.name} is on.` : `AgentFlesh: ${look.name} is set, not drawn here (${set.reason}).` }
  } catch (error) {
    // An older build refuses style and sound, and a value out of range is refused
    // whole: keep the colours. syncLook's toast says why, once.
    const set = await $.theme.set({ colors: made.theme })
    return { ok: true, line: `AgentFlesh: ${look.name} colours only; the rest was refused: ${String(error)}${set.isDrawn ? '' : ` Not drawn here (${set.reason}).`}` }
  }
}

/**
 * Sets the look when using.json, the look's file or this session's switch changed
 * since last read, and what the look holds differs from what this session last set.
 * `force` reads and sets it regardless. A file caught half-written, or a look that
 * won't paint, leaves the last one standing. Switched off from the editor, the
 * session's theme is cleared, as /agentflesh off does: the person asked.
 */
async function syncLook($: any, force = false): Promise<string | null> {
  const stamp = async (path: string) => { try { return (await $.fs.stat(path)).mtimeMs } catch { return -1 } }
  const folder = await data($)
  const id = await usingId($)
  const path = await lookPath($, id)
  if (!path) return null
  const mtime = `${id}:${path}:${await stamp(path)}:${await stamp(`${folder}/using.json`)}:${await stamp(`${folder}/sessions.json`)}`
  if (!force && mtime === lastMtime) return null
  lastMtime = mtime
  if (!force && (await sessionChoice($)).mode === 'off') {
    if (lastSet !== '') { await $.theme.clear(); lastSet = ''; current = null; await setParts($, null, null) }
    return null
  }
  const look = await loadLook($, id)
  if (!look) return null
  const key = JSON.stringify(look)
  if (!force && key === lastSet) return null
  const { ok, line } = await applyLook($, look)
  if (ok) lastSet = key
  // Say a refusal once, not every second while the file stays that way.
  const refused = !ok || line.includes('was refused')
  if (refused && line !== lastProblem) $.ui.toast(line)
  lastProblem = refused ? line : ''
  return line
}

async function setPhase($: any, next: Phase): Promise<void> {
  if ((await read($, phase)) !== next) await update($, phase, () => next)
}

// A call that waited on the person was answered: allowed (it runs) or refused (the
// call returns without running). Never throws: a gating hook's catch would run the
// call a second time.
async function answered($: any, id: string | undefined): Promise<void> {
  if (!id || !asking.delete(id)) return
  try {
    if (asking.size === 0 && (await read($, phase)) === 'needs') await setPhase($, 'working')
  } catch {}
}

/**
 * An edit as a diff card, a shell run as a terminal card, with Show more and Copy.
 * Null when the part is off, the result isn't an edit or a shell run, or it carries
 * nothing a card can show (a background run, a failed edit): the app draws its own.
 */
async function resultCard($: any, e: any, r: { tool: string; id: string; output: unknown; isErrored: boolean; command?: string }) {
  if (e.surface !== 'desktop' || r.output === undefined) return null
  const state = await read($, partsState)
  if (!state) return null
  const isEdit = EDITS.has(r.tool) && state.parts.editCards
  const isShell = r.tool === 'Bash' && state.parts.shellCards
  if (!isEdit && !isShell) return null
  const showAll = (await read($, expanded)).includes(r.id)
  const columns = e.viewport?.columns
  let card: { svg: string; hidden: number; height: number; width: number } | null = null
  let alt = '', copyText = ''
  if (isEdit && !r.isErrored) {
    const diff = diffOf(r.output)
    if (diff) {
      const path = shortPath(diff.path, await $.session.cwd())
      card = diffCard(state.card, diff, path, columns, showAll)
      alt = `${diff.isNew ? 'New file' : 'Edit to'} ${path}: ${diff.added} added, ${diff.removed} removed`
    }
  } else if (isShell) {
    const out = shellOf(r.output, r.isErrored)
    if (out) {
      const command = r.command ?? (await read($, commands))[r.id] ?? ''
      const ms = (await read($, durations))[r.id]
      card = shellCard(state.card, out, command, r.isErrored, seconds(ms), columns, showAll)
      alt = `Shell${command ? ` ${command}` : ''}${r.isErrored ? ', failed' : ''}`
      copyText = [out.stdout, out.stderr].filter(t => t.trim()).join('\n')
    }
  }
  if (!card) return null
  const { Box, Svg, Button } = $.ui.resolve(e)
  const toggle = () => update($, expanded, list => (list.includes(r.id) ? list.filter(k => k !== r.id) : [...list.slice(-200), r.id]))
  const copy = () => { void $.ui.copy({ text: copyText, surface: e.surface }).then((res: any) => $.ui.toast(res.isCopied ? 'Copied' : 'Couldn\'t copy here')) }
  const buttons = [
    card.hidden > 0 || showAll ? <Button key={`more-${r.id}`} label={showAll ? 'Show less' : `Show ${card.hidden} more lines`} plain dimColor onPress={toggle} /> : null,
    copyText ? <Button key={`copy-${r.id}`} label="Copy output" plain dimColor onPress={copy} /> : null,
  ].filter(Boolean)
  return (
    <Box flexDirection="column" gap={0}>
      <Svg source={card.svg} alt={alt} width={card.width} height={card.height} />
      {buttons.length ? <Box flexDirection="row" gap={2}>{buttons}</Box> : null}
    </Box>
  )
}

async function serverUp($: any): Promise<boolean> {
  const r = await $.process.run(['/usr/sbin/lsof', '-nP', `-iTCP:${PORT}`, '-sTCP:LISTEN', '-t'], { timeoutMs: 5000 })
  return r.stdout.trim() !== ''
}

// The editor saves through its own small server, so start it if it isn't running.
async function ensureServer($: any): Promise<boolean> {
  if (await serverUp($)) return true
  await $.process.run(['/bin/sh', '-c', `nohup /usr/bin/python3 "${$.plugin.root}/server.py" >/dev/null 2>&1 &`], { timeoutMs: 5000 })
  for (let i = 0; i < 10; i++) {
    await $.clock.sleep(200)
    if (await serverUp($)) return true
  }
  return false
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'agentflesh',
      description: 'AgentFlesh looks: open the editor, or off / on / status for this session',
      argumentHint: '[off | on | status]',
    })
    // Quiet when it works: at session start no window is attached yet, so a set
    // theme reads "not drawn here" and draws when the window attaches. A look
    // refused or unpaintable says so in a toast, once.
    await syncLook($)
    $.clock.every(WATCH_MS, () => {
      void syncLook($).then(async () => {
        // A look for both modes: its cards follow the app when the mode changes.
        const now = await $.clock.now()
        if (current && !current.look.colors.only && current.look.parts && now - lastModeCheck > MODE_MS) {
          lastModeCheck = now
          await setParts($, current.look, current.theme)
        }
      }).catch(error => $.ui.log(`AgentFlesh: ${String(error)}`))
    })
    return next(e)
  })

  // Where the session stands, for the backdrop: the main loop's turns, and calls
  // that wait on the person. Observing only: each passes the event on unchanged.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) { asking.clear(); await setPhase($, 'working') }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      asking.clear()
      await setPhase($, e.reason === 'error' || e.reason === 'refusal' ? 'error' : 'yours')
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    const id = e.tool_use_id
    if (verdict.decision === 'ask' && id && !e.op) {
      asking.add(id)
      $.clock.after(ASK_SHOWS_MS, () => { if (asking.has(id)) void setPhase($, 'needs') })
    }
    return verdict
  }).catch(($, e, next) => next(e))

  on('tool.run', async ($, e, next) => {
    await answered($, e.tool_use_id)
    return next(e)
  }).catch(($, e, next) => next(e))
  // Also times each call and keeps a shell call's command, for the cards. Only
  // observing: a failure here never stands in a call's way.
  on('tool.call', async ($, e, next) => {
    const id = e.tool_use_id
    const command = e.tool === 'Bash' ? e.command : undefined
    if (id && typeof command === 'string') {
      await update($, commands, c => ({ ...(Object.keys(c).length > 300 ? {} : c), [id]: command })).catch(() => {})
    }
    const start = await $.clock.now()
    try { return await next(e) } finally {
      await answered($, id)
      if (id) {
        const ms = (await $.clock.now()) - start
        await update($, durations, d => {
          const keys = Object.keys(d)
          const kept = keys.length > 400 ? Object.fromEntries(keys.slice(-300).map(k => [k, d[k]!])) : d
          return { ...kept, [id]: ms }
        }).catch(() => {})
      }
    }
  }).catch(($, e, next) => next(e)) // after a next, this replays its answer: nothing runs twice

  // The scene itself, redrawn when the phase or the look's colours change.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== 'agentflesh' || e.props.scene !== SCENE) return next(e)
    const params = await read($, scene)
    if (!params) return next(e)
    const now = await read($, phase)
    const { Svg } = $.ui.resolve(e)
    const alt = { working: 'Plain page', yours: 'A faint line at the foot: your turn', needs: 'A soft glow at the foot: waiting on you', error: 'A red line at the foot: the turn ended in an error' }[now]
    return <Svg source={sceneSvg({ phase: now, ...params })} alt={alt} isInteractive />
  })

  // A tool call's row: the app's own with a card under it, or a quiet line (dot,
  // verb, target, time) when the look turns quiet rows on.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const state = e.surface === 'desktop' ? await read($, partsState) : null
    if (!state) return next(e)
    const id = e.props.tool_use_id
    const command = (e.props.input as { command?: unknown } | undefined)?.command
    const card = e.props.isRunning ? null : await resultCard($, e, {
      tool: e.props.tool, id, output: e.props.output, isErrored: e.props.isErrored,
      command: typeof command === 'string' ? command : undefined,
    })
    if (!state.parts.quietRows && !card) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    let row
    if (state.parts.quietRows) {
      const p = state.card.palette
      const { verb, target } = describe(e.props.tool, e.props.input)
      const ms = (await read($, durations))[id]
      const [dot, meta] = e.props.isRunning ? [p.accent, 'running']
        : e.props.isInterrupted ? [p.wait, 'interrupted']
          : e.props.isErrored ? [p.err, 'failed']
            : [p.ok, seconds(ms)]
      row = (
        <Box flexDirection="row" gap={1}>
          <Text color={dot}>{e.props.isRunning ? '\u25cb' : '\u25cf'}</Text>
          <Box flexShrink={0}><Text color={state.kinds[kindOf(e.props.tool)]} wrap="truncate-end">{verb}</Text></Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0}><Text color={p.ink3} wrap="truncate-end">{target}</Text></Box>
          {meta ? <Box flexShrink={0}><Text color={e.props.isErrored ? p.err : p.ink3}>{meta}</Text></Box> : null}
        </Box>
      )
    } else row = await next(e)
    if (!card) return row
    return (
      <Box flexDirection="column" gap={0}>
        {row}
        <Box paddingLeft={2} flexDirection="column">{card}</Box>
      </Box>
    )
  })

  // A result block whose row already drew its card draws nothing, so it never shows twice.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const card = await resultCard($, e, { tool: e.props.tool, id: e.props.tool_use_id, output: e.props.output, isErrored: e.props.isErrored })
    if (!card) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // The working row keeps the app's own spinner; only its generic word changes.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const state = e.surface === 'desktop' ? await read($, partsState) : null
    if (!state?.parts.spinnerWords || state.words.length === 0) return next(e)
    const tick = Math.floor((await $.clock.now()) / 2200)
    const word = spinnerWord(state.words, e.props.word, e.props.message, e.props.mode, tick)
    return next(word === e.props.word ? e : { ...e, props: { ...e.props, word } })
  })

  on('command.run', { command: 'agentflesh' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const id = await usingId($)
    const look = await loadLook($, id)
    if (!look) return { text: `AgentFlesh: looks/${id}.json is missing or unreadable.` }

    if (arg === 'off') {
      await writeSessionChoice($, { mode: 'off' })
      // The person asked: clear the session's theme.
      await $.theme.clear()
      lastSet = ''
      current = null
      await setParts($, null, null)
      return { text: 'AgentFlesh is off for this session.' }
    }
    if (arg === 'on') {
      await writeSessionChoice($, { mode: 'inherit' })
      return { text: (await syncLook($, true)) ?? `AgentFlesh: ${look.name} couldn't be read.` }
    }
    if (arg === 'status') {
      const off = (await sessionChoice($)).mode === 'off'
      return { text: off ? 'AgentFlesh: off for this session.' : `AgentFlesh: ${look.name}. ${look.about ?? ''}`.trim() }
    }
    if (arg !== '') return { text: `AgentFlesh doesn't know "${e.args.trim()}". Try: off, on, status, or nothing to open the editor.` }

    if (!(await $.session.surfaces()).some(s => s === 'desktop')) return { text: `AgentFlesh is for the desktop app. The editor is at ${URL}` }
    // The editor needs python3. On a Mac without Apple's developer tools, the first
    // try makes macOS offer to install them; once they're in, the next try works.
    if (!(await ensureServer($))) return { text: `AgentFlesh: the editor couldn't start. If macOS asked to install developer tools, install them and run /agentflesh again. Otherwise, in a terminal: python3 "${$.plugin.root}/server.py"` }
    const url = `${URL}?session=${encodeURIComponent(await $.session.id())}`
    // A mod can't reach the app's browser pane itself, so ask Claude to open it.
    // A submit inside command.run would wait on the turn this hook holds, so a
    // timer sends it in a dispatch of its own once the command has finished.
    $.clock.after(1, () =>
      Promise.resolve(
        $.prompt.submit({
          text: `Open ${url} in the browser pane with preview_start (url). It's the AgentFlesh look editor, already running. Reply with one short line, nothing else.`,
        }),
      ).catch((err: any) => $.ui.toast(`AgentFlesh: couldn't open the editor (${err?.message ?? 'refused'}). It's at ${URL}`)),
    )
    return { text: 'Opening the AgentFlesh editor…' }
  })
}
