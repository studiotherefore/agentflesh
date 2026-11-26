import { expect, mock, test } from 'claude-code/testing'

const LOOK = {
  id: 'lightbox', name: 'Lightbox', about: 'A dark lightbox.',
  colors: {
    label: 'Lightbox', only: 'dark',
    roles: { accent: '#93a6ff', danger: '#f07a7a', success: '#6fd3a0', warning: '#f0b45a', pro: '#b9a8f0' },
    dark: { gray: { anchors: { 'surface-0': '#101215', 'surface-1': '#181b20', 'surface-2': '#1f232a', 'text-primary': '#e9ebef', 'text-secondary': '#aeb5c0', 'text-muted': '#828a97' } } },
  },
  style: { ToolUse: { fontFamily: ['mono'], color: 'text-muted' } },
}

// The world beneath the mod: the look on disk, files in memory, theme calls recorded.
function world(on: any, opts: { refuseStyle?: boolean } = {}) {
  const clock = mock.clock(on, { now: 1_000 })
  const files: Record<string, string> = {}
  const stamps: Record<string, number> = {}
  const sets: any[] = []
  const clears: number[] = []
  const toasts: string[] = []
  // The look on disk, and its time: `save` stands for the editor writing it.
  const disk = { look: JSON.stringify(LOOK), mtime: 1 }
  const save = (look: unknown) => { disk.look = typeof look === 'string' ? look : JSON.stringify(look); disk.mtime++ }
  // A second look, and using.json naming which one every session uses.
  const other = { ...LOOK, id: 'paper', name: 'Paper' }
  const using = { text: '', mtime: 0 }
  const use = (id: string) => { using.text = JSON.stringify({ look: id }); using.mtime++ }
  on('command.register', () => ({ value: { command: 'agentflesh' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'sess-1' }))
  on('ui.toast', (_: any, e: any) => { toasts.push(e.text ?? String(e)); return { value: undefined } })
  mock.env(on, { HOME: '/home/someone' })
  on('fs.exists', (_: any, e: any) => {
    const name = e.path.split('/').pop()
    return { value: e.path.endsWith('/looks/lightbox.json') || e.path.endsWith('/looks/paper.json') || (e.path.endsWith('/using.json') && !!using.text) || name in files }
  })
  on('fs.stat', (_: any, e: any) => {
    const at = (mtimeMs: number) => ({ value: { kind: 'file', size: 1, mtimeMs, isLink: false } })
    if (e.path.endsWith('/looks/lightbox.json')) return at(disk.mtime)
    if (e.path.endsWith('/looks/paper.json')) return at(1)
    if (e.path.endsWith('/using.json') && using.text) return at(using.mtime)
    const name = e.path.split('/').pop()
    if (name in files) return at(stamps[name] ?? 1)
    return { deny: 'missing' }
  })
  on('fs.read', (_: any, e: any) => {
    if (e.path.endsWith('/looks/lightbox.json')) return { value: disk.look }
    if (e.path.endsWith('/looks/paper.json')) return { value: JSON.stringify(other) }
    if (e.path.endsWith('/using.json') && using.text) return { value: using.text }
    const name = e.path.split('/').pop()
    return name in files ? { value: files[name] } : { deny: 'missing' }
  })
  on('fs.write', (_: any, e: any) => { files[e.path.split('/').pop()] = e.text; stamps[e.path.split('/').pop()] = (stamps[e.path.split('/').pop()] ?? 0) + 1; return { value: undefined } })
  on('ui.log', () => ({ value: undefined }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('theme.set', (_: any, e: any) => {
    if (opts.refuseStyle && e.style) return { deny: 'theme.set does not know the attribute "style"' }
    sets.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('theme.clear', () => { clears.push(1); return { value: { isDrawn: false, reason: 'cleared' } } })
  // The editor's session switch: it writes sessions.json as the server does.
  const switchSession = (mode: 'off' | 'inherit') => {
    files['sessions.json'] = JSON.stringify(mode === 'off' ? { 'sess-1': { mode, at: 1 } } : {})
    stamps['sessions.json'] = (stamps['sessions.json'] ?? 0) + 1
  }
  return { clock, files, sets, clears, toasts, save, use, switchSession }
}

test('a session starts with the look as its theme: colours and style in one call', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  expect(w.sets.length).toBe(1)
  expect(w.sets[0].colors.label).toBe('Lightbox')
  expect(Object.keys(w.sets[0].colors.inputs.dark).length).toBeGreaterThan(50)
  expect(w.sets[0].style.ToolUse.fontFamily).toEqual(['mono'])
})

test('a build that refuses style still gets the colours', async ($, on) => {
  const w = world(on, { refuseStyle: true })
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  expect(w.sets.length).toBe(1)
  expect(w.sets[0].style).toBeUndefined()
  expect(w.sets[0].colors.label).toBe('Lightbox')
})

test('/agentflesh off clears the theme and the next session stays plain; on brings it back', async ($, on) => {
  const w = world(on)
  const off = await $.command.run({ command: 'agentflesh', args: 'off' } as any)
  expect(off.text).toContain('off')
  expect(w.clears.length).toBe(1)

  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  expect(w.sets.length).toBe(0)

  const back = await $.command.run({ command: 'agentflesh', args: 'on' } as any)
  expect(back.text).toContain('Lightbox is on')
  expect(w.sets.length).toBe(1)
})

const start = ($: any) => $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })

test('live: a saved change to the look is set again within a second; an untouched file is not', async ($, on) => {
  const w = world(on)
  await start($)
  expect(w.sets.length).toBe(1)

  await w.clock.advance(3_000)
  expect(w.sets.length).toBe(1) // nothing changed on disk

  w.save({ ...LOOK, style: { ToolUse: { fontFamily: ['sans'], color: 'text-muted' } } })
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(2)
  expect(w.sets[1].style.ToolUse.fontFamily).toEqual(['sans'])

  w.save({ ...LOOK, style: { ToolUse: { fontFamily: ['sans'], color: 'text-muted' } } }) // touched, same content
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(2)
})

test('live: a half-written file or a look Desktop won\'t paint keeps the last one, and says so once', async ($, on) => {
  const w = world(on)
  await start($)

  w.save('{ "id": "lightbox", "na')
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(1)
  expect(w.toasts.length).toBe(0)

  const unreadable = structuredClone(LOOK)
  unreadable.colors.dark.gray.anchors['text-muted'] = '#2a2d33'
  w.save(unreadable)
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(1)
  expect(w.toasts.length).toBe(1)
  expect(w.toasts[0]).toContain("won't paint")

  w.save({ ...unreadable, about: 'still unreadable' })
  await w.clock.advance(1_000)
  expect(w.toasts.length).toBe(1)

  w.save(LOOK)
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(1) // the same look as the one standing: not set twice
})

test('live: while this session is off, saves are not applied', async ($, on) => {
  const w = world(on)
  await start($)
  await $.command.run({ command: 'agentflesh', args: 'off' } as any)
  w.save({ ...LOOK, about: 'changed' })
  await w.clock.advance(2_000)
  expect(w.sets.length).toBe(1)
})

test('live: choosing another look in the editor sets it in open sessions', async ($, on) => {
  const w = world(on)
  await start($)
  w.use('paper')
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(2)
  expect(w.sets[1].colors.label).toBe('Lightbox') // Paper here borrows Lightbox's colours
  const status = await $.command.run({ command: 'agentflesh', args: 'status' } as any)
  expect(status.text).toContain('Paper')
})

test('live: the editor\'s session switch clears the theme, and turning it back on sets it again', async ($, on) => {
  const w = world(on)
  await start($)
  w.switchSession('off')
  await w.clock.advance(1_000)
  expect(w.clears.length).toBe(1)
  await w.clock.advance(2_000)
  expect(w.clears.length).toBe(1) // cleared once
  w.switchSession('inherit')
  await w.clock.advance(1_000)
  expect(w.sets.length).toBe(2)
})

// ---------- The session backdrop ----------

const SCENE_LOOK = { ...LOOK, session: { backdrop: true }, style: { ToolUse: { fontFamily: ['mono'], color: 'text-muted' } } }
const BACKDROP = { plugin: 'agentflesh', component: 'Backdrop', surface: 'desktop', props: { scene: 'session', plugin: 'agentflesh', glass: false } } as const

function sceneWorld(on: any) {
  const w = world(on)
  w.save(SCENE_LOOK)
  // The engine beneath: a turn, a permission check that asks, a call that runs.
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.check', () => ({ decision: 'ask' }))
  on('tool.run', () => ({ result: 'ok' }))
  on('tool.call', () => ({ result: 'ok' }))
  return w
}
const drawn = async ($: any) => { const ui = await $.ui.mount(BACKDROP as any); const tree = JSON.stringify(await ui.drawn()); await ui.unmount(); return tree }

test('a look with the session backdrop sets a scene, with solid rows over it', async ($, on) => {
  const w = sceneWorld(on)
  await start($)
  const set = w.sets[w.sets.length - 1]
  expect(set.backdrop).toEqual({ scene: 'session', glass: false })
  expect(set.style.AssistantMessage.backgroundColor).toBe('surface-0')
  expect(set.style.ToolUse.backgroundColor).toBe('surface-0')
  expect(set.style.ToolUse.fontFamily).toEqual(['mono'])
  expect(await drawn($)).toContain('#101215')
})

test('the backdrop follows the session: working, waiting on you, your turn, error', async ($, on) => {
  const w = sceneWorld(on)
  await start($)
  await $.turn.start({ prompt: 'go' } as any)
  expect(await drawn($)).toContain('Plain page')

  // A permission ask shows only once it has stood a moment (auto mode settles most at once).
  await $.tool.check({ tool: 'Bash', input: { command: 'rm x' }, tool_use_id: 'c1' } as any)
  expect(await drawn($)).toContain('Plain page')
  await w.clock.advance(1_300)
  expect(await drawn($)).toContain('waiting on you')

  await $.tool.run({ tool: 'Bash', input: { command: 'rm x' }, tool_use_id: 'c1' } as any)
  expect(await drawn($)).toContain('Plain page')

  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as any)
  expect(await drawn($)).toContain('your turn')

  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'error' } as any)
  expect(await drawn($)).toContain('error')
})

