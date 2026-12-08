import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { isGitCommit, isGitPush } from './run'
import { ago, gist } from './ui/parts'

// LO-695: the panel on Lorvel's answers. It learns the server from the model's
// Lorvel calls and uses their answers as its data, reads the rest through
// $.mcp.call, and follows the task a command names, or else the last task a
// call named. Every server-dependent case runs under two server names.

const SURFACES = ['terminal', 'desktop'] as const
const SERVERS = ['brainee', 'f3be56c4-b438-42ff-b293-467684c7add4'] as const
const ROOT = '/work/project'
const BASE = 'https://app.lorvel.ai/p/demo/tasks'

type Json = Record<string, unknown>

/** A command as a person types it at the prompt. */
const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as const
type McpCall = { server: string; tool: string; args: Json }

function row(ref: string, title: string, status: string, label: string, parent: string | null, done = 0, total = 0): Json {
  return {
    id: `id-${ref}`,
    parent_id: parent,
    title,
    status,
    status_def: { slug: status, label },
    priority: 'none',
    assignee_id: null,
    last_activity_at: '2026-12-08T02:00:00.000Z',
    rollup: { completed: done, total },
    ref,
    url: `${BASE}/id-${ref}`,
  }
}

function sub(ref: string, title: string, status: string, label: string, position: number): Json {
  return { ...row(ref, title, status, label, 'id-LO-693'), position }
}

// The array order is the order the subtasks are worked in: neither the refs'
// order nor the positions', so a panel that sorts by either draws it wrong.
const PARENT: Json = {
  ...row('LO-693', 'Task panel in Claude Code', 'in_progress', 'In Progress', null, 1, 3),
  body: '## Why',
  plan: '## Steps',
  progress_log_total: 2,
  progress_log: [
    { id: 'e1', note: 'Started', created_at: '2026-12-07T17:06:01.000Z' },
    { id: 'e2', note: 'Split into three slices\nThe rest of the note', created_at: '2026-12-08T02:12:00.000Z' },
  ],
  subtasks: [
    sub('LO-696', 'Buttons that run commands', 'todo', 'To Do', 1),
    sub('LO-694', 'Prototype on fake data', 'completed', 'Completed', 3),
    sub('LO-695', 'Real data and the current task', 'in_progress', 'In Progress', 2),
  ],
}
const SLICE: Json = {
  ...row('LO-695', 'Real data and the current task', 'in_progress', 'In Progress', 'id-LO-693'),
  plan: null,
  progress_log: [],
  subtasks: [],
}
const LEAF: Json = { ...row('LO-12', 'Fix the login form', 'todo', 'To Do', null), plan: null, progress_log: [], subtasks: [] }
const CLOSED: Json = { ...row('LO-30', 'An old fix', 'completed', 'Completed', null), plan: '## Steps', progress_log: [], subtasks: [] }
// Closed, with one subtask still open: its row still offers Work.
const CLOSED_PARENT: Json = {
  ...row('LO-40', 'A closed epic', 'completed', 'Completed', null, 0, 1),
  plan: null,
  progress_log: [],
  subtasks: [{ ...row('LO-41', 'A slice left open', 'todo', 'To Do', 'id-LO-40'), position: 1 }],
}
const TASKS: Record<string, Json> = { 'LO-693': PARENT, 'LO-695': SLICE, 'LO-12': LEAF, 'LO-30': CLOSED, 'LO-40': CLOSED_PARENT }

/** What `get_task` answers for a ref, and what the panel's own reads get. */
function getTask(ref: string): Json | undefined {
  return TASKS[ref.toUpperCase()] ?? Object.values(TASKS).find(task => task.id === ref)
}

function page(items: Json[]): Json {
  return { items, nextCursor: null, hasMore: false, total: items.length, returned: items.length }
}

const PAGES: Record<string, Json> = {
  in_progress: page([row('LO-693', 'Task panel in Claude Code', 'in_progress', 'In Progress', null, 1, 3), row('LO-560', 'A subtask elsewhere', 'in_progress', 'In Progress', 'id-LO-300')]),
  todo: page([row('LO-12', 'Fix the login form', 'todo', 'To Do', null)]),
}

const PANE = {
  plugin: 'lorvel',
  component: 'Pane',
  requestId: 'lorvel-task-panel',
  props: {
    title: 'Lorvel',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const BAND = {
  plugin: 'lorvel',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 3,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const

function text(value: unknown): { content: { type: string; text: string }[]; isError: boolean } {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }], isError: false }
}

/** Where the plugin is installed, as `$.process.hookEnv()` names it. */
const PLUGIN_ROOT = '/plugins/lorvel'

type LoaderAnswer = { exitCode: number; stdout: string } | 'throw'

type EngineOptions = {
  stored?: Record<string, unknown>
  isFailing?: boolean
  gate?: Promise<void>
  /** What the lorvel loader prints; by default, that the folder has no customisation. */
  loader?: LoaderAnswer
  env?: Record<string, string>
  /** Holds every lorvel command in the session's queue until the test lets it run. */
  commandGate?: Promise<void>
  /** Refuses every lorvel command: `$.command.run` rejects. */
  isRefusing?: boolean
  /** How the person answers each question asked of them, in turn: a label, or `dismiss` to close the dialog. */
  answers?: string[]
  /** Holds every question until the test lets the person answer. */
  askGate?: Promise<void>
}

/** A project's status defs, as log_progress lands a task on them. */
const DEFS: Record<string, { status: string; label: string }> = {
  todo: { status: 'todo', label: 'To Do' },
  in_progress: { status: 'in_progress', label: 'In Progress' },
  ready_for_production: { status: 'in_progress', label: 'Ready for Production' },
  completed: { status: 'completed', label: 'Completed' },
  dropped: { status: 'dropped', label: 'Dropped' },
}

/** A task row as a log_progress with `status` or `status_slug` leaves it. */
function moved(taskRow: Json, args: Json): Json {
  const slug = typeof args.status_slug === 'string' ? args.status_slug : typeof args.status === 'string' ? args.status : null
  const def = slug === null ? undefined : DEFS[slug]

  return def === undefined || slug === null ? taskRow : { ...taskRow, status: def.status, status_def: { slug, label: def.label } }
}

/**
 * Stands for the engine beneath the plugin and for the Lorvel servers: answers
 * the model's MCP calls and the panel's own, and collects what the panel read,
 * which lorvel commands it ran, and how it ran the loader.
 */
