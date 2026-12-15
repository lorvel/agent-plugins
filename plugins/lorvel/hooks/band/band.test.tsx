import type { On, RenderSurface, UiCopyResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { isBandTitle, isStopped, refIn, sessionIn, TITLE_MAX, titleChoice, titleFor } from './data'
import type { TitleFacts } from './data'
import { bandOf, BRANCH_ICON, BRANCH_MARK, COPIED_ICON, COPY_ICON, fitsStatus, STATUS_MARK } from './ui'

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
 * the server refuses the band's reads now. `isUnconnected`: whether the engine
 * refuses them before any server answers, as while the server still connects.
 * `delays`: how late, in ms, the band's answered reads answer, one per read in
 * order; each answers what the server held when it was asked. `isHeld`: whether
 * a read asked now never answers. `isStoreBroken`: whether the store refuses
 * every write.
 */
type EngineOptions = {
  stored?: Record<string, string>
  /** What the desktop app's `get_session` answers: the title and the mark its label puts after it, or `error`. */
  desktop?: () => { title: string; mark: string } | 'error'
  /** Whether the engine refuses /rename. */
  isRenameRefused?: () => boolean
  /**
   * What the person answers when the band asks to set the title: a label, words
   * typed under Other, `dismiss` for the dialog closed, `stopped` for the engine
   * refusing it after a stopped turn, or `hold` for no answer yet. Left out, the
   * dialog is closed.
   */
  answer?: () => string | Promise<string>
  /** Whether the desktop app refuses `set_session_title`. */
  isSetRefused?: () => boolean
  isFailing?: () => boolean
  isUnconnected?: () => boolean
  isHeld?: () => boolean
  delays?: number[]
  isStoreBroken?: boolean
}

/**
 * Stands for the engine beneath the plugin and for two Lorvel servers: `server`
 * holds the `LO` tasks, `pintahub` the `PH` ones. Answers Claude's calls and the
 * band's own reads from the same tasks, and records the band's reads.
 */
function engine(on: On, server: string, options: EngineOptions = {}) {
  const tasks = world()
  const reads: McpCall[] = []
  /** The titles /rename was run with, as the engine took them. */
  const renames: string[] = []
  /** Every /rename asked of the engine, refused or not. */
  const asked: string[] = []
  /** The questions the band put to the person, in order. */
  const questions: string[] = []
  /** The answers each question offered, in the order the dialog shows them. */
  const offered: string[][] = []
  /** The titles the band asked the desktop app's `set_session_title` for, refused or not. */
  const sets: string[] = []
  /** How many times the desktop app was asked for the session. */
  let sessionReads = 0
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

  // The surfaces the session draws on, by client: the one it started on, none
  // for a -p run.
  const roster = new Map<string, RenderSurface>()
  const drawn = () => [...new Set(roster.values())]
  on('session.start', (_, e) => {
    roster.clear()
    if (e.surface !== null) {
      roster.set(`${e.surface}:default`, e.surface)
    }

    return { cwd: e.cwd }
  })
  on('session.surfaces', () => ({ value: drawn() }))
  // The person leaves a desktop session for another, or comes back to it: the
  // engine takes the client off the roster, or lists it, before it raises these.
  on('session.attach', (_, e) => {
    roster.set(e.clientId, e.surface)

    return { clientId: e.clientId }
  })
  on('session.detach', (_, e) => {
    roster.delete(e.clientId)

    return { clientId: e.clientId }
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    if (options.isStoreBroken) {
      throw new Error('The store is read-only')
    }
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('command.run', (_, e, next) => {
    if (e.command === 'rename') {
      asked.push(e.args)
      if (options.isRenameRefused?.()) {
        // Nothing beneath answers, so the kit refuses the command.
        return next(e)
      }
      renames.push(e.args)
    }

    return { text: '' }
  })
  on('session.state', (_, e) => ({ status: e.status }))
  on('classic.SessionStart', () => ({}))
  on('classic.UserPromptSubmit', () => ({}))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', { tool: 'Skill' }, () => ({ result: { success: true }, text: 'Launching skill' }))
  // The question dialog `$.ui.ask` opens, answered as `answer` says.
  on('tool.call', { tool: 'AskUserQuestion' }, async (_, e) => {
    const asking = (e as unknown as { questions: Array<{ question: string; options: Array<{ label: string }> }> }).questions
    const question = asking[0]?.question ?? ''
    questions.push(question)
    offered.push((asking[0]?.options ?? []).map(option => option.label))
    const reply = await (options.answer?.() ?? 'dismiss')
    if (reply === 'hold') {
      return new Promise<never>(() => undefined)
    }
    if (reply === 'dismiss' || reply === 'stopped') {
      const words =
        reply === 'stopped'
          ? 'the session was stopped and nobody has sent input since'
          : "The user doesn't want to proceed with this tool use. The tool use was rejected"

      return { result: { content: [{ type: 'text', text: words }], isError: true }, text: words, isError: true }
    }

    return { result: { questions: asking, answers: { [question]: reply } }, text: `User has answered your questions: "${question}"="${reply}".` }
  })
  // What draws above the prompt when the band passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const delays = [...(options.delays ?? [])]
  on('mcp.call', async (_, e, next) => {
    // The desktop app's session tools: what it says of this session's title.
    if (e.server === 'ccd_session_mgmt' && e.tool === 'set_session_title') {
      sets.push(String(e.args?.title))
      if (options.isSetRefused?.()) {
        return { value: { content: [{ type: 'text', text: 'Session not found' }], isError: true } }
      }

      return { value: text({ ok: true }) }
    }
    if (e.server === 'ccd_session_mgmt') {
      sessionReads += 1
      const session = options.desktop?.() ?? 'error'
      if (session === 'error') {
        return { value: { content: [{ type: 'text', text: 'No such tool available: get_session' }], isError: true } }
      }
      const label = `"${session.title}"${session.mark}, folder /work/project, last active 2026-12-14 (self)`

      return { value: text({ sessionId: 'local_1', title: session.title, label, cwd: '/work/project' }) }
    }
    reads.push({ server: e.server, tool: e.tool, args: e.args ?? {} })
    if (options.isHeld?.()) {
      return new Promise<never>(() => undefined)
    }
    if (options.isUnconnected?.()) {
      // Nothing beneath answers, so the kit refuses the call, as the engine
      // refuses one to a server that has not connected yet: with its own words,
      // `no implementation for mcp.call`, since a stub cannot give the engine's.
      return next(e)
    }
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
  // status moves the task, create_task adds a task, or refuses one with no title
  // as it would on an expired token.
  on('tool.call', { tool: /^mcp__/ }, (_, e) => {
    const [, name = '', tool = ''] = e.tool.split('__')
    const args = e as unknown as Json
    if (tool === 'create_task') {
      if (typeof args.title !== 'string') {
        return { result: { content: [{ type: 'text', text: 'The token has expired' }], isError: true }, text: 'The token has expired', isError: true }
      }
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
    renames,
    asked,
    questions,
    offered,
    sets,
    sessionReads: () => sessionReads,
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

async function start($: Engine, surface: (typeof SURFACES)[number] | null = 'desktop') {
  await $.session.start({ cwd: '/work/project', surface, isInteractive: surface !== null })
}

/** `/<command> <args>` as the person types it. */
async function typed($: Engine, clock: { settle: () => Promise<void> }, command: string, args: string) {
  await $.command.run({ command, args, ...TYPED })
  await clock.settle()
}

/** A command Claude runs through the Skill tool: in the main conversation unless an agent id is given. */
async function claudeRuns($: Engine, clock: { settle: () => Promise<void> }, skill: string, args: string, agentId?: string) {
  const input = { tool: 'Skill', skill, args, ...(agentId ? { agentId } : {}) }
  await $.tool.call(input as Parameters<Engine['tool']['call']>[0])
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
  // The stub beneath draws `engine` wherever it is asked to: past the band's own
  // lines. The terminal's arrow is left out, as the desktop app draws it: the
  // arrow has tests of its own, surface by surface.
  const texts = (await ui.findAll({ type: 'Text' }))
    .map(one => one.text)
    .filter(one => one !== 'engine' && one !== BRANCH_MARK)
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

  test(`[${server}] a server that answers with an error: the band says why at once, and does not read again by itself`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, isFailing: () => true })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    const failed = await band($)
    expect(failed?.texts).toEqual(['LO-707', 'Couldn’t read the task · Unauthorized: the token was revoked'])

    await clock.advance(30_000)
    expect(reads).toHaveLength(1)
  })

  // LO-717: a first read the engine refuses before the server answers, as while
  // the server still connects as the session opens. The band waits on it and
  // reads again every 2 s, for 30 s from the first refusal.

  test(`[${server}] a first read the engine refuses: the band says it is connecting, and reads again until the server is up`, async ($, on) => {
    let isConnected = false
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => !isConnected })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    const connecting = await band($)
    expect(connecting?.links).toEqual([])
    expect(connecting?.texts).toEqual(['LO-707', `Connecting to ${server}…`])
    expect(reads).toHaveLength(1)

    await clock.advance(4_000)
    const still = await band($)
    expect(still?.texts).toEqual(['LO-707', `Connecting to ${server}…`])
    expect(reads).toHaveLength(3)

    // The server is up by the read at 6 s: no call of Claude's, no end of a turn.
    isConnected = true
    await clock.advance(2_000)
    const read = await band($)
    expect(read?.links).toEqual(LO_704)
    expect(reads.slice(3).map(one => one.args.task_id)).toEqual(['LO-707', 'id-LO-704'])

    await clock.advance(30_000)
    expect(reads).toHaveLength(5)
  })

  test(`[${server}] a server still refused 30 s after the first refusal: the band says why, and stops reading`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => true })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    await clock.advance(28_000)
    const waiting = await band($)
    expect(waiting?.texts).toEqual(['LO-707', `Connecting to ${server}…`])
    expect(reads).toHaveLength(15)

    await clock.advance(2_000)
    const failed = await band($)
    expect(failed?.texts).toEqual(['LO-707', 'Couldn’t read the task · no implementation for mcp.call'])
    expect(reads).toHaveLength(16)

    await clock.advance(30_000)
    expect(reads).toHaveLength(16)
  })

  test(`[${server}] a Lorvel call of Claude's while the band waits on the server reads at once, still saying it connects; the read set for later then does nothing`, async ($, on) => {
    let isConnected = false
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => !isConnected, delays: [50] })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    isConnected = true
    await claudeCalls($, clock, server, 'get_task', { task_id: 'LO-704' })
    const reading = await band($)
    expect(reading?.texts).toEqual(['LO-707', `Connecting to ${server}…`])

    await clock.advance(50)
    const read = await band($)
    expect(read?.links).toEqual(LO_704)
    expect(reads).toHaveLength(3)

    await clock.advance(2_000)
    expect(reads).toHaveLength(3)
  })

  test(`[${server}] while the band waits on the server, the end of a turn reads once and leaves one read set`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => true })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    await clock.advance(1_000)
    await turnEnds($, clock)
    expect(reads).toHaveLength(2)

    // The read set at the start gave way to the one the turn's read set, for 3 s.
    await clock.advance(1_000)
    expect(reads).toHaveLength(2)
    await clock.advance(1_000)
    expect(reads).toHaveLength(3)
    await clock.advance(2_000)
    expect(reads).toHaveLength(4)
  })

  test(`[${server}] the same command again while the band waits on the server: the wait shows and goes on from its start`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => true })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    await clock.advance(20_000)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    const again = await band($)
    expect(again?.texts).toEqual(['LO-707', `Connecting to ${server}…`])

    await clock.advance(10_000)
    const failed = await band($)
    expect(failed?.texts).toEqual(['LO-707', 'Couldn’t read the task · no implementation for mcp.call'])
    const done = reads.length
    await clock.advance(10_000)
    expect(reads).toHaveLength(done)
  })

  test(`[${server}] a session resumed long after the band began to wait starts the wait over`, async ($, on) => {
    let isHeld = false
    const { clock } = engine(on, server, { stored: known, isUnconnected: () => true, isHeld: () => isHeld })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    await clock.advance(10_000)

    // The clock jumps, as across a session closed and resumed. The kit keeps
    // the module's timers, so a read that never answers stands for the ones a
    // reload drops: no read runs on while the clock jumps.
    isHeld = true
    await clock.advance(2_000)
    await clock.set(10 * 60_000)
    isHeld = false
    await start($)
    await clock.advance(2_000)
    const connecting = await band($)
    expect(connecting?.texts).toEqual(['LO-707', `Connecting to ${server}…`])
  })

  test(`[${server}] a session start while the band waits on the server sets its next read again`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known, isUnconnected: () => true })
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')

    // A reload runs session.start again, and drops the module's timers.
    await clock.advance(1_500)
    await start($)
    await clock.settle()

    await clock.advance(500)
    expect(reads).toHaveLength(1)
    await clock.advance(1_500)
    expect(reads).toHaveLength(2)
    const connecting = await band($)
    expect(connecting?.texts).toEqual(['LO-707', `Connecting to ${server}…`])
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

  // LO-715: /lorvel:task-create puts the task it creates on the band, when the
  // band has none or the one on it has closed. The stand-in server names every
  // task created LO-709.

  test(`[${server}] /lorvel:task-create puts the task it creates on an empty band, not a ref its description mentions`, async ($, on) => {
    const { reads, clock } = engine(on, server, { stored: known })
    await start($)

    await typed($, clock, 'lorvel:task-create', 'a copy icon beside LO-12 on the band')
    const waiting = await band($)
    expect(waiting).toBeNull()
    expect(reads).toEqual([])

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon beside the ref', body: '' })

    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
    expect(made?.texts).toContain('To Do')
    expect(reads).toEqual([{ server, tool: 'get_task', args: { task_id: 'LO-709' } }])
  })

  test(`[${server}] Claude running /lorvel:task-create counts in the main conversation, not in a subagent`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)

    await claudeRuns($, clock, 'lorvel:task-create', 'a copy icon', 'a1')
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const none = await band($)
    expect(none).toBeNull()

    await claudeRuns($, clock, 'lorvel:task-create', 'a copy icon')
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
  })

  test(`[${server}] a subagent's create_task leaves the wait to the main conversation's`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-create', 'a copy icon')

    await claudeCalls($, clock, server, 'create_task', { title: 'Something else', body: '' }, 'a1')
    const none = await band($)
    expect(none).toBeNull()

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
  })

  test(`[${server}] the created task takes the place of a task that has closed, and leaves an open one where it is`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-plan', 'LO-12')
    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-12', note: 'Done', status_slug: 'completed' })

    await typed($, clock, 'lorvel:task-create', 'a copy icon')
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const replaced = await band($)
    expect(replaced?.links).toEqual(['LO-709'])

    await typed($, clock, 'lorvel:task-work', 'LO-707')
    await typed($, clock, 'lorvel:task-create', 'a side task')
    await claudeCalls($, clock, server, 'create_task', { title: 'A side task', body: '' })
    const kept = await band($)
    expect(kept?.links).toEqual(LO_704)
  })

  test(`[${server}] a create_task outside a run of /lorvel:task-create leaves the band as it was`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const none = await band($)
    expect(none).toBeNull()

    await typed($, clock, 'lorvel:task-plan', 'LO-12')
    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-12', note: 'Done', status_slug: 'completed' })
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const kept = await band($)
    expect(kept?.links).toEqual(['LO-12'])
  })

  test(`[${server}] a run that has created nothing by the end of its turn still counts the task it creates later`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-create', 'a copy icon')

    await turnEnds($, clock)
    const none = await band($)
    expect(none).toBeNull()

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
  })

  test(`[${server}] another of the band's commands ends the wait, with a ref or without one`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)

    await typed($, clock, 'lorvel:task-create', 'a copy icon')
    await typed($, clock, 'lorvel:task-work', '--plan')
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const none = await band($)
    expect(none).toBeNull()

    await typed($, clock, 'lorvel:task-create', 'a copy icon')
    await typed($, clock, 'lorvel:task-plan', 'LO-12')
    await claudeCalls($, clock, server, 'log_progress', { task_id: 'LO-12', note: 'Done', status_slug: 'completed' })
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const kept = await band($)
    expect(kept?.links).toEqual(['LO-12'])
  })

  test(`[${server}] a create_task that fails leaves the wait to the one that succeeds`, async ($, on) => {
    const { clock } = engine(on, server, { stored: known })
    await start($)
    await typed($, clock, 'lorvel:task-create', 'a copy icon')

    await claudeCalls($, clock, server, 'create_task', { body: '' })
    const none = await band($)
    expect(none).toBeNull()

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })
    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
  })

  test(`[${server}] a server the store cannot keep still has the created task read at once`, async ($, on) => {
    const { reads, store, clock } = engine(on, server, { isStoreBroken: true })
    await start($)
    await typed($, clock, 'lorvel:task-create', 'a copy icon')

    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })

    expect(store.get('server:LO')).toBeUndefined()
    const made = await band($)
    expect(made?.links).toEqual(['LO-709'])
    expect(reads).toEqual([{ server, tool: 'get_task', args: { task_id: 'LO-709' } }])
  })

  test(`[${server}] a task the band has not read yet keeps its place`, async ($, on) => {
    const { reads, clock } = engine(on, server)
    await start($)
    await typed($, clock, 'lorvel:task-work', 'LO-707')
    await typed($, clock, 'lorvel:task-create', 'a copy icon')

    // The first Lorvel call names the server: the band reads its own task.
    await claudeCalls($, clock, server, 'create_task', { title: 'A copy icon', body: '' })

    const kept = await band($)
    expect(kept?.links).toEqual(LO_704)
    expect(reads.map(one => one.args.task_id)).toEqual(['LO-707', 'id-LO-704'])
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

// LO-714: the copy icon beside each ref, on the desktop app alone, and a band
// too narrow for the status label.

/** What the copy icons of a desktop band show: each Button's label and its Svg. */
async function icons($: Engine, columns: number = BAND.props.bodyColumns) {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, bodyColumns: columns } })
  const labels = (await ui.findAll({ type: 'Button' })).map(one => String(one.props.label))
  const sources = (await ui.findAll({ type: 'Svg' })).map(one => String(one.props.source)).filter(one => one !== BRANCH_ICON)
  const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text)
  await ui.unmount()

  return { labels, sources, texts }
}

