import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { refIn } from './data'
import { bandOf } from './ui'

// LO-707: the band on Lorvel's answers. A command puts a task on it, always
// the top-level one; Claude's Lorvel calls name the server of a project's
// tasks, and a write to the task on the band, or the end of a turn, has it
// read again. Every server-dependent case runs under two server names.

const SURFACES = ['terminal', 'desktop'] as const
const SERVERS = ['brainee', 'f3be56c4-b438-42ff-b293-467684c7add4'] as const
/** Where another project's tasks live: refs `PH-n`. */
const OTHER = 'pintahub'
const BASE = 'https://app.lorvel.ai/p/demo/tasks'
const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as const

type Json = Record<string, unknown>
type McpCall = { server: string; tool: string; args: Json }

const DEFS: Record<string, { status: string; label: string }> = {
  todo: { status: 'todo', label: 'To Do' },
  in_progress: { status: 'in_progress', label: 'In Progress' },
  ready_for_production: { status: 'in_progress', label: 'Ready for Production' },
  completed: { status: 'completed', label: 'Completed' },
  dropped: { status: 'dropped', label: 'Dropped' },
}

function row(ref: string, title: string, slug: string, parent: string | null): Json {
  const def = DEFS[slug]!

  return {
    id: `id-${ref}`,
    parent_id: parent === null ? null : `id-${parent}`,
    title,
    status: def.status,
    status_def: { slug, label: def.label },
    priority: 'none',
    ref,
    url: `${BASE}/id-${ref}`,
  }
}

/**
 * The tasks of both servers, by ref, as one test leaves them: LO-704 with four
 * subtasks in the order they are worked in, LO-707 the one in progress.
 */
function world(): Map<string, Json> {
  return new Map(
    [
      row('LO-704', 'Band above the prompt', 'in_progress', null),
      row('LO-705', 'Mockup in chat', 'completed', 'LO-704'),
      row('LO-706', 'Prototype on fake data', 'completed', 'LO-704'),
      row('LO-707', 'The real band', 'in_progress', 'LO-704'),
      row('LO-708', 'KU-sync', 'todo', 'LO-704'),
      row('LO-12', 'Fix the login form', 'todo', null),
      row('PH-3', 'A task of another project', 'todo', null),
    ].map(task => [String(task.ref), task]),
  )
}

/**
 * `stored`: what the plugin's store holds at the start. `isFailing`: whether
 * the server refuses the band's reads now. `delays`: how late, in ms, the
 * band's reads answer, one per read in order; each answers what the server held
 * when it was asked.
 */
type EngineOptions = { stored?: Record<string, string>; isFailing?: () => boolean; delays?: number[] }

/**
 * Stands for the engine beneath the plugin and for two Lorvel servers: `server`
 * holds the `LO` tasks, `pintahub` the `PH` ones. Answers Claude's calls and the
 * band's own reads from the same tasks, and records the band's reads.
 */