function engine(on: On, options: EngineOptions = {}) {
  const reads: McpCall[] = []
  const sentCommands: string[] = []
  /** The Bash commands that ran, and the questions asked of the person. */
  const ran: string[] = []
  const asks: string[] = []
  const answers = [...(options.answers ?? [])]
  const loaderRuns: { argv: readonly string[]; stdin: string | undefined }[] = []
  const clock = mock.clock(on)
  const store = new Map<string, unknown>(Object.entries(options.stored ?? {}))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: ROOT }))
  on('command.register', () => ({ value: { command: 'lorvel-panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.run', async (_, e, next) => {
    if (e.command.startsWith('lorvel:')) {
      sentCommands.push(`${e.command} ${e.args}`)
      // Nothing beneath answers: the run rejects, as an unknown command does.
      if (options.isRefusing) {
        return next(e)
      }
      if (options.commandGate) {
        await options.commandGate
      }
    }

    return { text: '' }
  })
  on('session.state', (_, e) => ({ status: e.status }))
  on('process.hookEnv', () => ({ value: options.env ?? { CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT } }))
  on('process.run', (_, e) => {
    loaderRuns.push({ argv: e.argv, stdin: e.init?.stdin })
    const answer = options.loader ?? { exitCode: 0, stdout: 'No customisation from .lorvel/ for this command.\n' }
    if (answer === 'throw') {
      throw new Error('spawn ENOENT')
    }

    return { value: { ...answer, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('mcp.call', async (_, e) => {
    reads.push({ server: e.server, tool: e.tool, args: e.args })
    // Holds the panel's first read until the test lets it answer.
    if (options.gate && reads.length === 1) {
      await options.gate
    }
    if (options.isFailing) {
      return { value: { content: [{ type: 'text', text: 'Unauthorized: the token was revoked' }], isError: true } }
    }
    if (e.tool === 'list_tasks') {
      return { value: text(PAGES[String(e.args.status)] ?? page([])) }
    }
    const task = getTask(String(e.args.task_id))

    return { value: task ? text(task) : { content: [{ type: 'text', text: 'Task not found' }], isError: true } }
  })
  on('tool.call', { tool: 'Skill' }, () => ({ result: { success: true }, text: 'Launching skill' }))
  on('tool.call', { tool: 'Bash' }, (_, e) => {
    ran.push(e.command)

    return { result: { stdout: '', stderr: '', interrupted: false }, text: '' }
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: {}, text: 'The file has been updated.' }))
  // The person at the AskUserQuestion dialog, which $.ui.ask opens too.
  on('tool.call', { tool: 'AskUserQuestion' }, async (_, e) => {
    const question = e.questions[0]?.question ?? ''
    asks.push(question)
    if (options.askGate) {
      await options.askGate
    }
    const answer = answers.shift() ?? 'dismiss'
    if (answer === 'dismiss') {
      throw new Error('The person closed the dialog')
    }

    return { result: { questions: e.questions, answers: { [question]: answer } }, text: answer }
  })
  // The model's MCP calls, as their servers answer them.
  on('tool.call', { tool: /^mcp__/ }, (_, e) => {
    const name = e.tool.split('__').pop()
    const args = e as unknown as Json
    if (e.tool.startsWith('mcp__other__')) {
      return { result: text({ id: 7, title: 'An issue in another tracker' }), text: '{"id": 7, "title": "An issue in another tracker"}' }
    }
    const task = getTask(String(args.task_id))
    if (task === undefined) {
      return { result: { content: [{ type: 'text', text: 'Task not found' }], isError: true }, text: 'Task not found', isError: true }
    }
    const { body: _body, plan: _plan, subtasks: _subtasks, progress_log: _log, ...taskRow } = task
    const answer =
      name === 'log_progress'
        ? { task: moved(taskRow, args), entry: { id: 'e9' }, status_changed: args.status !== undefined || args.status_slug !== undefined }
        : name === 'update_task'
          ? 'plan' in args
            ? { ...taskRow, plan: args.plan }
            : taskRow
          : task

    return { result: text(answer), text: JSON.stringify(answer, null, 2) }
  })

  return { reads, sentCommands, loaderRuns, clock, store, ran, asks }
}

async function start($: Engine) {
  await $.session.start({ cwd: ROOT, surface: 'desktop', isInteractive: true })
}

/** A model's call to a Lorvel tool, on the main loop unless an agent id is given. */
async function modelCalls($: Engine, server: string, tool: string, args: Json, agentId?: string) {
  const input = { tool: `mcp__${server}__${tool}`, ...args, ...(agentId ? { agentId } : {}) }
  await $.tool.call(input as Parameters<Engine['tool']['call']>[0])
}

async function panelCommand($: Engine, args: string, clock: { settle: () => Promise<void> }) {
  const answer = await $.command.run({ command: 'lorvel-panel', args, ...TYPED })
  await clock.settle()

  return answer
}

/** The band's shown text on a surface, or null when the panel draws no band. */
async function bandOn($: Engine, surface: (typeof SURFACES)[number]): Promise<string | null> {
  const band = await $.ui.mount({ ...BAND, surface })
  const open = await band.find({ key: 'band-open' })
  const texts = open ? (await band.findAll({ type: 'Text' })).map(one => one.text) : null
  await band.unmount()

  return texts === null ? null : texts.join(' · ')
}

async function paneText($: Engine, surface: (typeof SURFACES)[number], columns = 80): Promise<string> {
  const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: columns } })
  const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text)
  await ui.unmount()

  return texts.join('\n')
}

for (const server of SERVERS) {
  test(`[${server}] before any Lorvel call: the empty state, and no band`, async ($, on) => {
    const { reads, clock } = engine(on)
    await start($)
    await panelCommand($, '', clock)

    for (const surface of SURFACES) {
      expect(await paneText($, surface)).toMatch(/No Lorvel call seen in this session yet/)
      expect(await bandOn($, surface)).toBeNull()
    }
    expect(reads).toEqual([])
  })

  test(`[${server}] a get_task in chat names the server and the band, and its answer is the detail`, async ($, on) => {
    const { reads, clock } = engine(on)
    await start($)
    await modelCalls($, server, 'get_task', { task_id: 'LO-693' })

    for (const surface of SURFACES) {
      const band = await bandOn($, surface)
      expect(band).toMatch(/^◐ · LO-693 · Task panel in Claude Code · 1\/3$/)
    }

    expect(await panelCommand($, '', clock)).toEqual(expect.objectContaining({ text: 'Lorvel panel opened on LO-693.' }))
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      const opens = (await ui.findAll({ type: 'Button', text: /^LO-\d+$/ })).map(one => one.text)
      expect(opens).toEqual(['LO-696', 'LO-694', 'LO-695'])
      expect((await ui.find({ text: /^Subtasks 1\/3 done$/ }))?.text).toBeTruthy()
      expect((await ui.find({ type: 'Text', text: /^· Plan written$/ }))?.text).toBeTruthy()
      expect((await ui.find({ type: 'Text', text: /^Split into three slices$/ }))?.text).toBeTruthy()
      expect((await ui.find({ type: 'Link' }))?.props.href).toBe(`${BASE}/id-LO-693`)
      await ui.unmount()
    }
    // The detail came from the model's own call: the panel read nothing.
    expect(reads).toEqual([])

    // The list is the panel's own read, from the server the call named.
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key: 'back' })
    await clock.settle()
    expect(reads.map(one => `${one.server} ${one.tool} ${String(one.args.status)}`)).toEqual([
      `${server} list_tasks in_progress`,
      `${server} list_tasks todo`,
    ])
    expect((await ui.find({ type: 'Text', text: /^IN PROGRESS · 1$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^TO DO · 1$/ }))?.text).toBeTruthy()
    expect((await ui.findAll({ type: 'Button', text: /^LO-\d+$/ })).map(one => one.text)).toEqual(['LO-693', 'LO-12'])
    await ui.unmount()
  })

  test(`[${server}] a command holds the band; a call moves it only before any command`, async ($, on) => {
    const { clock } = engine(on)
    await start($)

    await modelCalls($, server, 'get_task', { task_id: 'LO-12' })
    expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-12 · /)
    await modelCalls($, server, 'get_task', { task_id: 'LO-693' })
    expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-693 · /)

    // Typed: `/lorvel:task-work lo-695 --plan`.
    await $.command.run({ command: 'lorvel:task-work', args: 'lo-695 --plan', ...TYPED })
    expect(await bandOn($, 'desktop')).toMatch(/^(. · )?LO-695 · /)
    await modelCalls($, server, 'get_task', { task_id: 'LO-693' })
    await modelCalls($, server, 'log_progress', { task_id: 'LO-12', note: 'x' })
    expect(await bandOn($, 'desktop')).toMatch(/^(. · )?LO-695 · /)

    // Run by the model from plain words, through the Skill tool.
    await $.tool.call({ tool: 'Skill', skill: 'lorvel:task-work', args: '--no-plan LO-12' })
    expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-12 · /)

    // The panel's own command.
    expect(await panelCommand($, 'lo-693', clock)).toEqual(expect.objectContaining({ text: 'Lorvel panel opened on LO-693.' }))
    expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-693 · /)
    expect(await paneText($, 'desktop')).toMatch(/LO-693\nTask panel in Claude Code/)
  })

  test(`[${server}] a subagent's call names the server, not the band`, async ($, on) => {
    const { reads, clock } = engine(on)
    await start($)
    await modelCalls($, server, 'get_task', { task_id: 'LO-693' }, 'agent-1')

    expect(await bandOn($, 'desktop')).toBeNull()
    await panelCommand($, '', clock)
    expect(reads.map(one => one.server)).toEqual([server, server])
    expect(await paneText($, 'desktop')).toMatch(/Open tasks\n2\n/)
  })

  test(`[${server}] opening a task in the pane moves neither the band nor the server`, async ($, on) => {
    const { reads, clock } = engine(on)
    await start($)
    await modelCalls($, server, 'get_task', { task_id: 'LO-12' })
    await panelCommand($, '', clock)

    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.press({ key: 'back' })
    await clock.settle()
    await ui.press({ key: 'open-LO-693' })
    await clock.settle()
    expect(reads.map(one => one.tool)).toEqual(['list_tasks', 'list_tasks', 'get_task'])
    expect((await ui.findAll({ type: 'Button', text: /^LO-\d+$/ })).map(one => one.text)).toEqual(['LO-696', 'LO-694', 'LO-695'])
    // A subtask names its parent once the panel has read the parent.
    await ui.press({ key: 'open-LO-695' })
    await clock.settle()
    expect((await ui.find({ key: 'parent' }))?.props.label).toBe('↑ LO-693')
    await ui.unmount()

    expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-12 · /)
  })
}