/** Answers the band's copies as the desktop app would, and keeps what it was asked. */
function clipboard(on: On, answer: UiCopyResult) {
  const copies: Json[] = []
  on('ui.copy', (_, e) => {
    copies.push({ text: e.text, surface: e.surface })

    return { value: answer }
  })

  return copies
}

/** Presses the copy icon of `ref` on a desktop band, as a click does. */
async function pressCopy($: Engine, ref: string) {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.ui.press({ plugin: 'lorvel', surface: 'desktop', key: `copy:${ref}` })
  await ui.unmount()
}

test('the desktop app draws a copy icon beside each ref; the terminal draws none', async ($, on) => {
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  const desktop = await icons($)
  expect(desktop.labels).toEqual(['Copy LO-704', 'Copy LO-707'])
  expect(desktop.sources).toEqual([COPY_ICON, COPY_ICON])

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const buttons = await terminal.findAll({ type: 'Button' })
  const texts = (await terminal.findAll({ type: 'Text' })).map(one => one.text)
  await terminal.unmount()
  expect(buttons).toHaveLength(0)
  expect(texts).toContain('2/4')
})

test('a copy icon copies its bare ref, then shows a tick for a moment', async ($, on) => {
  const copies = clipboard(on, { isCopied: true })
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  await pressCopy($, 'LO-707')
  expect(copies).toEqual([{ text: 'LO-707', surface: 'desktop' }])
  const ticked = await icons($)
  expect(ticked.labels).toEqual(['Copy LO-704', 'Copied LO-707'])
  expect(ticked.sources).toEqual([COPY_ICON, COPIED_ICON])

  await clock.advance(1_499)
  const still = await icons($)
  expect(still.labels).toEqual(['Copy LO-704', 'Copied LO-707'])
  await clock.advance(1)
  const back = await icons($)
  expect(back.labels).toEqual(['Copy LO-704', 'Copy LO-707'])
})