test('an ask answered before it shows never lights the backdrop', async ($, on) => {
  const w = sceneWorld(on)
  await start($)
  await $.turn.start({ prompt: 'go' } as any)
  await $.tool.check({ tool: 'Bash', input: {}, tool_use_id: 'c2' } as any)
  await $.tool.run({ tool: 'Bash', input: {}, tool_use_id: 'c2' } as any)
  await w.clock.advance(2_000)
  expect(await drawn($)).toContain('Plain page')
})

test('a look without the session backdrop leaves the backdrop to others', async ($, on) => {
  world(on)
  on('ui.render', ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>APP</Text> })
  await start($)
  expect(await drawn($)).toContain('APP')
})

// ---------- Custom parts ----------

const editOut = { filePath: '/w/site/template.html', structuredPatch: [{ oldStart: 88, oldLines: 2, newStart: 88, newLines: 3, lines: [' .card { }', '-.card:hover { none }', '+.card:hover {', '+  lift: 2px; }'] }] }
const row = (props: Record<string, unknown>) => ({ plugin: 'agentflesh', surface: 'desktop', component: 'ToolUse',
  props: { isRunning: false, isErrored: false, isInterrupted: false, ...props } }) as any

function partsWorld(on: any, parts: Record<string, boolean>, extra: Record<string, unknown> = {}) {
  const w = world(on)
  w.save({ ...LOOK, parts, ...extra })
  on('session.cwd', () => ({ value: '/w' }))
  on('tool.call', () => ({ result: 'ok' }))
  // What the app itself draws, so a kept row and a pass-through both show; for the
  // spinner, the word it was handed.
  const seen = { word: '' }
  on('ui.render', ($: any, e: any) => {
    if (e.component === 'Spinner') seen.word = e.props.word
    const { Text } = $.ui.resolve(e)
    return <Text>APP</Text>
  })
  return { ...w, seen }
}
const tree = async ($: any, m: any) => { const ui = await $.ui.mount(m); const t = JSON.stringify(await ui.drawn()); await ui.unmount(); return t }