test('the server last seen wins, and is kept for the next session in this folder', async ($, on) => {
  const { reads, clock, store } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  expect(store.get(`server:${ROOT}`)).toBe(SERVERS[0])
  await modelCalls($, SERVERS[1], 'log_progress', { task_id: 'LO-12', note: 'x' })
  await panelCommand($, '', clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' })
  await clock.settle()
  await ui.unmount()
  // The new server's answer was a row, so the panel read LO-12 whole from it, then again on Refresh.
  expect(reads.map(one => one.server)).toEqual([SERVERS[1], SERVERS[1]])
  expect(store.get(`server:${ROOT}`)).toBe(SERVERS[1])
})

test('a server stored by an earlier session is read at start', async ($, on) => {
  const { reads, clock } = engine(on, { stored: { [`server:${ROOT}`]: SERVERS[1] } })
  await start($)
  await panelCommand($, '', clock)
  expect(reads.map(one => one.server)).toEqual([SERVERS[1], SERVERS[1]])
  expect(await paneText($, 'terminal')).toMatch(/Open tasks\n2\n/)
})

test('answers that are not a Lorvel task change nothing', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await modelCalls($, 'other', 'get_task', { task_id: 'LO-12' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-404' })
  await panelCommand($, '', clock)

  expect(await paneText($, 'desktop')).toMatch(/No Lorvel call seen in this session yet/)
  expect(await bandOn($, 'desktop')).toBeNull()
})

test('the answers of log_progress and update_task update what the panel knows', async ($, on) => {
  const { reads, clock } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-693' })
  await modelCalls($, SERVERS[0], 'update_task', { task_id: 'LO-693', plan: '', token: 't' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-693', note: 'done', status: 'completed' })
  await panelCommand($, '', clock)

  const pane = await paneText($, 'desktop')
  expect(pane).toMatch(/● Completed/)
  expect(pane).toMatch(/No plan yet/)
  expect(pane).toMatch(/Prototype on fake data/)
  expect(reads).toEqual([])
  expect(await bandOn($, 'terminal')).toMatch(/^● · LO-693 · /)
})

test('a read that fails shows the error, and Retry reads again', async ($, on) => {
  const { reads, clock } = engine(on, { isFailing: true })
  await start($)
  await modelCalls($, SERVERS[0], 'update_task', { task_id: 'LO-12', title: 'Fix the login form', token: 't' })
  await panelCommand($, '', clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The row from update_task is not the whole task: the panel reads it, and that read fails.
  expect((await ui.find({ type: 'Text', text: /answered with an error/ }))?.text).toMatch(/"brainee"/)
  expect((await ui.find({ type: 'Text', text: /Unauthorized/ }))?.text).toBeTruthy()
  await ui.press({ key: 'retry' })
  await clock.settle()
  expect(reads.map(one => one.tool)).toEqual(['get_task', 'get_task'])
  await ui.unmount()
})

test('a word that is not a ref opens nothing', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  expect(await panelCommand($, 'tasks', clock)).toEqual(
    expect.objectContaining({ text: 'Not a task ref: tasks. Try /lorvel-panel LO-12, or /lorvel-panel alone.' }),
  )
  expect(await bandOn($, 'desktop')).toBeNull()
})

test('reading runs no command: the list has no Work, Plan or Split, and opening a task sends nothing', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await panelCommand($, '', clock)

  const runs = /^(Work|Plan|Edit plan|Split)$/
  for (const surface of SURFACES) {
    await panelCommand($, 'LO-12', clock)
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.findAll({ type: 'Button', text: runs })).map(one => one.props.key)).toEqual(['work-LO-12', 'plan-LO-12', 'split-LO-12'])
    await ui.press({ key: 'back' })
    await clock.settle()
    expect(await ui.find({ type: 'Button', text: runs })).toBeUndefined()
    await ui.press({ key: 'open-LO-693' })
    await clock.settle()
    await ui.unmount()
  }
  expect(sentCommands).toEqual([])
})

test('a narrow pane still draws the list and the detail', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-693' })
  await panelCommand($, '', clock)

  expect(await paneText($, 'terminal', 40)).toMatch(/LO-693\nTask panel in Claude Code/)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 40 } })
  await ui.press({ key: 'back' })
  await clock.settle()
  expect((await ui.find({ type: 'Text', text: /^IN PROGRESS · 1$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^TO DO · 1$/ }))?.text).toBeTruthy()
  await ui.unmount()
})