test('a copy that fails says why in place of its icon, a little longer, then the icon is back', async ($, on) => {
  clipboard(on, { isCopied: false, reason: 'no-clipboard' })
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  await pressCopy($, 'LO-704')
  const failed = await icons($)
  expect(failed.labels).toEqual(['Copy LO-707'])
  expect(failed.texts).toContain('Not copied · no-clipboard')
  // The reason takes the place of LO-704's status label on a band where only
  // the icon would leave room for it; LO-707's line keeps its own.
  const narrow = await icons($, 60)
  expect(narrow.texts.filter(one => one === 'In Progress')).toHaveLength(1)

  await clock.advance(3_999)
  const still = await icons($)
  expect(still.texts).toContain('Not copied · no-clipboard')
  await clock.advance(1)
  const back = await icons($)
  expect(back.labels).toEqual(['Copy LO-704', 'Copy LO-707'])
  expect(back.texts).not.toContain('Not copied · no-clipboard')
  const roomy = await icons($, 60)
  expect(roomy.texts.filter(one => one === 'In Progress')).toHaveLength(2)
})

test('a reload takes away an answer still on the icon, whose timer it dropped', async ($, on) => {
  clipboard(on, { isCopied: true })
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await pressCopy($, 'LO-704')
  const ticked = await icons($)
  expect(ticked.labels).toEqual(['Copied LO-704', 'Copy LO-707'])

  await start($)
  const reloaded = await icons($)
  expect(reloaded.labels).toEqual(['Copy LO-704', 'Copy LO-707'])
})