test('every part is off unless the look turns it on: the app draws its own', async ($, on) => {
  partsWorld(on, {})
  await start($)
  const t = await tree($, row({ tool_use_id: 'e1', tool: 'Edit', input: { file_path: editOut.filePath }, output: editOut }))
  expect(t).toContain('APP')
  expect(t).not.toContain('Svg')
})

test('edit cards: the app\'s row stays, the diff card sits under it, and the result block draws nothing', async ($, on) => {
  partsWorld(on, { editCards: true })
  await start($)
  const t = await tree($, row({ tool_use_id: 'e1', tool: 'Edit', input: { file_path: editOut.filePath }, output: editOut }))
  expect(t).toContain('APP')
  expect(t).toContain('site/template.html: 2 added, 1 removed')
  const result = await tree($, { plugin: 'agentflesh', surface: 'desktop', component: 'ToolResult', props: { tool_use_id: 'e1', tool: 'Edit', output: editOut, isErrored: false } })
  expect(result).not.toContain('APP')
  // Shell cards stay off.
  const sh = await tree($, row({ tool_use_id: 's1', tool: 'Bash', input: { command: 'ls' }, output: { stdout: 'a', stderr: '', interrupted: false } }))
  expect(sh).not.toContain('Svg')
})

test('shell cards fold long output with Show more and Copy, and say when a run failed', async ($, on) => {
  partsWorld(on, { shellCards: true })
  await start($)
  const stdout = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n')
  const t = await tree($, row({ tool_use_id: 's1', tool: 'Bash', input: { command: 'seq 30' }, output: { stdout, stderr: '', interrupted: false } }))
  expect(t).toContain('16 more lines')
  expect(t).toContain('Copy output')
  const f = await tree($, row({ tool_use_id: 's2', tool: 'Bash', input: { command: 'false' }, isErrored: true, output: 'Exit code 1\nboom' }))
  expect(f).toContain('failed')
})

