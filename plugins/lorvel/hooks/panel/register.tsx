// The Lorvel task panel: a pane to pick a task and read it, and a band above
// the prompt naming the task this session works on. It reads the person's
// Lorvel server through the session's own connection, and runs nothing: the
// buttons that run the lorvel commands come with LO-696.
//
// It never looks for the server: the model's own Lorvel calls name it, and
// their answers are the panel's first data.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ToolCallResult } from 'claude-code'

import type { Current, Fetch, KnownTask, PanelView, TaskDetail, TaskList } from './data'
import {
  LORVEL_CALL,
  TASK_WORK,
  answerOf,
  byCall,
  byCommand,
  callOf,
  isDetail,
  merge,
  readOpenTasks,
  readTask,
  refIn,
  storeKey,
} from './data'
import { LIST_FETCH, bandView, paneView } from './ui'
import type { PanelActions, PanelModel } from './ui'

const PANE = 'lorvel-task-panel'
const TITLE = 'Lorvel'
const COMMAND = 'lorvel-panel'
const LIST_VIEW: PanelView = { screen: 'list', ref: null }
const IDLE: Fetch = { kind: 'idle' }

// The scan that checks $.state reads an atom only from a const of the file that
// reads it, so every read and write of these stays in this file.
const view = atom({ plugin: 'lorvel', key: 'view' } as const, LIST_VIEW)
const server = atom({ plugin: 'lorvel', key: 'server' } as const, null as string | null)
const current = atom({ plugin: 'lorvel', key: 'current' } as const, null as Current)
const tasks = atom({ plugin: 'lorvel', key: 'tasks' } as const, {} as Record<string, KnownTask>)
const list = atom({ plugin: 'lorvel', key: 'list' } as const, null as TaskList | null)
const fetching = atom({ plugin: 'lorvel', key: 'fetch' } as const, IDLE)

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function openPane($: EngineInterface) {
  await $.ui.open({ id: PANE, title: TITLE })
}

/** Ends the read of `what`, unless another read has started since. */
async function settle($: EngineInterface, what: string, next: Fetch) {
  await update($, fetching, now => (now.kind === 'loading' && now.what === what ? next : now))
}

/**
 * Whether the panel still reads `name`. A read that answers after the model
 * moved to another server is the old server's: it is dropped, not kept.
 */
async function stillReads($: EngineInterface, name: string): Promise<boolean> {
  const now = await read($, server)

  return now === name
}

async function loadList($: EngineInterface) {
  const name = await read($, server)
  if (name === null) {
    return
  }
  await update($, fetching, (): Fetch => ({ kind: 'loading', what: LIST_FETCH }))
  try {
    const answer = await readOpenTasks($, name)
    const isCurrent = await stillReads($, name)
    if (isCurrent) {
      await update($, list, () => answer)
    }
    await settle($, LIST_FETCH, IDLE)
  } catch (error) {
    await settle($, LIST_FETCH, { kind: 'error', what: LIST_FETCH, message: messageOf(error) })
  }
}

async function loadTask($: EngineInterface, ref: string): Promise<TaskDetail | null> {
  const name = await read($, server)
  if (name === null) {
    return null
  }
  await update($, fetching, (): Fetch => ({ kind: 'loading', what: ref }))
  try {
    const task = await readTask($, name, ref)
    const isCurrent = await stillReads($, name)
    if (isCurrent) {
      await update($, tasks, all => ({ ...all, [task.ref]: task }))
    }
    await settle($, ref, IDLE)

    return isCurrent ? task : null
  } catch (error) {
    await settle($, ref, { kind: 'error', what: ref, message: messageOf(error) })

    return null
  }
}

/**
 * A subtask's parent in full, so its detail can say where it sits among its
 * siblings: a subtask's own answer names the parent by id alone. Read again on
 * a Refresh (`isFresh`), else only when the panel holds no detail of it.
 */
async function loadParent($: EngineInterface, task: KnownTask, isFresh: boolean) {
  const parentId = task.parent_id
  const name = await read($, server)
  if (parentId === null || name === null) {
    return
  }
  const known = await read($, tasks)
  const parent = Object.values(known).find(one => one.id === parentId)
  if (!isFresh && parent !== undefined && isDetail(parent)) {
    return
  }
  try {
    const answer = await readTask($, name, parentId)
    const isCurrent = await stillReads($, name)
    if (isCurrent) {
      await update($, tasks, all => ({ ...all, [answer.ref]: answer }))
    }
  } catch {
    // The subtask still draws; it only cannot say where it sits.
  }
}

async function showList($: EngineInterface) {
  await update($, view, () => LIST_VIEW)
  const shown = await read($, list)
  if (shown === null) {
    await loadList($)
  }
}

/** Shows one task: what an answer already carried in full, else a fresh read. */
async function showTask($: EngineInterface, ref: string) {
  await update($, view, (): PanelView => ({ screen: 'detail', ref }))
  const known = await read($, tasks)
  const cached = known[ref]
  const task = cached !== undefined && isDetail(cached) ? cached : await loadTask($, ref)
  if (task !== null) {
    await loadParent($, task, false)
  }
}