test('a band too narrow for the status label drops it, and keeps the count and +N more', async ($, on) => {
  const { clock, set } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  set('LO-708', 'in_progress')
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  for (const surface of SURFACES) {
    for (const [columns, hasStatus] of [[40, false], [107, true]] as const) {
      const ui = await $.ui.mount({ ...BAND, surface, props: { ...BAND.props, bodyColumns: columns } })
      const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text)
      const links = (await ui.findAll({ type: 'Link' })).map(one => one.children.join(''))
      await ui.unmount()
      expect(links).toEqual(LO_704)
      expect(texts).toContain('2/4')
      expect(texts).toContain('+1 more')
      expect(texts.includes('In Progress')).toBe(hasStatus)
    }
  }
})

test('the status label needs room for the line around it and a title of 16 cells, and for what follows the ref', () => {
  const task = {
    id: 'id-1',
    ref: 'LO-704',
    url: `${BASE}/id-1`,
    title: 'One',
    status: 'in_progress',
    status_def: { slug: 'in_progress', label: 'In Progress' },
  } as const
  // mark 2 + ref 6 + gap 1 + title 16 + gap and label 12 + gap and `2/4` 4
  expect(fitsStatus(task, 0, '2/4', 41, 0)).toBe(true)
  expect(fitsStatus(task, 0, '2/4', 40, 0)).toBe(false)
  expect(fitsStatus(task, 0, '2/4', 43, 2)).toBe(true)
  expect(fitsStatus(task, 0, '2/4', 42, 2)).toBe(false)
  expect(fitsStatus(task, 2, null, 39, 0)).toBe(true)
  expect(fitsStatus(task, 2, null, 38, 0)).toBe(false)
})

// LO-716: an arrow opens the second line, to say it is a subtask of the task
// above — a drawing in the desktop app, `↳` in the terminal — in the cells the
// line was indented by.

/** Every Text, and every Svg with what it says, of the band on `surface`. */
async function drawn($: Engine, surface: (typeof SURFACES)[number]) {
  const ui = await $.ui.mount({ ...BAND, surface })
  const texts = await ui.findAll({ type: 'Text' })
  const svgs = await ui.findAll({ type: 'Svg' })
  await ui.unmount()

  return {
    texts: texts.map(one => one.text).filter(one => one !== 'engine'),
    dim: texts.filter(one => one.props.dimColor === true).map(one => one.text),
    svgs: svgs.map(one => ({ source: String(one.props.source), alt: String(one.props.alt) })),
  }
}