test('quiet rows replace the app\'s row with one line; other surfaces keep the app\'s', async ($, on) => {
  partsWorld(on, { quietRows: true })
  await start($)
  const t = await tree($, row({ tool_use_id: 'r1', tool: 'Read', input: { file_path: '/w/a/template.html' } }))
  expect(t).not.toContain('APP')
  expect(t).toContain('template.html')
  const term = await tree($, { ...row({ tool_use_id: 'r1', tool: 'Read', input: { file_path: '/w/a/template.html' } }), surface: 'terminal' })
  expect(term).toContain('APP')
})

test('spinner words change only the app\'s generic word; its step names stay', async ($, on) => {
  const w = partsWorld(on, { spinnerWords: true }, { words: ['Sorting', 'Arranging'] })
  await start($)
  await tree($, { plugin: 'agentflesh', surface: 'desktop', component: 'Spinner', props: { word: 'Working', message: null, suffix: '…', mode: 'thinking' } })
  expect(['Sorting', 'Arranging']).toContain(w.seen.word)
  await tree($, { plugin: 'agentflesh', surface: 'desktop', component: 'Spinner', props: { word: 'Reading notes.md', message: null, suffix: '…', mode: 'tool-use' } })
  expect(w.seen.word).toBe('Reading notes.md')
})

test('a choice saved under the old name, lighttable, still finds Lightbox', async ($, on) => {
  const w = world(on)
  w.use('lighttable')
  await start($)
  expect(w.sets.length).toBe(1)
  expect(w.sets[0].colors.label).toBe('Lightbox')
  const status = await $.command.run({ command: 'agentflesh', args: 'status' } as any)
  expect(status.text).toContain('Lightbox')
})