test('a new server drops what the panel read from the one before', async ($, on) => {
  const { reads, clock } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await panelCommand($, '', clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'back' })
  await clock.settle()
  expect((await ui.find({ type: 'Text', text: /^IN PROGRESS · 1$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^TO DO · 1$/ }))?.text).toBeTruthy()

  await modelCalls($, SERVERS[1], 'get_task', { task_id: 'LO-693' })
  expect(await ui.find({ key: 'open-LO-12' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /Not read yet/ }))?.text).toBeTruthy()
  await ui.press({ key: 'refresh' })
  await clock.settle()
  expect(reads.map(one => one.server)).toEqual([SERVERS[0], SERVERS[0], SERVERS[1], SERVERS[1]])
  await ui.unmount()
})

test('a Refresh that fails keeps the task already shown, and says so', async ($, on) => {
  const { clock } = engine(on, { isFailing: true })
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-693' })
  await panelCommand($, '', clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'refresh' })
  await clock.settle()
  expect((await ui.find({ type: 'Text', text: /^Refresh failed: Unauthorized/ }))?.text).toBeTruthy()
  expect((await ui.findAll({ type: 'Button', text: /^LO-\d+$/ })).map(one => one.text)).toEqual(['LO-696', 'LO-694', 'LO-695'])
  await ui.unmount()
})

test('a ref in quotes or before a comma still names the task', async ($, on) => {
  engine(on)
  await start($)
  await $.tool.call({ tool: 'Skill', skill: 'lorvel:task-work', args: '"lo-12", please' })
  expect(await bandOn($, 'desktop')).toMatch(/^(. · )?LO-12 · /)
})

test("a subtask's detail says where it sits in its parent's order, reading the parent once", async ($, on) => {
  const { reads, clock } = engine(on)
  await start($)
  // The model read the subtask alone: the panel holds no detail of its parent yet.
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-695' })
  await panelCommand($, 'LO-695', clock)
  expect(reads).toEqual([{ server: SERVERS[0], tool: 'get_task', args: { task_id: 'id-LO-693' } }])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // Third in the array the parent answers, though its position field says 2.
  expect((await ui.find({ type: 'Text', text: /^LO-695 · / }))?.text).toBe('LO-695 · Subtask 3/3 of LO-693')
  expect((await ui.find({ key: 'parent' }))?.props.label).toBe('↑ LO-693')

  // Opened again from the parent, the panel does not read the parent again.
  await ui.press({ key: 'parent' })
  await clock.settle()
  await ui.press({ key: 'open-LO-695' })
  await clock.settle()
  expect(reads.length).toBe(1)
  // A Refresh reads the subtask and its parent again.
  await ui.press({ key: 'refresh' })
  await clock.settle()
  expect(reads.map(one => one.args.task_id)).toEqual(['id-LO-693', 'LO-695', 'id-LO-693'])
  await ui.unmount()
})

test('a read that answers after the model moved to another server is dropped', async ($, on) => {
  let answer = () => {}
  const gate = new Promise<void>(resolve => {
    answer = resolve
  })
  const { clock } = engine(on, { gate })
  await start($)
  // A subagent's calls name the server and leave no task current, so the pane opens on the list.
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' }, 'agent-1')
  await panelCommand($, '', clock)
  // The list is still being read from the first server when the model calls the second.
  await modelCalls($, SERVERS[1], 'get_task', { task_id: 'LO-693' }, 'agent-1')
  answer()
  await clock.settle()
  expect(await paneText($, 'desktop')).toMatch(/Not read yet: press Refresh\./)
})

test('the latest update reads as a person would say it', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z')
  expect(ago('2026-12-08T11:59:30.000Z', now)).toBe('just now')
  expect(ago('2026-12-08T11:15:00.000Z', now)).toBe('45 min ago')
  expect(ago('2026-12-08T09:00:00.000Z', now)).toBe('3 h ago')
  expect(ago('2026-12-06T12:00:00.000Z', now)).toBe('2 d ago')
  expect(ago('2026-11-20T08:00:00.000Z', now)).toBe('20 Nov 2026')
  expect(gist('\n## Closed: **all three** lines\nmore')).toBe('Closed: all three lines')
})

// LO-696: the buttons. Each sends its lorvel command as the person would type
// it; Work opens the launch sheet first, and the sheet previews the very
// command Run sends.

/** The pane on the detail of `ref`, the task a model's get_task named. */
async function onDetail($: Engine, ref: string, clock: { settle: () => Promise<void> }, surface: (typeof SURFACES)[number] = 'desktop') {
  await modelCalls($, SERVERS[0], 'get_task', { task_id: ref })
  await panelCommand($, '', clock)

  return $.ui.mount({ ...PANE, surface })
}

type Mounted = Awaited<ReturnType<Engine['ui']['mount']>>

async function textOf(ui: Mounted, text: RegExp): Promise<string | undefined> {
  return (await ui.find({ type: 'Text', text }))?.text
}

const COMBOS = [
  { stop2: 'repo', isAuto: false, args: 'LO-12' },
  { stop2: 'repo', isAuto: true, args: 'LO-12 --auto' },
  { stop2: 'plan', isAuto: false, args: 'LO-12 --plan' },
  { stop2: 'plan', isAuto: true, args: 'LO-12 --plan --auto' },
  { stop2: 'no-plan', isAuto: false, args: 'LO-12 --no-plan' },
  { stop2: 'no-plan', isAuto: true, args: 'LO-12 --no-plan --auto' },
] as const

for (const surface of SURFACES) {
  test(`[${surface}] the six flag combinations send their args, and the preview is the command sent, byte for byte`, async ($, on) => {
    const { sentCommands, clock } = engine(on)
    await start($)
    const ui = await onDetail($, 'LO-12', clock, surface)

    for (const [index, combo] of COMBOS.entries()) {
      await ui.press({ key: 'work-LO-12' })
      await clock.settle()
      // Opening the sheet runs nothing.
      expect(sentCommands).toHaveLength(index)
      await ui.select({ key: 'stop2', value: combo.stop2 })
      if (combo.isAuto) {
        await ui.press({ key: 'auto' })
      }
      await clock.settle()
      const preview = await textOf(ui, /^\/lorvel:task-work /)
      await ui.press({ key: 'run' })
      await clock.settle()
      expect(sentCommands[index]).toBe(`lorvel:task-work ${combo.args}`)
      expect(preview).toBe(`/${sentCommands[index]}`)
    }
    await ui.unmount()
  })
}