test('the second line opens with an arrow: drawn in the desktop app, ↳ in the terminal', async ($, on) => {
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  const terminal = await drawn($, 'terminal')
  expect(terminal.texts.filter(one => one === BRANCH_MARK)).toHaveLength(1)
  const arrow = terminal.texts.indexOf(BRANCH_MARK)
  // After the first line, whose count ends it, and right before the second line's mark.
  expect(arrow).toBeGreaterThan(terminal.texts.indexOf('2/4'))
  expect(terminal.texts[arrow + 1]).toBe(STATUS_MARK.in_progress)
  expect(terminal.dim).toContain(BRANCH_MARK)
  expect(terminal.svgs).toEqual([])

  const desktop = await drawn($, 'desktop')
  expect(desktop.texts).not.toContain(BRANCH_MARK)
  expect(desktop.svgs.filter(one => one.source === BRANCH_ICON)).toEqual([{ source: BRANCH_ICON, alt: 'Subtask of LO-704' }])
  // Line by line: the first line's copy icon, then the arrow, then the second line's.
  expect(desktop.svgs.map(one => one.source)).toEqual([COPY_ICON, BRANCH_ICON, COPY_ICON])
})

// LO-730: the mark and the status label of a line take one colour per status
// category, as the webapp's: to do grey, in progress blue, completed green,
// dropped red. The keys are written out, not read from STATUS_TONE, so that a
// change to it shows here.

test('the mark and the status label of each line take the colour of their status category', async ($, on) => {
  const { clock, set } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  const cases = [
    ['todo', '○', 'To Do', 'inactive'],
    ['in_progress', '◐', 'In Progress', 'ide'],
    ['completed', '●', 'Completed', 'success'],
    ['dropped', '⊘', 'Dropped', 'error'],
  ] as const

  for (const [slug, mark, label, color] of cases) {
    set('LO-704', slug)
    await typed($, clock, 'lorvel:task-work', 'LO-704')

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })
      const texts = await ui.findAll({ type: 'Text' })
      await ui.unmount()
      const colorsOf = (text: string) => texts.filter(one => one.text === text).map(one => one.props.color)
      // LO-704 on the first line, then LO-707, in progress, on the second.
      const first = slug === 'in_progress' ? [color, 'ide'] : [color]
      expect(colorsOf(mark)).toEqual(first)
      expect(colorsOf(label)).toEqual(first)
      if (slug !== 'in_progress') {
        expect(colorsOf('◐')).toEqual(['ide'])
        expect(colorsOf('In Progress')).toEqual(['ide'])
      }
    }
  }
})

test('no subtask in progress, no second line and no arrow', async ($, on) => {
  const { clock, set } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  set('LO-707', 'completed')
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-704')

  for (const surface of SURFACES) {
    const shown = await drawn($, surface)
    expect(shown.texts).toContain('3/4')
    expect(shown.texts).not.toContain(BRANCH_MARK)
    expect(shown.svgs.map(one => one.source)).not.toContain(BRANCH_ICON)
  }
})

test('the arrow takes the indent: the second line keeps its status label down to the same width as before', async ($, on) => {
  const { clock } = engine(on, 'brainee', { stored: { 'server:LO': 'brainee' } })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')

  // The second line needs arrow and gap 2 + mark 2 + `LO-707` and gap 7 +
  // title 16 + gap and label 12 = 39 cells; the first, with `2/4`, needs 41.
  for (const [columns, labels] of [[39, 1], [38, 0]] as const) {
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: columns } })
    const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text)
    await ui.unmount()
    expect(texts).toContain(BRANCH_MARK)
    expect(texts.filter(one => one === 'In Progress')).toHaveLength(labels)
  }
})

// LO-728: the session takes the band's top-level task for its title once the
// session falls idle. LO-729: a title the person or Claude set changes only
// once the person says yes to the band's question, asked once for each task.

const KNOWN = { 'server:LO': 'brainee' }
const LO_704_TITLE = 'LO-704 · Band above the prompt'
const LO_12_TITLE = 'LO-12 · Fix the login form'

/** A prompt the person sends, as the classic hook sees it: with the session's title, when it has one. */
async function prompted($: Engine, clock: { settle: () => Promise<void> }, title?: string) {
  await $.classic.UserPromptSubmit({ prompt: 'Go on', ...(title === undefined ? {} : { session_title: title }) })
  await clock.settle()
}

/** The session falls idle, and the timers that sets run. */
async function idles($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.state({ status: 'idle' })
  await clock.settle()
}

/** A turn starts. */
async function works($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.state({ status: 'busy' })
  await clock.settle()
}

/** The person leaves the desktop session for another: the app takes its client away. */
async function leaves($: Engine, clock: { settle: () => Promise<void> }, clientId = 'desktop:default') {
  await $.session.detach({ surface: 'desktop', clientId, reason: 'detach' })
  await clock.settle()
}

/** The person comes back to the desktop session. */
async function returns($: Engine, clock: { settle: () => Promise<void> }, clientId = 'desktop:default') {
  await $.session.attach({ surface: 'desktop', clientId })
  await clock.settle()
}

test('a title is the ref and the task title, cut at a space to sixty characters', () => {
  expect(titleFor({ ref: 'LO-12', title: 'Fix the login form' })).toBe(LO_12_TITLE)
  expect(titleFor({ ref: 'LO-12', title: '  Fix\n the   login\tform ' })).toBe(LO_12_TITLE)

  const vietnamese = 'Plugin lorvel đặt title phiên Claude Code theo task Lorvel top-level đang làm'
  const cut = titleFor({ ref: 'LO-728', title: vietnamese })
  expect(cut).toBe('LO-728 · Plugin lorvel đặt title phiên Claude Code theo…')
  // Counted by character, whichever way the accents are written.
  expect(titleFor({ ref: 'LO-728', title: vietnamese.normalize('NFD') })).toBe(cut)

  const fits = `LO-1 · ${'a'.repeat(TITLE_MAX - 7)}`
  expect(titleFor({ ref: 'LO-1', title: 'a'.repeat(TITLE_MAX - 7) })).toBe(fits)
  // A word longer than the room is cut within it.
  expect(titleFor({ ref: 'LO-1', title: 'x'.repeat(80) })).toBe(`LO-1 · ${'x'.repeat(TITLE_MAX - 8)}…`)
  // A cut that falls on a space keeps the whole word before it.
  const word = 'y'.repeat(TITLE_MAX - 8)
  expect(titleFor({ ref: 'LO-1', title: `${word} and more` })).toBe(`LO-1 · ${word}…`)
  // A task with no title is its bare ref, which still has the band's shape.
  expect(titleFor({ ref: 'LO-1', title: '  ' })).toBe('LO-1')
  expect(isBandTitle('LO-1')).toBe(true)
  expect(isBandTitle(LO_12_TITLE)).toBe(true)
  expect(isBandTitle('LO-1: notes')).toBe(false)
})