function engine(on: On, server: string, options: EngineOptions = {}) {
  const tasks = world()
  const reads: McpCall[] = []
  const store = new Map<string, unknown>(Object.entries(options.stored ?? {}))
  const clock = mock.clock(on)
  const holds = (name: string, ref: string) => (ref.startsWith('PH-') ? name === OTHER : name === server)
  const find = (name: string, idOrRef: string) => {
    const task = tasks.get(idOrRef.toUpperCase()) ?? [...tasks.values()].find(one => one.id === idOrRef)

    return task !== undefined && holds(name, String(task.ref)) ? task : undefined
  }
  /** `get_task`'s answer: the task with its subtasks in the order they are worked in. */
  const detail = (task: Json): Json => ({
    ...task,
    plan: null,
    progress_log: [],
    subtasks: [...tasks.values()].filter(one => one.parent_id === task.id),
  })
  const notFound = { content: [{ type: 'text', text: 'Task not found' }], isError: true }

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('command.run', () => ({ text: '' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', { tool: 'Skill' }, () => ({ result: { success: true }, text: 'Launching skill' }))
  // What draws above the prompt when the band passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const delays = [...(options.delays ?? [])]
  on('mcp.call', async (_, e) => {
    reads.push({ server: e.server, tool: e.tool, args: e.args ?? {} })
    if (options.isFailing?.()) {
      return { value: { content: [{ type: 'text', text: 'Unauthorized: the token was revoked\nSign in again' }], isError: true } }
    }
    const task = find(e.server, String(e.args?.task_id))
    const value = task ? text(detail(task)) : notFound
    const delay = delays.shift() ?? 0
    if (delay > 0) {
      await clock.sleep(delay)
    }

    return { value }
  })
  // Claude's Lorvel calls, as their servers answer them: a log_progress with a
  // status moves the task, create_task adds a subtask.
  on('tool.call', { tool: /^mcp__/ }, (_, e) => {
    const [, name = '', tool = ''] = e.tool.split('__')
    const args = e as unknown as Json
    if (tool === 'create_task') {
      const parent = find(name, String(args.parent_id))
      const made = { ...row('LO-709', String(args.title), 'todo', null), parent_id: parent?.id ?? null }
      tasks.set('LO-709', made)

      return answer(made)
    }
    if (tool === 'reorder_subtasks') {
      return answer({ task_id: args.task_id, subtasks: [] })
    }
    const task = find(name, String(args.task_id))
    if (task === undefined) {
      return { result: notFound, text: 'Task not found', isError: true }
    }
    if (tool === 'log_progress') {
      const slug = typeof args.status_slug === 'string' ? args.status_slug : null
      const moved = slug === null ? task : { ...task, status: DEFS[slug]!.status, status_def: { slug, label: DEFS[slug]!.label } }
      tasks.set(String(task.ref), moved)

      return answer({ task: moved, entry: { id: 'e1' }, status_changed: slug !== null })
    }

    return answer(tool === 'get_task' ? detail(task) : task)
  })

  return {
    reads,
    store,
    clock,
    /** Changes a task as the webapp would, out of the session's sight. */
    set: (ref: string, slug: string) => {
      const task = tasks.get(ref)!
      tasks.set(ref, { ...task, status: DEFS[slug]!.status, status_def: { slug, label: DEFS[slug]!.label } })
    },
  }
}

function text(value: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], isError: false }
}

function answer(value: unknown) {
  return { result: text(value), text: JSON.stringify(value, null, 2) }
}

async function start($: Engine) {
  await $.session.start({ cwd: '/work/project', surface: 'desktop', isInteractive: true })
}

/** `/<command> <args>` as the person types it. */
async function typed($: Engine, clock: { settle: () => Promise<void> }, command: string, args: string) {
  await $.command.run({ command, args, ...TYPED })
  await clock.settle()
}

/** One of Claude's Lorvel calls, as it reaches the plugin: on the main loop unless an agent id is given. */
function lorvelCall(server: string, tool: string, args: Json, agentId?: string) {
  const input = { tool: `mcp__${server}__${tool}`, ...args, ...(agentId ? { agentId } : {}) }

  return input as Parameters<Engine['tool']['call']>[0]
}

/** One of Claude's Lorvel calls, answered, and what it started run as far as it can. */
async function claudeCalls($: Engine, clock: { settle: () => Promise<void> }, server: string, tool: string, args: Json, agentId?: string) {
  const input = lorvelCall(server, tool, args, agentId)
  await $.tool.call(input)
  await clock.settle()
}

async function turnEnds($: Engine, clock: { settle: () => Promise<void> }, agentId?: string) {
  await $.turn.complete({ answer: 'Done.', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer', ...(agentId ? { agentId } : {}) })
  await clock.settle()
}

const BAND = {
  plugin: 'lorvel',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 107,
    scroll: { offset: 0, bodyRows: 11 },
    view: {},
  },
} as const

type Drawn = { links: string[]; hrefs: string[]; texts: string[] }

/** What the band draws on a surface, or null when it passes to what is beneath. */
async function bandOn($: Engine, surface: (typeof SURFACES)[number], hasSurvey = false): Promise<Drawn | null> {
  const ui = await $.ui.mount({ ...BAND, surface, props: { ...BAND.props, hasSurvey } })
  const links = await ui.findAll({ type: 'Link' })
  // The stub beneath draws `engine` wherever it is asked to: past the band's own lines.
  const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text).filter(one => one !== 'engine')
  await ui.unmount()
  if (texts.length === 0) {
    return null
  }

  return { links: links.map(one => one.children.join('')), hrefs: links.map(one => String(one.props.href)), texts }
}

/** The band on both surfaces, which must draw the same. */
async function band($: Engine): Promise<Drawn | null> {
  const terminal = await bandOn($, 'terminal')
  const desktop = await bandOn($, 'desktop')
  expect(desktop).toEqual(terminal)

  return terminal
}

const LO_704 = ['LO-704', 'LO-707']

for (const server of SERVERS) {
  const known = { [`server:LO`]: server }

  test(`[${server}] a typed command on a subtask puts its parent on the band, the subtask in progress under it`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)
    const none = await band($)
    expect(none).toBeNull()

    await typed($, clock, 'lorvel:task-work', 'lo-707 --plan')

    const drawn = await band($)
    expect(drawn?.links).toEqual(LO_704)
    expect(drawn?.hrefs).toEqual([`${BASE}/id-LO-704`, `${BASE}/id-LO-707`])
    expect(drawn?.texts).toContain('2/4')
    expect(drawn?.texts).toContain('In Progress')
    expect(reads).toEqual([
      { server, tool: 'get_task', args: { task_id: 'LO-707' } },
      { server, tool: 'get_task', args: { task_id: 'id-LO-704' } },
    ])
  })

  test(`[${server}] a command on a task with no parent puts that task on the band, one line`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)

    await typed($, clock, 'lorvel:task-plan', 'LO-12')

    const drawn = await band($)
    expect(drawn?.links).toEqual(['LO-12'])
    expect(drawn?.texts.some(one => /^\d+\/\d+$/.test(one))).toBe(false)
    expect(reads).toHaveLength(1)
  })

  test(`[${server}] Claude running the skill puts the task on the band; a subagent running it does not`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)

    await $.tool.call({ tool: 'Skill', skill: 'lorvel:task-split', args: 'LO-707' } as Parameters<Engine['tool']['call']>[0])
    await clock.settle()
    const split = await band($)
    expect(split?.links).toEqual(LO_704)

    await $.tool.call({ tool: 'Skill', skill: 'lorvel:task-work', args: 'LO-12', agentId: 'a1' } as Parameters<Engine['tool']['call']>[0])
    await clock.settle()
    const kept = await band($)
    expect(kept?.links).toEqual(LO_704)
  })

  test(`[${server}] a command with no ref, and Claude's calls on other tasks, leave the band as it was`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    const before = reads.length

    await typed($, clock, 'lorvel:task-work', '--plan')
    await claudeCalls($, clock, server, 'get_task', { task_id: 'LO-12' })
    await claudeCalls($, clock, server, 'update_task', { task_id: 'LO-12', title: 'Fix the login form again' })
    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-12', note: 'Started', status_slug: 'in_progress' })

    const kept = await band($)
    expect(kept?.links).toEqual(LO_704)
    expect(reads).toHaveLength(before)
  })

  test(`[${server}] with no server known, the band waits for Claude's first Lorvel call, then reads`, async ($, on) => {
    const { reads, store, clock } = engine(on, server)
    await start($)
    // Another project's call names that project's server, not this one's.
    await claudeCalls($, clock, OTHER, 'get_task', { task_id: 'PH-3' })
    expect(store.get('server:PH')).toBe(OTHER)

    await typed($, clock, 'lorvel:task-work', 'LO-707')

    const waiting = await band($)
    expect(waiting?.links).toEqual([])
    expect(waiting?.texts).toEqual(['LO-707', 'Waiting for Claude’s first Lorvel call'])
    expect(reads).toEqual([])

    await claudeCalls($, clock, server, 'get_task', { task_id: 'LO-707' })

    const read = await band($)
    expect(read?.links).toEqual(LO_704)
    expect(store.get('server:LO')).toBe(server)
    expect(reads.every(one => one.server === server)).toBe(true)
  })

  test(`[${server}] a write to a subtask or under the task reads the band again; the end of a turn does too`, async ($, on) => {
    const { reads, clock, set } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    const first = reads.length

    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-707', note: 'Done', status_slug: 'completed' })
    const closed = await band($)
    expect(closed?.links).toEqual(['LO-704'])
    expect(closed?.texts).toContain('3/4')
    expect(reads).toHaveLength(first + 1)
    expect(reads.at(-1)?.args).toEqual({ task_id: 'LO-704' })

    await claudeCalls($, clock, server, 'create_task', { parent_id: 'id-LO-704', title: 'One more slice', body: '' })
    const added = await band($)
    expect(added?.texts).toContain('3/5')

    await claudeCalls($, clock, server, 'reorder_subtasks', { task_id: 'LO-704', ordered_ids: [] })
    expect(reads).toHaveLength(first + 3)

    // The webapp moves a subtask: the session sees it at the end of its turn,
    // not at the end of a subagent's.
    set('LO-708', 'in_progress')
    await turnEnds($, clock, 'a1')
    expect(reads).toHaveLength(first + 3)
    await turnEnds($, clock)
    const moved = await band($)
    expect(moved?.links).toEqual(['LO-704', 'LO-708'])
    expect(reads).toHaveLength(first + 4)
  })

  test(`[${server}] a server that cannot answer: the band says why, keeps a task it read, and reads again once a call answers`, async ($, on) => {
    let isFailing = true
    const { clock } = engine(on, server, { stored: known, isFailing: () => isFailing })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    const failed = await band($)
    expect(failed?.links).toEqual([])
    expect(failed?.texts).toEqual(['LO-707', 'Couldn’t read the task · Unauthorized: the token was revoked'])

    isFailing = false
    await claudeCalls($, clock, server, 'get_task', { task_id: 'LO-704' })
    const recovered = await band($)
    expect(recovered?.links).toEqual(LO_704)

    isFailing = true
    await turnEnds($, clock)
    const kept = await band($)
    expect(kept?.links).toEqual(LO_704)
  })

  test(`[${server}] a subagent's write to a subtask reads the band again`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    const first = reads.length

    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-708', note: 'Started', status_slug: 'in_progress' }, 'a1')

    const moved = await band($)
    expect(moved?.links).toEqual(LO_704)
    expect(moved?.texts).toContain('+1 more')
    expect(reads).toHaveLength(first + 1)
  })

  test(`[${server}] a command on a subtask of the task on the band keeps it drawn and reads only that task`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, delays: [0, 0, 50] })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    const first = reads.length

    await typed($, clock, 'lorvel:task-split', 'lo-708')
    const reading = await band($)
    expect(reading?.links).toEqual(LO_704)

    await clock.advance(50)
    const read = await band($)
    expect(read?.links).toEqual(LO_704)
    expect(reads.slice(first)).toEqual([{ server, tool: 'get_task', args: { task_id: 'LO-704' } }])
  })

  test(`[${server}] reads that answer out of order: the band keeps the one started last`, async ($, on) => {
    // The first read (LO-707, then LO-704) answers at once; of the next two,
    // the one started first answers last.
    const { clock } = engine(on, server, { stored: known, delays: [0, 0, 100, 10] })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-707', note: 'Done', status_slug: 'completed' })
    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-704', note: 'Shipped', status_slug: 'ready_for_production' })
    await clock.advance(10)
    const newer = await band($)
    expect(newer?.texts).toContain('Ready for Production')

    await clock.advance(100)
    const after = await band($)
    expect(after?.texts).toContain('Ready for Production')
    expect(after?.texts).toContain('3/4')
  })

  test(`[${server}] Lorvel calls answered together while the band waits start one read between them`, async ($, on) => {
    const { reads, clock } = engine(on, server)
    await start($)
    await typed($, clock, 'lorvel:task-split', 'LO-704')

    const calls = ['LO-705', 'LO-706', 'LO-707', 'LO-708'].map(ref => $.tool.call(lorvelCall(server, 'get_task', { task_id: ref })))
    await Promise.all(calls)
    await clock.settle()

    const read = await band($)
    expect(read?.links).toEqual(LO_704)
    expect(reads).toEqual([{ server, tool: 'get_task', args: { task_id: 'LO-704' } }])
  })

  test(`[${server}] a ref further along the arguments counts only for a project whose server is known`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)

    await typed($, clock, 'lorvel:task-plan', 'keep ISO-8601 dates')
    const none = await band($)
    expect(none).toBeNull()

    await typed($, clock, 'lorvel:task-plan', 'keep ISO-8601 dates in LO-12')
    const named = await band($)
    expect(named?.links).toEqual(['LO-12'])
    expect(reads).toEqual([{ server, tool: 'get_task', args: { task_id: 'LO-12' } }])
  })
}