test('the sheet opens with --auto off every time: after Cancel, and after Run', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  const autoLabel = async () => (await ui.find({ key: 'auto' }))?.props.label

  await ui.press({ key: 'work-LO-12' })
  await clock.settle()
  expect(await autoLabel()).toMatch(/^\[ \] --auto/)
  expect(await textOf(ui, /^STOP-1 · Questions first$/)).toBeTruthy()
  await ui.press({ key: 'auto' })
  await clock.settle()
  expect(await autoLabel()).toMatch(/^\[x\] --auto/)
  expect(await textOf(ui, /^A migration, a deploy pin or production data still waits for you\.$/)).toBeTruthy()

  await ui.press({ key: 'cancel' })
  await clock.settle()
  expect(await ui.find({ key: 'run' })).toBeUndefined()
  await ui.press({ key: 'work-LO-12' })
  await clock.settle()
  expect(await autoLabel()).toMatch(/^\[ \] --auto/)
  expect((await ui.find({ key: 'stop2' }))?.props.value).toBe('repo')
  expect(await textOf(ui, /^\/lorvel:task-work /)).toBe('/lorvel:task-work LO-12')

  await ui.select({ key: 'stop2', value: 'plan' })
  await ui.press({ key: 'auto' })
  await ui.press({ key: 'run' })
  await clock.settle()
  await ui.press({ key: 'work-LO-12' })
  await clock.settle()
  expect(await autoLabel()).toMatch(/^\[ \] --auto/)
  expect(await textOf(ui, /^\/lorvel:task-work /)).toBe('/lorvel:task-work LO-12')
  expect(sentCommands).toEqual(['lorvel:task-work LO-12 --plan --auto'])
  await ui.unmount()
})

test('the buttons follow the task: Plan and Split send at once, a split task works per subtask, a closed one runs nothing', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  const runs = { type: 'Button', text: /^(Work|Plan|Edit plan|Split)$/ } as const
  const keysOf = async (ui: Mounted) => (await ui.findAll(runs)).map(one => `${String(one.props.key)}=${one.text}`)

  // A top-level task with no subtasks and no plan.
  const ui = await onDetail($, 'LO-12', clock)
  expect(await keysOf(ui)).toEqual(['work-LO-12=Work', 'plan-LO-12=Plan', 'split-LO-12=Split'])
  await ui.press({ key: 'plan-LO-12' })
  await clock.settle()
  await ui.press({ key: 'split-LO-12' })
  await clock.settle()
  expect(sentCommands).toEqual(['lorvel:task-plan LO-12', 'lorvel:task-split LO-12'])

  // A task already split keeps Plan; Work moves to each open subtask.
  await ui.press({ key: 'back' })
  await clock.settle()
  await ui.press({ key: 'open-LO-693' })
  await clock.settle()
  expect(await keysOf(ui)).toEqual(['plan-LO-693=Edit plan', 'work-LO-696=Work', 'work-LO-695=Work'])
  expect(await textOf(ui, /^Already split: Work runs on each subtask below\.$/)).toBeTruthy()
  // The sheet of a subtask the panel holds only as a row still has its title,
  // and Cancel goes back to the parent that opened it.
  await ui.press({ key: 'work-LO-696' })
  await clock.settle()
  expect(await textOf(ui, /^WORK · LO-696$/)).toBeTruthy()
  expect(await textOf(ui, /^Buttons that run commands$/)).toBeTruthy()
  await ui.press({ key: 'cancel' })
  await clock.settle()
  expect(await textOf(ui, /^Task panel in Claude Code$/)).toBeTruthy()

  // A subtask: Work and Plan, no Split.
  await ui.press({ key: 'open-LO-695' })
  await clock.settle()
  expect(await keysOf(ui)).toEqual(['work-LO-695=Work', 'plan-LO-695=Plan'])
  await ui.unmount()

  // A closed task.
  const closed = await onDetail($, 'LO-30', clock)
  expect(await keysOf(closed)).toEqual([])
  await closed.unmount()
  expect(sentCommands).toEqual(['lorvel:task-plan LO-12', 'lorvel:task-split LO-12'])
})

test('Run pins the band to its task, as a typed /lorvel:task-work does', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  const ui = await onDetail($, 'LO-693', clock)
  expect(await bandOn($, 'desktop')).toMatch(/^(. · )?LO-693 · /)

  await ui.press({ key: 'work-LO-695' })
  await clock.settle()
  await ui.press({ key: 'run' })
  await clock.settle()
  expect(sentCommands).toEqual(['lorvel:task-work LO-695'])
  expect(await bandOn($, 'desktop')).toMatch(/^(. · )?LO-695 · /)
  // Back on the parent whose row opened the sheet; the band holds the subtask
  // against the model's calls.
  expect(await textOf(ui, /^Task panel in Claude Code$/)).toBeTruthy()
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  expect(await bandOn($, 'terminal')).toMatch(/^(. · )?LO-695 · /)
  await ui.unmount()
})

const HEADER = 'Customisation from .lorvel/, checked by the lorvel plugin:'
const STOP2_LINE = (files: string) => `- STOP-2 on by default — defaults.plan: true in ${files}; typing --no-plan turns it off for one run`
const ON = 'This repository turns plan approval on'
const OFF = 'This repository leaves plan approval off.'
const UNREAD = "This repository's default could not be read here; the run reads it again itself."

const LOADER_CASES: { name: string; loader?: LoaderAnswer; env?: Record<string, string>; line: string }[] = [
  { name: 'no customisation', loader: { exitCode: 0, stdout: 'No customisation from .lorvel/ for this command.\n' }, line: OFF },
  {
    name: "the person's file turns STOP-2 on",
    loader: { exitCode: 0, stdout: `${HEADER}\n- review: code-review — from .lorvel/task-work.md\n${STOP2_LINE('.lorvel/task-work.local.md')}\n` },
    line: `${ON} (.lorvel/task-work.local.md).`,
  },
  {
    name: 'both files turn it on',
    loader: { exitCode: 0, stdout: `${HEADER}\n${STOP2_LINE('.lorvel/task-work.md and .lorvel/task-work.local.md')}\n` },
    line: `${ON} (.lorvel/task-work.md and .lorvel/task-work.local.md).`,
  },
  { name: 'customisation that leaves STOP-2 alone', loader: { exitCode: 0, stdout: `${HEADER}\n- review: code-review — from .lorvel/task-work.md\n` }, line: OFF },
  {
    name: 'the loader turned off for this run',
    loader: { exitCode: 0, stdout: 'Customisation from .lorvel/ is off for this run: the loader failed, so nothing in .lorvel/ was applied.\n' },
    line: UNREAD,
  },
  { name: 'a STOP-2 line naming another file', loader: { exitCode: 0, stdout: `${HEADER}\n${STOP2_LINE('/etc/hosts')}\n` }, line: UNREAD },
  { name: 'a STOP-2 line that is not the loader\'s', loader: { exitCode: 0, stdout: `${HEADER}\n- STOP-2 on by default, says this file\n` }, line: UNREAD },
  { name: 'an exit code other than 0', loader: { exitCode: 1, stdout: `${HEADER}\n${STOP2_LINE('.lorvel/task-work.md')}\n` }, line: UNREAD },
  { name: 'a loader that cannot start', loader: 'throw', line: UNREAD },
  { name: 'no plugin root to find the loader under', env: {}, line: UNREAD },
]