test('which titles the band changes, how, and which it asks about first', () => {
  const want = LO_12_TITLE
  const none = { want, where: 'terminal', isViewed: true, seen: null, own: null, mine: null, declined: null, desktop: null } as const
  const choose = (facts: Partial<TitleFacts>) => titleChoice({ ...none, ...facts })
  const free = (route: 'rename' | 'set') => ({ kind: 'change', route, ask: false })
  const ask = (route: 'rename' | 'set') => ({ kind: 'change', route, ask: true })
  const app = (title: string, source: 'auto' | 'agent' | 'user' | 'none' | null) => ({ where: 'desktop', desktop: { title, source } }) as const

  // Nowhere to draw, as a -p run: nothing changes.
  expect(choose({ where: null })).toEqual({ kind: 'leave' })
  // The terminal: none, the band's own and the band's shape are free; anything else is asked.
  expect(choose({})).toEqual(free('rename'))
  expect(choose({ seen: want })).toEqual({ kind: 'keep' })
  expect(choose({ seen: LO_704_TITLE, own: LO_704_TITLE })).toEqual(free('rename'))
  expect(choose({ seen: 'LO-9 · resumed' })).toEqual(free('rename'))
  expect(choose({ seen: 'My own name' })).toEqual(ask('rename'))
  expect(choose({ seen: 'LO-1 · my notes', mine: 'LO-1 · my notes' })).toEqual(ask('rename'))
  expect(choose({ seen: 'My own name', declined: want })).toEqual({ kind: 'leave' })
  expect(choose({ seen: 'My own name', declined: LO_704_TITLE })).toEqual(ask('rename'))
  // The desktop app: its own title and one it cannot place go by /rename, unasked.
  expect(choose(app('Fix a bug', 'auto'))).toEqual(free('rename'))
  expect(choose(app('', 'none'))).toEqual(free('rename'))
  expect(choose(app('Whatever', null))).toEqual(free('rename'))
  expect(choose({ where: 'desktop', seen: 'Mine' })).toEqual(free('rename'))
  expect(choose({ ...app('My notes', 'auto'), mine: 'My notes' })).toEqual(ask('rename'))
  // The person's and another agent's go by set_session_title, asked; the band's own, unasked.
  expect(choose(app('Mine', 'user'))).toEqual(ask('set'))
  expect(choose(app('Claude named it', 'agent'))).toEqual(ask('set'))
  expect(choose(app(LO_704_TITLE, 'agent'))).toEqual(free('set'))
  expect(choose({ ...app(LO_704_TITLE, 'user'), own: LO_704_TITLE })).toEqual(free('set'))
  expect(choose(app('LO-1 · my notes', 'user'))).toEqual(ask('set'))
  expect(choose({ ...app('Mine', 'user'), declined: want })).toEqual({ kind: 'leave' })
  expect(choose(app(want, 'user'))).toEqual({ kind: 'keep' })
  // A desktop session nobody views: what goes unasked still changes; nothing is asked.
  const away = (title: string, source: 'auto' | 'agent' | 'user' | 'none' | null) => ({ ...app(title, source), isViewed: false }) as const
  expect(choose(away('Fix a bug', 'auto'))).toEqual(free('rename'))
  expect(choose(away('', 'none'))).toEqual(free('rename'))
  expect(choose(away('Whatever', null))).toEqual(free('rename'))
  expect(choose(away(LO_704_TITLE, 'agent'))).toEqual(free('set'))
  expect(choose({ ...away(LO_704_TITLE, 'user'), own: LO_704_TITLE })).toEqual(free('set'))
  expect(choose(away('Mine', 'user'))).toEqual({ kind: 'leave' })
  expect(choose(away('Claude named it', 'agent'))).toEqual({ kind: 'leave' })
  expect(choose({ ...away('My notes', 'auto'), mine: 'My notes' })).toEqual({ kind: 'leave' })
  expect(choose(away(want, 'user'))).toEqual({ kind: 'keep' })
})

test('the desktop app says who set a title in the label its get_session answers with', () => {
  const answer = (title: string, label: string) => JSON.stringify({ sessionId: 'local_1', title, label })
  const sourceIn = (text: string) => sessionIn(text)?.source

  expect(sourceIn(answer('Fix a bug', '"Fix a bug" (auto-generated title), folder /w, last active 2026-12-14 (self)'))).toBe('auto')
  expect(sourceIn(answer('Named', '"Named" (title set by an agent), folder /w, last active 2026-12-14 (self)'))).toBe('agent')
  expect(sourceIn(answer('Mine', '"Mine", folder /w, last active 2026-12-14 (self)'))).toBe('user')
  expect(sourceIn(answer('', '"", folder /w, last active 2026-12-14 (self)'))).toBe('none')
  expect(sourceIn(answer('Mine', 'Mine in /w'))).toBeNull()
  // A quote in the title, written escaped in the label.
  expect(sourceIn(answer('Fix "login"', '"Fix \\"login\\"", folder /w, last active 2026-12-14 (self)'))).toBe('user')
  expect(sourceIn(answer('Fix "login"', '"Fix \\"login\\"" (auto-generated title), folder /w, last active 2026-12-14 (self)'))).toBe('auto')
  expect(sessionIn(answer('Mine', '"Mine", folder /w, last active 2026-12-14 (self)'))?.title).toBe('Mine')
  expect(sessionIn('No such tool available: get_session')).toBeNull()
})

test('an idle session takes the top-level task on the band for its title, once', async ($, on) => {
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, 'terminal')
  await idles($, clock)
  expect(renames).toEqual([])

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await prompted($, clock)
  await idles($, clock)
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
})

test('a command naming another task moves a title the band set', async ($, on) => {
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, 'terminal')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await prompted($, clock, LO_704_TITLE)
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE, LO_12_TITLE])
})

/** The question the band puts to the person, as they read it. */
const asks = (from: string, to: string) => `Rename this session from "${from}" to "${to}"?`

