import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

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
const TASKS: Record<string, Json> = { 'LO-693': PARENT, 'LO-695': SLICE, 'LO-12': LEAF }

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

/**
 * Stands for the engine beneath the plugin and for the Lorvel servers: answers
 * the model's MCP calls and the panel's own, and collects what the panel read
 * and which lorvel commands it ran.
 */
function engine(on: On, options: { stored?: Record<string, unknown>; isFailing?: boolean; gate?: Promise<void> } = {}) {
  const reads: McpCall[] = []
  const sentCommands: string[] = []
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
  on('command.run', (_, e) => {
    if (e.command.startsWith('lorvel:')) {
      sentCommands.push(`${e.command} ${e.args}`)
    }

    return { text: '' }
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
        ? { task: { ...taskRow, status: args.status ?? taskRow.status, status_def: args.status === 'completed' ? { slug: 'completed', label: 'Completed' } : taskRow.status_def }, entry: { id: 'e9' }, status_changed: args.status !== undefined }
        : name === 'update_task'
          ? 'plan' in args
            ? { ...taskRow, plan: args.plan }
            : taskRow
          : task

    return { result: text(answer), text: JSON.stringify(answer, null, 2) }
  })

  return { reads, sentCommands, clock, store }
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

test('the panel runs no command: no Work, Plan or Split anywhere', async ($, on) => {
  const { sentCommands, clock } = engine(on)
  await start($)
  await modelCalls($, SERVERS[0], 'get_task', { task_id: 'LO-12' })
  await panelCommand($, '', clock)

  const runs = /^(Work|Plan|Edit plan|Split)$/
  for (const screen of ['detail', 'list']) {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect((await ui.find({ key: 'back' })) !== undefined).toBe(screen === 'detail')
      expect(await ui.find({ type: 'Button', text: runs })).toBeUndefined()
      await ui.unmount()
    }
    if (screen === 'detail') {
      const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
      await ui.press({ key: 'back' })
      await clock.settle()
      await ui.unmount()
    }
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