for (const one of LOADER_CASES) {
  test(`the sheet's repository default: ${one.name}`, async ($, on) => {
    const { loaderRuns, clock } = engine(on, { loader: one.loader, env: one.env })
    await start($)
    const ui = await onDetail($, 'LO-12', clock)
    await ui.press({ key: 'work-LO-12' })
    await clock.settle()

    expect(await textOf(ui, /^This repository/)).toBe(one.line)
    if (one.env === undefined) {
      // The loader, as task-work runs it: the session's folder on its first line of input.
      expect(loaderRuns).toEqual([{ argv: [`${PLUGIN_ROOT}/scripts/lorvel-load`, 'task-work'], stdin: `${ROOT}\n` }])
    } else {
      expect(loaderRuns).toEqual([])
    }
    // Only the panel's own words: nothing the loader printed reaches the sheet.
    expect(await ui.find({ type: 'Text', text: /review: code-review|\/etc\/hosts|says this file|loader failed/ })).toBeUndefined()
    await ui.unmount()
  })
}

test('a press while Claude is busy waits in the queue: the pane says so, and offers nothing to send twice', async ($, on) => {
  let release = () => {}
  const commandGate = new Promise<void>(resolve => {
    release = resolve
  })
  const { sentCommands, clock } = engine(on, { commandGate })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  const sendButtons = async () => (await ui.findAll({ type: 'Button', text: /^(Work|Plan|Edit plan|Split|Run)$/ })).length

  await $.session.state({ status: 'busy' })
  await clock.settle()
  expect(await textOf(ui, /^Claude is busy: what you press waits until it is free\.$/)).toBeTruthy()
  expect(await sendButtons()).toBe(3)

  await ui.press({ key: 'plan-LO-12' })
  await clock.settle()
  expect(await textOf(ui, /^Queued: \/lorvel:task-plan LO-12$/)).toBeTruthy()
  expect(await sendButtons()).toBe(0)

  // The session takes it: the queue line goes, and the buttons come back.
  release()
  await clock.settle()
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await textOf(ui, /^Queued: /)).toBeUndefined()
  expect(await textOf(ui, /^Claude is busy/)).toBeUndefined()
  expect(await sendButtons()).toBe(3)
  expect(sentCommands).toEqual(['lorvel:task-plan LO-12'])
  await ui.unmount()
})

test('a command the session refuses says so, and Dismiss clears it', async ($, on) => {
  const { sentCommands, clock } = engine(on, { isRefusing: true })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)

  await ui.press({ key: 'split-LO-12' })
  await clock.settle()
  expect(await textOf(ui, /^Could not send \/lorvel:task-split LO-12: ./)).toBeTruthy()
  expect(await ui.find({ key: 'split-LO-12' })).toBeTruthy()
  await ui.press({ key: 'dismiss' })
  await clock.settle()
  expect(await textOf(ui, /^Could not send/)).toBeUndefined()
  expect(sentCommands).toEqual(['lorvel:task-split LO-12'])
  await ui.unmount()
})

test('a reload while a command waits leaves no queue behind that would hide the buttons', async ($, on) => {
  // The session never takes the command: a reload drops the send that waited on it.
  const commandGate = new Promise<void>(() => {})
  const { clock } = engine(on, { commandGate })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)

  await ui.press({ key: 'plan-LO-12' })
  await clock.settle()
  expect(await textOf(ui, /^Queued: \/lorvel:task-plan LO-12$/)).toBeTruthy()
  expect(await ui.find({ key: 'work-LO-12' })).toBeUndefined()

  // A reload runs session.start again, and keeps $.state.
  await start($)
  await clock.settle()
  expect(await textOf(ui, /^Queued: /)).toBeUndefined()
  expect(await ui.find({ key: 'work-LO-12' })).toBeTruthy()
  await ui.unmount()
})

test("a closed task's screen still says what became of a subtask's Run", async ($, on) => {
  const { sentCommands, clock } = engine(on, { isRefusing: true })
  await start($)
  const ui = await onDetail($, 'LO-40', clock)
  expect(await ui.find({ key: 'plan-LO-40' })).toBeUndefined()

  await ui.press({ key: 'work-LO-41' })
  await clock.settle()
  await ui.press({ key: 'run' })
  await clock.settle()
  expect(sentCommands).toEqual(['lorvel:task-work LO-41'])
  // Back on the closed parent, which runs nothing itself.
  expect(await textOf(ui, /^A closed epic$/)).toBeTruthy()
  expect(await textOf(ui, /^Could not send \/lorvel:task-work LO-41: ./)).toBeTruthy()
  await ui.press({ key: 'dismiss' })
  await clock.settle()
  expect(await textOf(ui, /^Could not send/)).toBeUndefined()
  await ui.unmount()
})

// LO-697: following a run of /lorvel:task-work, and the brake before push. The
// panel sees a run only through the calls that reach its hooks, so each test
// feeds it the calls a run makes, and reads the phases and gates it draws.

/** A tool the model calls, on the main loop unless the input names an agent; what the call got back. */
async function modelTool($: Engine, input: Json) {
  return $.tool.call(input as Parameters<Engine['tool']['call']>[0])
}

type SheetRun = { stop2?: 'repo' | 'plan' | 'no-plan'; isAuto?: boolean; isBrakeOff?: boolean }

/** Work on LO-12, the sheet set as asked (the brake as it opens, on, unless `isBrakeOff`), then Run. */
async function runFromSheet(ui: Mounted, clock: { settle: () => Promise<void> }, sheet: SheetRun = {}) {
  await ui.press({ key: 'work-LO-12' })
  await clock.settle()
  await ui.select({ key: 'stop2', value: sheet.stop2 ?? 'repo' })
  if (sheet.isAuto) {
    await ui.press({ key: 'auto' })
  }
  if (sheet.isBrakeOff) {
    await ui.press({ key: 'brake' })
  }
  await ui.press({ key: 'run' })
  await clock.settle()
}

/** The phase list as marks and numbers: `✓0 ▶1 ·2 …`. */
async function phasesOf(ui: Mounted): Promise<string> {
  const lines = await ui.findAll({ type: 'Text', text: /^[✓▶⏸·] \d / })

  return lines.map(one => one.text.split(' ').slice(0, 2).join('')).join(' ')
}

async function gatesOf(ui: Mounted): Promise<string[]> {
  return (await ui.findAll({ type: 'Text', text: /^STOP-\d / })).map(one => one.text)
}

const PUSH_ASK = 'git push is about to run for LO-12. Let it push?'