test('in the terminal, a title the person set changes only once they say yes, and a no is asked once a task', async ($, on) => {
  let reply = 'Keep current title'
  const { renames, questions, offered, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => reply })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  await idles($, clock)
  expect(questions).toEqual([asks('My own name', LO_704_TITLE)])
  // Keeping comes first: a key pressed as the question shows keeps the title.
  expect(offered).toEqual([['Keep current title', 'Rename']])
  expect(renames).toEqual([])

  reply = 'Rename'
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)

  expect(questions).toEqual([asks('My own name', LO_704_TITLE), asks('My own name', LO_12_TITLE)])
  expect(renames).toEqual([LO_12_TITLE])
})

test('words typed under Other, or the question closed, count as a no', async ($, on) => {
  // The desktop app's question has no other way out than an answer (app 2.1.345): Esc does not close it.
  let reply = 'bấm esc không tự thoát box này'
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => reply })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  await idles($, clock)
  expect(questions).toHaveLength(1)

  reply = 'dismiss'
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  await idles($, clock)

  expect(questions).toHaveLength(2)
  expect(renames).toEqual([])
})

test('a question the engine refuses after a stopped turn is asked again at the next idle', async ($, on) => {
  const replies = ['stopped', 'Rename']
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => replies.shift() ?? 'dismiss' })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  expect(renames).toEqual([])

  await idles($, clock)

  expect(questions).toHaveLength(2)
  expect(renames).toEqual([LO_704_TITLE])
})

test('a yes the band has moved on from sets nothing, and one question waits for the one before', async ($, on) => {
  let answer: (reply: string) => void = () => undefined
  const first = new Promise<string>(resolve => {
    answer = resolve
  })
  const replies: Array<string | Promise<string>> = [first, 'Rename']
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => replies.shift() ?? 'dismiss' })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  expect(questions).toEqual([asks('My own name', LO_704_TITLE)])

  answer('Rename')
  await clock.settle()
  expect(renames).toEqual([])

  await idles($, clock)

  expect(questions).toEqual([asks('My own name', LO_704_TITLE), asks('My own name', LO_12_TITLE)])
  expect(renames).toEqual([LO_12_TITLE])
})

test('a yes is not asked again when the engine refuses the rename it allowed', async ($, on) => {
  const refusals = [true]
  const { renames, questions, clock } = engine(on, 'brainee', {
    stored: KNOWN,
    answer: () => 'Rename',
    isRenameRefused: () => refusals.shift() ?? false,
  })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  expect(renames).toEqual([])

  await idles($, clock)

  expect(questions).toHaveLength(1)
  expect(renames).toEqual([LO_704_TITLE])
})

test('a yes holds only for the change it was given for: a title the person gives later is asked about again', async ($, on) => {
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => 'Rename' })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  expect(renames).toEqual([LO_704_TITLE, LO_12_TITLE])

  await typed($, clock, 'rename', 'Notes')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(questions).toEqual([asks('My own name', LO_704_TITLE), asks('Notes', LO_704_TITLE)])
  expect(renames).toEqual([LO_704_TITLE, LO_12_TITLE, 'Notes', LO_704_TITLE])
})

test('a task the person said no to takes the title once the title is the band\'s again', async ($, on) => {
  const replies = ['Keep current title', 'Rename']
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => replies.shift() ?? 'dismiss' })
  await start($, 'terminal')
  await prompted($, clock, 'My own name')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  expect(renames).toEqual([LO_12_TITLE])

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(questions).toHaveLength(2)
  expect(renames).toEqual([LO_12_TITLE, LO_704_TITLE])
})

test('in the terminal, after the person renames the session the band asks before renaming it again', async ($, on) => {
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, answer: () => 'Rename' })
  await start($, 'terminal')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  // No prompt comes between: the person's /rename alone tells the band.
  await typed($, clock, 'rename', 'Mine')
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)

  expect(questions).toEqual([asks('Mine', LO_12_TITLE)])
  expect(renames).toEqual([LO_704_TITLE, 'Mine', LO_12_TITLE])
})

test('a session resumed with a title the band set takes the next task for its title', async ($, on) => {
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, 'terminal')
  await $.classic.SessionStart({ source: 'resume', session_title: LO_12_TITLE })

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
})

test('a task /lorvel:task-create makes while the band holds an open task leaves the title', async ($, on) => {
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, 'terminal')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  await typed($, clock, 'lorvel:task-create', 'a copy icon')
  await claudeCalls($, clock, 'brainee', 'create_task', { title: 'A copy icon', body: '' })
  await prompted($, clock, LO_704_TITLE)
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
})

test('in the desktop app, the band replaces a title the app set, and asks before one the person or Claude set', async ($, on) => {
  let session = { title: 'Fix a bug', mark: ' (auto-generated title)' }
  const { renames, sets, questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => session })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  expect(renames).toEqual([LO_704_TITLE])
  expect(questions).toEqual([])

  session = { title: 'Mine', mark: '' }
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  // The person said no for LO-12: Claude naming the session since brings no new question.
  session = { title: 'Claude named it', mark: ' (title set by an agent)' }
  await idles($, clock)

  expect(questions).toEqual([asks('Mine', LO_12_TITLE)])
  expect(renames).toEqual([LO_704_TITLE])
  expect(sets).toEqual([])
})

test('in the desktop app, a title Claude set is asked about, as one the person set', async ($, on) => {
  const { sets, questions, clock } = engine(on, 'brainee', {
    stored: KNOWN,
    desktop: () => ({ title: 'Claude named it', mark: ' (title set by an agent)' }),
    answer: () => 'Rename',
  })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(questions).toEqual([asks('Claude named it', LO_704_TITLE)])
  expect(sets).toEqual([LO_704_TITLE])
})

test('in the desktop app, a yes sets the title through the app, which counts it as the band\'s from then on', async ($, on) => {
  let session = { title: 'Mine', mark: '' }
  const { renames, sets, questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => session, answer: () => 'Rename' })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  expect(questions).toEqual([asks('Mine', LO_704_TITLE)])
  expect(sets).toEqual([LO_704_TITLE])

  // The app marks a title set_session_title gave as an agent's.
  session = { title: LO_704_TITLE, mark: ' (title set by an agent)' }
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)

  expect(questions).toHaveLength(1)
  expect(sets).toEqual([LO_704_TITLE, LO_12_TITLE])
  expect(renames).toEqual([])
})