test('a command names its task by its first word that is not a flag', () => {
  expect(refIn('lo-12 --plan')).toBe('LO-12')
  expect(refIn('--plan LO-12')).toBe('LO-12')
  expect(refIn('(LO-12),')).toBe('LO-12')
  expect(refIn('keep ISO-8601 dates in LO-12')).toBe(null)
  expect(refIn('--plan')).toBe(null)
  expect(refIn('')).toBe(null)
})

test('a survey holds the band', async ($, on) => {
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  for (const surface of SURFACES) {
    const held = await bandOn($, surface, true)
    expect(held).toBeNull()
  }
})

test('a dropped subtask counts in neither side, and all dropped shows no count', async () => {
  const task = {
    id: 'id-1',
    ref: 'LO-1',
    url: `${BASE}/id-1`,
    title: 'One',
    status: 'in_progress',
    status_def: { slug: 'in_progress', label: 'In Progress' },
  } as const
  const sub = (status: 'completed' | 'dropped') => ({ ...task, status, status_def: { slug: status, label: status } })

  const some = bandOf({ ...task, subtasks: [sub('completed'), sub('dropped')] })
  expect(some.kind === 'task' && some.progress).toEqual({ done: 1, total: 1 })
  const none = bandOf({ ...task, subtasks: [sub('dropped'), sub('dropped')] })
  expect(none.kind === 'task' && none.progress).toBe(null)
})