async function refresh($: EngineInterface) {
  const now = await read($, view)
  if (now.screen === 'detail' && now.ref !== null) {
    const task = await loadTask($, now.ref)
    if (task !== null) {
      await loadParent($, task, true)
    }
  } else {
    await loadList($)
  }
}

/** A command named the task: the band holds it until the next command. */
async function pin($: EngineInterface, ref: string) {
  await update($, current, () => byCommand(ref))
}

/**
 * A model's Lorvel call answered: its server is the one to read, its answer
 * what the panel knows of that task, and, unless a subagent made it, its task
 * the one the band follows while no command has named one.
 */
async function noticeCall($: EngineInterface, tool: string, agentId: string | undefined, result: ToolCallResult) {
  const call = callOf(tool)
  if (call === null || result.deny !== undefined || result.isError || typeof result.text !== 'string') {
    return
  }
  const answer = answerOf(call.tool, result.text)
  if (answer === null) {
    return
  }
  const known = await read($, server)
  const ref = answer.task.ref
  if (known !== call.server) {
    // What the panel read came from the server before: another project, maybe.
    await update($, list, () => null)
    await update($, tasks, () => ({}))
  }
  await update($, server, () => call.server)
  await update($, tasks, all => ({ ...all, [ref]: merge(all[ref], answer) }))
  if (agentId === undefined) {
    await update($, current, now => byCall(now, ref))
  }
  if (known !== call.server) {
    await keepServer($, call.server)
  }
}

/** The server for the next session in this folder: a failed write only loses that. */
async function keepServer($: EngineInterface, name: string) {
  try {
    const root = await $.session.root()
    await $.store.set(storeKey(root), name)
  } catch {
    // The session still reads from `name`; only the next one starts without it.
  }
}

/** The server an earlier session in this folder last saw, if any. */
async function restoreServer($: EngineInterface) {
  const known = await read($, server)
  if (known !== null) {
    return
  }
  try {
    const root = await $.session.root()
    const stored = await $.store.get(storeKey(root))
    if (typeof stored === 'string') {
      await update($, server, () => stored)
    }
  } catch {
    // Nothing stored that can be read: the next Lorvel call names the server.
  }
}

async function model($: EngineInterface, columns: number): Promise<PanelModel> {
  return {
    server: await read($, server),
    view: await read($, view),
    current: await read($, current),
    tasks: await read($, tasks),
    list: await read($, list),
    fetch: await read($, fetching),
    columns,
    now: await $.clock.now(),
  }
}

function actionsFor($: EngineInterface): PanelActions {
  return {
    showList: () => showList($),
    openTask: ref => showTask($, ref),
    refresh: () => refresh($),
    openPanel: async () => {
      void openPane($)
      const now = await read($, current)
      if (now !== null) {
        await showTask($, now.ref)
      }
    },
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Open the Lorvel task panel, on a task when given its ref',
      argumentHint: '[<ref>]',
    })
    await restoreServer($)

    return next(e)
  })

  // The panel's own reads come back through here too (next.origin names the
  // plugin), and must move nothing: only the engine's are the model's calls.
  // The hooks on the model's calls only watch: should one fail, the call goes
  // on as if the panel were not there (its `.catch` passes it through).
  on('tool.call', { tool: LORVEL_CALL }, async ($, e, next) => {
    const result = await next(e)
    if (next.origin.plugin === 'engine') {
      await noticeCall($, e.tool, e.agentId, result).catch(() => undefined)
    }

    return result
  }).catch(($, e, next) => next(e))

  // `/lorvel:task-work <ref>` typed, or run by the model through the Skill tool.
  on('command.run', { command: TASK_WORK }, async ($, e, next) => {
    const ref = refIn(e.args)
    if (ref !== null) {
      await pin($, ref).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Skill', skill: TASK_WORK }, async ($, e, next) => {
    const ref = refIn(e.args ?? '')
    if (next.origin.plugin === 'engine' && e.agentId === undefined && ref !== null) {
      await pin($, ref).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    const typed = e.args.trim()
    const ref = refIn(typed)
    if (typed !== '' && ref === null) {
      return { text: `Not a task ref: ${typed}. Try /${COMMAND} LO-12, or /${COMMAND} alone.` }
    }
    if (ref !== null) {
      await pin($, ref)
    }
    const now = await read($, current)
    const target = ref ?? now?.ref ?? null
    void openPane($)
    if (target === null) {
      void showList($)
    } else {
      void showTask($, target)
    }

    return { text: target === null ? 'Lorvel panel opened.' : `Lorvel panel opened on ${target}.` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = await model($, e.props.bodyColumns)

    return paneView($.ui.resolve(e), now, actionsFor($))
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, current)
    if (e.props.hasSurvey || now === null) {
      return next(e)
    }
    const known = await read($, tasks)

    return bandView($.ui.resolve(e), actionsFor($), now, known[now.ref])
  })
}