test('in the desktop app, a resumed session\'s title of the band\'s shape, marked as an agent\'s, is set without asking', async ($, on) => {
  const { sets, questions, clock } = engine(on, 'brainee', {
    stored: KNOWN,
    desktop: () => ({ title: LO_12_TITLE, mark: ' (title set by an agent)' }),
  })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(questions).toEqual([])
  expect(sets).toEqual([LO_704_TITLE])
})

test('in the desktop app, a title the app cannot say who set is replaced all the same', async ($, on) => {
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => 'error' })
  await start($)
  await prompted($, clock, 'Mine')

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
})

test('in the terminal, a title the person gave with /rename is asked about even in the band\'s shape', async ($, on) => {
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, 'terminal')
  await typed($, clock, 'rename', 'LO-1 · my notes')

  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await prompted($, clock, 'LO-1 · my notes')
  await idles($, clock)

  expect(questions).toEqual([asks('LO-1 · my notes', LO_704_TITLE)])
  expect(renames).toEqual(['LO-1 · my notes'])
})

test('in the desktop app, a title the person gave with /rename is asked about, though the app counts it as its own', async ($, on) => {
  let session = { title: 'Fix a bug', mark: ' (auto-generated title)' }
  const { renames, questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => session })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  await typed($, clock, 'rename', 'My notes')
  session = { title: 'My notes', mark: ' (auto-generated title)' }
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)

  expect(questions).toEqual([asks('My notes', LO_12_TITLE)])
  expect(renames).toEqual([LO_704_TITLE, 'My notes'])
})

test('in the desktop app, a title that is the band\'s already is not set again, and one the person kept is asked about once', async ($, on) => {
  let session = { title: LO_704_TITLE, mark: ' (auto-generated title)' }
  const { renames, questions, clock, sessionReads } = engine(on, 'brainee', { stored: KNOWN, desktop: () => session })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  await idles($, clock)
  expect(renames).toEqual([])
  expect(sessionReads()).toBe(1)

  session = { title: 'Mine', mark: '' }
  await typed($, clock, 'lorvel:task-plan', 'LO-12')
  await idles($, clock)
  await idles($, clock)

  expect(questions).toEqual([asks('Mine', LO_12_TITLE)])
  expect(renames).toEqual([])
  expect(sessionReads()).toBe(2)
})

test('a session that draws nowhere, as a -p run, keeps its title', async ($, on) => {
  const { asked, questions, sets, clock } = engine(on, 'brainee', { stored: KNOWN })
  await start($, null)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)

  expect(asked).toEqual([])
  expect(questions).toEqual([])
  expect(sets).toEqual([])
})

test('in the desktop app, a session the person left for another still takes the task for a title the app set', async ($, on) => {
  const { renames, questions, clock } = engine(on, 'brainee', {
    stored: KNOWN,
    desktop: () => ({ title: 'Fix a bug', mark: ' (auto-generated title)' }),
  })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await works($, clock)
  await leaves($, clock)
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
  expect(questions).toEqual([])
})

test('in the desktop app, a title the person set is asked about when they come back to the session, not while they are away', async ($, on) => {
  const { sets, questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => ({ title: 'Mine', mark: '' }), answer: () => 'Rename' })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await works($, clock)
  await leaves($, clock)
  await idles($, clock)
  expect(questions).toEqual([])

  await returns($, clock)
  expect(questions).toEqual([asks('Mine', LO_704_TITLE)])
  expect(sets).toEqual([LO_704_TITLE])

  // Coming back again, once the title is the band's, asks nothing more.
  await leaves($, clock)
  await returns($, clock)
  expect(questions).toHaveLength(1)
})

test('a desktop session the person comes back to while it works asks at its next idle, once', async ($, on) => {
  const { questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => ({ title: 'Mine', mark: '' }) })
  await start($)
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await works($, clock)
  await leaves($, clock)
  await returns($, clock)
  expect(questions).toEqual([])

  await idles($, clock)
  expect(questions).toEqual([asks('Mine', LO_704_TITLE)])

  // The question closed is a no: later idles and returns ask nothing more.
  await idles($, clock)
  await leaves($, clock)
  await returns($, clock)
  expect(questions).toHaveLength(1)
})

test('a desktop session still drawn in another window counts as viewed: its question is asked at idle', async ($, on) => {
  const { questions, clock } = engine(on, 'brainee', { stored: KNOWN, desktop: () => ({ title: 'Mine', mark: '' }) })
  await start($)
  await returns($, clock, 'desktop-2')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await works($, clock)
  await leaves($, clock)
  await idles($, clock)

  expect(questions).toEqual([asks('Mine', LO_704_TITLE)])
})

test('a /rename the engine keeps refusing is asked three times, then no more', async ($, on) => {
  const { asked, renames, clock } = engine(on, 'brainee', { stored: KNOWN, isRenameRefused: () => true })
  await start($, 'terminal')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  for (let idle = 0; idle < 5; idle += 1) {
    await idles($, clock)
  }

  expect(asked).toEqual([LO_704_TITLE, LO_704_TITLE, LO_704_TITLE])
  expect(renames).toEqual([])
})

test('the engine refusing a command because the person stopped a turn is told from a refusal of the command', () => {
  // As the engine words it, measured on 2.1.341.
  const stopped = new Error('HooksError: lorvel: $.command.run: the session was stopped and nobody has sent input since')
  expect(isStopped(stopped)).toBe(true)
  expect(isStopped(new Error('no implementation for command.run'))).toBe(false)
  expect(isStopped('the session was stopped')).toBe(true)
})

test('a /rename the engine refuses is tried again at the next idle', async ($, on) => {
  let isRefused = true
  const { renames, clock } = engine(on, 'brainee', { stored: KNOWN, isRenameRefused: () => isRefused })
  await start($, 'terminal')
  await typed($, clock, 'lorvel:task-work', 'LO-707')
  await idles($, clock)
  expect(renames).toEqual([])

  isRefused = false
  await idles($, clock)

  expect(renames).toEqual([LO_704_TITLE])
})