test('a run sent with --auto: each step of the chain moves the phase list', async ($, on) => {
  const { ran, asks, clock } = engine(on, { answers: ['Push'] })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })

  // Back on the task, one line for the run; Show run opens it.
  expect(await textOf(ui, /^Run · /)).toBe('Run · ▶ 0 Locate')
  await ui.press({ key: 'show-run' })
  await clock.settle()
  expect(await textOf(ui, /^RUN · LO-12$/)).toBeTruthy()
  expect(await textOf(ui, /^\/lorvel:task-work /)).toBe('/lorvel:task-work LO-12 --auto')
  expect(await phasesOf(ui)).toBe('▶0 ·1 ·2 ·3 ·4 ·5 ·6')
  expect(await textOf(ui, /^· 1 /)).toBe('· 1 Read and analyse (estimated) · STOP-1')
  expect(await gatesOf(ui)).toEqual(['STOP-1 on', 'STOP-2 off', 'STOP-3 off'])
  expect(await textOf(ui, /^Brake · /)).toBe('Brake · armed: asks you before git push runs')

  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ▶1 ·2 ·3 ·4 ·5 ·6')

  // Another task's call, and a subagent's, move nothing.
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-693', note: 'x', status: 'in_progress' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'x', status: 'in_progress' }, 'agent-1')
  await modelTool($, { tool: 'Edit', file_path: '/work/project/a.ts', old_string: 'a', new_string: 'b', agentId: 'agent-1' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ▶1 ·2 ·3 ·4 ·5 ·6')

  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Plan saved', status: 'in_progress' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ▶3 ·4 ·5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 passed', 'STOP-2 off', 'STOP-3 off'])
  expect(await bandOn($, 'desktop')).toMatch(/LO-12 · ▶ 3 Implement \(est\.\)/)

  await modelTool($, { tool: 'Edit', file_path: '/work/project/a.ts', old_string: 'a', new_string: 'b' })
  await modelTool($, { tool: 'Skill', skill: 'code-review', args: 'high' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ▶4 ·5 ·6')

  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Hand-over', status_slug: 'ready_for_production' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ✓4 ▶5 ·6')

  // A commit is no push: the brake lets it through unasked.
  await modelTool($, { tool: 'Bash', command: 'git add -A && git commit -m "Fix the login form"' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ✓4 ✓5 ▶6')
  expect(asks).toEqual([])

  await modelTool($, { tool: 'Bash', command: 'git push origin main' })
  expect(asks).toEqual([PUSH_ASK])

  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Live', status: 'completed' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ✓4 ✓5 ✓6')
  expect(await textOf(ui, /^Done: /)).toBe('Done: the task is closed.')
  expect(await textOf(ui, /^Brake · /)).toBeUndefined()
  expect(ran).toEqual(['git add -A && git commit -m "Fix the login form"', 'git push origin main'])
  await ui.unmount()
})

test('a run that stops says where: STOP-2 for --plan, STOP-1 after a question, STOP-3 at the hand-over, else the chat', async ($, on) => {
  const { clock } = engine(on, { answers: ['Option A'] })
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  const ui = await onDetail($, 'LO-12', clock)
  // Typed with --plan: the turn ends after the read, at the plan's approval.
  await $.command.run({ command: 'lorvel:task-work', args: 'LO-12 --plan', ...TYPED })
  await clock.settle()
  await ui.press({ key: 'show-run' })
  await clock.settle()
  // Taken, but its turn has not begun: it waits on nothing yet.
  expect(await phasesOf(ui)).toBe('▶0 ·1 ·2 ·3 ·4 ·5 ·6')
  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ⏸2 ·3 ·4 ·5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 on', 'STOP-2 waiting for you', 'STOP-3 on'])
  expect(await textOf(ui, /approval in the chat/)).toBe('The plan is waiting for your approval in the chat.')
  expect(await bandOn($, 'terminal')).toMatch(/LO-12 · ⏸ 2 Plan · STOP-2/)

  // A question asked first: the run waits at STOP-1.
  await $.session.state({ status: 'busy' })
  await modelTool($, { tool: 'AskUserQuestion', questions: [{ question: 'Which form?', header: 'Form', multiSelect: false, options: [{ label: 'Option A', description: 'a' }, { label: 'Option B', description: 'b' }] }] })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ⏸1 ·2 ·3 ·4 ·5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 waiting for you', 'STOP-2 on', 'STOP-3 on'])

  // Typed with no flag, in a repository that leaves STOP-2 off, to the hand-over.
  await $.command.run({ command: 'lorvel:task-work', args: 'LO-12', ...TYPED })
  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Plan saved', status: 'in_progress' })
  await modelTool($, { tool: 'Edit', file_path: '/work/project/a.ts', old_string: 'a', new_string: 'b' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Hand-over', status_slug: 'ready_for_production' })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  // The Running screen stays on the task's new run.
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ✓4 ⏸5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 passed', 'STOP-2 off', 'STOP-3 waiting for you'])
  expect(await textOf(ui, /nothing is committed yet/)).toBe('The diff is waiting for your approval: nothing is committed yet.')

  // With --auto, a stop mid-way names no gate.
  await $.command.run({ command: 'lorvel:task-work', args: 'LO-12 --no-plan --auto', ...TYPED })
  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await modelTool($, { tool: 'Edit', file_path: '/work/project/a.ts', old_string: 'a', new_string: 'b' })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ⏸3 ·4 ·5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 passed', 'STOP-2 off', 'STOP-3 off'])
  expect(await textOf(ui, /^Waiting on you in the chat\.$/)).toBeTruthy()
  await ui.unmount()
})

test('a run on a task already in progress starts at the read, not at Implement', async ($, on) => {
  const { clock } = engine(on, { answers: ['Option A'] })
  await start($)
  // An earlier run left LO-695 in progress: every read finds it there.
  const ui = await onDetail($, 'LO-695', clock)

  await $.command.run({ command: 'lorvel:task-work', args: 'LO-695', ...TYPED })
  await clock.settle()
  await ui.press({ key: 'show-run' })
  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-695' })
  await modelTool($, { tool: 'AskUserQuestion', questions: [{ question: 'Which form?', header: 'Form', multiSelect: false, options: [{ label: 'Option A', description: 'a' }, { label: 'Option B', description: 'b' }] }] })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ⏸1 ·2 ·3 ·4 ·5 ·6')
  expect(await gatesOf(ui)).toEqual(['STOP-1 waiting for you', 'STOP-2 off', 'STOP-3 on'])

  // Its first log_progress starts the work; one onto another in-progress def hands it over.
  await $.session.state({ status: 'busy' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-695', note: 'Answers in', status: 'in_progress' })
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-695', note: 'Hand-over', status_slug: 'ready_for_production' })
  await $.session.state({ status: 'idle' })
  await clock.settle()
  expect(await phasesOf(ui)).toBe('✓0 ✓1 ✓2 ✓3 ✓4 ⏸5 ·6')
  await ui.unmount()
})

test('the brake holds git push until the person says Push: Hold, and a closed dialog, deny it', async ($, on) => {
  const { ran, asks, clock } = engine(on, { answers: ['Hold', 'dismiss', 'Push'] })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })
  const push = 'git -C "/work/my project" push origin main'

  const held = await modelTool($, { tool: 'Bash', command: push })
  expect(held.deny).toMatch(/^The person held this git push with the Lorvel panel's brake: nothing in this command ran\. /)
  // A subagent's push is asked about too.
  const closed = await modelTool($, { tool: 'Bash', command: push, agentId: 'agent-1' })
  expect(closed.deny).toMatch(/^The person held this git push/)
  expect(ran).toEqual([])

  const pushed = await modelTool($, { tool: 'Bash', command: push })
  expect(pushed.deny).toBeUndefined()
  expect(ran).toEqual([push])
  expect(asks).toEqual([PUSH_ASK, PUSH_ASK, PUSH_ASK])

  // What is no push goes by unasked.
  await modelTool($, { tool: 'Bash', command: 'git status' })
  await modelTool($, { tool: 'Bash', command: 'git commit -m "push the fix later"' })
  expect(asks).toHaveLength(3)

  // A closed task ends the run, and the brake with it.
  await modelCalls($, SERVERS[0], 'log_progress', { task_id: 'LO-12', note: 'Live', status: 'completed' })
  await modelTool($, { tool: 'Bash', command: 'git push' })
  expect(asks).toHaveLength(3)
  expect(ran).toEqual([push, 'git status', 'git commit -m "push the fix later"', 'git push'])
  await ui.unmount()
})

test('no brake where none was asked for: a typed --auto, the box unticked, a run without --auto', async ($, on) => {
  const { ran, asks, clock } = engine(on)
  await start($)
  const ui = await onDetail($, 'LO-12', clock)

  await $.command.run({ command: 'lorvel:task-work', args: 'LO-12 --auto', ...TYPED })
  await modelTool($, { tool: 'Bash', command: 'git push' })
  await runFromSheet(ui, clock, { isAuto: true, isBrakeOff: true })
  await modelTool($, { tool: 'Bash', command: 'git push' })
  await runFromSheet(ui, clock)
  await modelTool($, { tool: 'Bash', command: 'git push' })

  expect(asks).toEqual([])
  expect(ran).toEqual(['git push', 'git push', 'git push'])
  await ui.unmount()
})

test('the brake comes with --auto: on each time the sheet opens, and the command sent never carries it', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  const brakeLabel = async () => (await ui.find({ key: 'brake' }))?.props.label

  await ui.press({ key: 'work-LO-12' })
  await clock.settle()
  expect(await brakeLabel()).toBeUndefined()
  await ui.press({ key: 'auto' })
  await clock.settle()
  expect(await brakeLabel()).toBe('[x] Hold before push: ask me before git push runs')
  await ui.press({ key: 'brake' })
  await clock.settle()
  expect(await brakeLabel()).toBe('[ ] Hold before push: ask me before git push runs')
  expect(await textOf(ui, /^\/lorvel:task-work /)).toBe('/lorvel:task-work LO-12 --auto')

  await ui.press({ key: 'cancel' })
  await clock.settle()
  await ui.press({ key: 'work-LO-12' })
  await ui.press({ key: 'auto' })
  await clock.settle()
  expect(await brakeLabel()).toBe('[x] Hold before push: ask me before git push runs')
  await ui.press({ key: 'run' })
  await clock.settle()
  expect(sentCommands).toEqual(['lorvel:task-work LO-12 --auto'])
  await ui.unmount()
})

test("while the brake asks, the run and the band say so; a reload arms it again", async ($, on) => {
  let letAnswer = () => {}
  const askGate = new Promise<void>(resolve => {
    letAnswer = resolve
  })
  const { ran, clock } = engine(on, { askGate, answers: ['Push'] })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })
  await ui.press({ key: 'show-run' })
  await clock.settle()

  const pushing = modelTool($, { tool: 'Bash', command: 'git push' })
  await clock.settle()
  expect(await textOf(ui, /^The brake is holding git push until you answer\.$/)).toBeTruthy()
  expect(await textOf(ui, /^Brake · /)).toBe('Brake · git push is waiting for your answer')
  expect(await bandOn($, 'desktop')).toMatch(/LO-12 · ⏸ 0 Locate · brake/)

  letAnswer()
  await pushing
  await clock.settle()
  expect(ran).toEqual(['git push'])
  expect(await textOf(ui, /^Brake · /)).toBe('Brake · armed: asks you before git push runs')
  await ui.unmount()
})

test('a push that comes while the brake asks about another is asked about too', async ($, on) => {
  let letAnswer = () => {}
  const askGate = new Promise<void>(resolve => {
    letAnswer = resolve
  })
  const { ran, asks, clock } = engine(on, { askGate, answers: ['Hold', 'Hold'] })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })

  const first = modelTool($, { tool: 'Bash', command: 'git push' })
  await clock.settle()
  const second = modelTool($, { tool: 'Bash', command: 'git push origin main', agentId: 'agent-1' })
  await clock.settle()
  expect(asks).toEqual([PUSH_ASK, PUSH_ASK])

  letAnswer()
  const held = [await first, await second]
  expect(held.map(one => one.deny?.startsWith('The person held this git push'))).toEqual([true, true])
  expect(ran).toEqual([])
  await ui.unmount()
})

test('a reload while the brake asks leaves it armed, not stuck asking', async ($, on) => {
  // The person never answers: a reload drops the question that waited.
  const { clock } = engine(on, { askGate: new Promise<void>(() => {}) })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })
  await ui.press({ key: 'show-run' })
  void modelTool($, { tool: 'Bash', command: 'git push' })
  await clock.settle()
  expect(await textOf(ui, /^Brake · /)).toBe('Brake · git push is waiting for your answer')

  await start($)
  await clock.settle()
  expect(await textOf(ui, /^Brake · /)).toBe('Brake · armed: asks you before git push runs')
  expect(await textOf(ui, /holding git push/)).toBeUndefined()
  await ui.unmount()
})

test("a subtask's run shows on its parent, the band opens it, and a refused Run leaves none", async ($, on) => {
  const { clock } = engine(on)
  await start($)
  const ui = await onDetail($, 'LO-693', clock)
  await ui.press({ key: 'work-LO-695' })
  await clock.settle()
  await ui.press({ key: 'run' })
  await clock.settle()
  expect(await textOf(ui, /^Run on LO-695 · /)).toBe('Run on LO-695 · ▶ 0 Locate')

  // The band follows the subtask's run, and its Open shows that run.
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await band.press({ key: 'band-open' })
  await band.unmount()
  await clock.settle()
  expect(await textOf(ui, /^RUN · LO-695$/)).toBeTruthy()
  await ui.unmount()
})

test('a Run the session refuses leaves no run behind', async ($, on) => {
  const { clock } = engine(on, { isRefusing: true })
  await start($)
  const ui = await onDetail($, 'LO-12', clock)
  await runFromSheet(ui, clock, { isAuto: true })
  expect(await textOf(ui, /^Could not send \/lorvel:task-work LO-12 --auto: ./)).toBeTruthy()
  expect(await textOf(ui, /^Run · /)).toBeUndefined()
  expect(await ui.find({ key: 'show-run' })).toBeUndefined()
  await ui.unmount()
})

test('which command lines push, and which commit', () => {
  const pushes = [
    'git push',
    'git push origin main',
    'git -C "/path with space" push',
    'cd /x && git push -u origin lo-1',
    'git add . ; git commit -m "x" && git push',
    '/usr/bin/git push',
    'git -c user.name=x push',
    'git --git-dir=/x/.git push',
    '(cd x; git push)',
    "git commit -m 'one' && git push --force-with-lease",
    "bash -c 'cd x && git push origin main'",
    '/bin/zsh -lc "git push"',
    'echo `git push`',
    'git \\\n  push',
    'eval "git push"',
  ]
  const others = [
    'git status',
    'git commit -m "push the fix later"',
    'echo "git push"',
    'git log --grep push',
    'git stash push',
    'gitpush',
    `bash -c 'echo "git push"'`,
    'bash deploy.sh push',
  ]
  expect(pushes.filter(line => !isGitPush(line))).toEqual([])
  expect(others.filter(line => isGitPush(line))).toEqual([])
  expect(['git commit -m x', 'git -C x commit --amend', 'git add -A && git commit -m "a; b"'].every(isGitCommit)).toBe(true)
  expect(isGitCommit('git push')).toBe(false)
})
