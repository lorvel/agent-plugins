// The Lorvel task panel: a pane to pick a task, read it and run the lorvel
// commands on it, and a band above the prompt naming the task this session
// works on. It reads the person's Lorvel server through the session's own
// connection, and changes nothing itself: every change goes through the
// commands, sent as the person would type them.
//
// It never looks for the server: the model's own Lorvel calls name it, and
// their answers are the panel's first data.
//
// It follows a run of /lorvel:task-work from what reaches its hooks, and for a
// run it sent with `--auto` it can hold `git push` until the person says so: the
// one place it stands in the way of a tool call, and only when asked to.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ToolCallResult } from 'claude-code'

import type { LaunchChoice, RepoDefault, Run, Sending, SessionStatus } from '../../types'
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
import type { Command } from './run'
import {
  freshChoice,
  isGitCommit,
  isGitPush,
  isStop2,
  lineOf,
  planCommand,
  repoDefaultOf,
  runView,
  seeAnswer,
  seeBusy,
  seeShipped,
  seeTool,
  splitCommand,
  startRun,
  taken,
  workCommand,
} from './run'
import { LIST_FETCH, bandView, paneView, runLine } from './ui'
import type { PanelActions, PanelModel } from './ui'

const PANE = 'lorvel-task-panel'
const TITLE = 'Lorvel'
const COMMAND = 'lorvel-panel'
const LIST_VIEW: PanelView = { screen: 'list', ref: null }
const IDLE: Fetch = { kind: 'idle' }
const READING: RepoDefault = { kind: 'reading' }
const UNKNOWN: RepoDefault = { kind: 'unknown' }
/** The loader, under the plugin's root: the one reader of `.lorvel/` (KU-365). */
const LOADER = 'scripts/lorvel-load'
/** The model's tools whose calls say where a run is: edits, a review skill, a question. */
const RUN_TOOLS = /^(Edit|MultiEdit|Write|NotebookEdit|Skill|AskUserQuestion)$/
/** What the model reads when the person holds a push. */
const HELD =
  "The person held this git push with the Lorvel panel's brake: nothing in this command ran. Do not push another way or retry on your own. Stop, tell them what is committed and what is not, and wait for their go-ahead."
/** The brake's own hook failed while armed: it holds rather than let the push through unasked. */
const BRAKE_FAILED =
  "The Lorvel panel's brake could not ask the person before this git push, so nothing was pushed. Stop, and ask them in the chat whether to push."
const PUSH = 'Push'

// The scan that checks $.state reads an atom only from a const of the file that
// reads it, so every read and write of these stays in this file.
const view = atom({ plugin: 'lorvel', key: 'view' } as const, LIST_VIEW)
const server = atom({ plugin: 'lorvel', key: 'server' } as const, null as string | null)
const current = atom({ plugin: 'lorvel', key: 'current' } as const, null as Current)
const tasks = atom({ plugin: 'lorvel', key: 'tasks' } as const, {} as Record<string, KnownTask>)
const list = atom({ plugin: 'lorvel', key: 'list' } as const, null as TaskList | null)
const fetching = atom({ plugin: 'lorvel', key: 'fetch' } as const, IDLE)
const launch = atom({ plugin: 'lorvel', key: 'launch' } as const, freshChoice() as LaunchChoice)
const repo = atom({ plugin: 'lorvel', key: 'repo' } as const, UNKNOWN)
const sending = atom({ plugin: 'lorvel', key: 'sending' } as const, null as Sending)
const session = atom({ plugin: 'lorvel', key: 'session' } as const, 'idle' as SessionStatus)
const run = atom({ plugin: 'lorvel', key: 'run' } as const, null as Run | null)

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
  if (now.screen !== 'list' && now.ref !== null) {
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
 * Sends a command as the person would type it. It waits in the session's queue
 * until the session takes it, which is when `$.command.run` resolves: until
 * then the pane says it is queued, and offers no button that would send a
 * second. Called without `await` from a press: a press hook has ten seconds.
 */
async function send($: EngineInterface, command: Command): Promise<boolean> {
  const line = lineOf(command)
  await update($, sending, (): Sending => ({ line, state: 'queued' }))
  try {
    await $.command.run({ command: command.command, args: command.args })
    await update($, sending, now => (now?.line === line ? null : now))

    return true
  } catch (error) {
    const message = messageOf(error)
    await update($, sending, (now): Sending => (now?.line === line ? { line, state: 'failed', message } : now))

    return false
  }
}

/**
 * Sends Run's command: once the session takes it, the run's turn is under way;
 * a command it refused leaves no run behind. `$.state` hands back a copy, so the
 * run is the same one by what it holds, not by reference.
 */
async function sendRun($: EngineInterface, command: Command, started: Run) {
  const isTaken = await send($, command)
  await update($, run, now => {
    const isSame = now !== null && now.source === 'panel' && !now.isTaken && now.ref === started.ref && now.line === started.line
    if (!isSame) {
      return now
    }

    return isTaken ? taken(now) : null
  })
}

/**
 * STOP-2 as this repository sets it: the panel runs the loader as task-work
 * does, with the session's folder on standard input, and believes only the
 * loader's own fixed lines. The run reads it again itself, so a failure here
 * only leaves the sheet saying it could not read it.
 */
async function readRepoDefault($: EngineInterface): Promise<RepoDefault> {
  try {
    const env = await $.process.hookEnv()
    const pluginRoot = env.CLAUDE_PLUGIN_ROOT
    if (pluginRoot === undefined || pluginRoot === '') {
      return UNKNOWN
    }
    const folder = await $.session.root()
    if (folder.includes('\n')) {
      return UNKNOWN
    }
    const ran = await $.process.run([`${pluginRoot}/${LOADER}`, 'task-work'], { stdin: `${folder}\n`, timeoutMs: 10_000 })

    return repoDefaultOf(ran.exitCode, ran.stdout)
  } catch {
    return UNKNOWN
  }
}

async function loadRepoDefault($: EngineInterface) {
  await update($, repo, () => READING)
  const found = await readRepoDefault($)
  await update($, repo, () => found)
}

/**
 * Work opens the launch sheet, fresh: `--auto` off, the repository's STOP-2 read
 * again. It remembers the task whose screen opened it, a parent for a subtask's
 * row, so Cancel and Run go back there.
 */
async function openLaunch($: EngineInterface, ref: string) {
  const before = await read($, view)
  const from = before.screen === 'detail' && before.ref !== null ? before.ref : ref
  await update($, launch, () => freshChoice())
  await update($, view, (): PanelView => ({ screen: 'launch', ref, from }))
  void loadRepoDefault($)
}

/** Leaves the launch sheet for the screen that opened it; its choice goes with it. */
async function closeLaunch($: EngineInterface) {
  const now = await read($, view)
  await update($, launch, () => freshChoice())
  if (now.screen === 'launch' && now.ref !== null) {
    await showTask($, now.from ?? now.ref)
  }
}

/**
 * A reload runs `session.start` again and keeps `$.state`, but not the sends
 * still waiting: no one is left to clear their `queued`, and it would hide
 * every button for the rest of the session.
 */
async function forgetQueued($: EngineInterface) {
  await update($, sending, now => (now?.state === 'queued' ? null : now))
}

/** Clears what a refused command left on screen. */
async function dismiss($: EngineInterface) {
  await update($, sending, now => (now?.state === 'failed' ? null : now))
}

async function setStop2($: EngineInterface, value: string) {
  if (isStop2(value)) {
    await update($, launch, now => ({ ...now, stop2: value }))
  }
}

async function toggleAuto($: EngineInterface) {
  await update($, launch, now => ({ ...now, isAuto: !now.isAuto }))
}

async function toggleBrake($: EngineInterface) {
  await update($, launch, now => ({ ...now, isBrakeOn: !now.isBrakeOn }))
}

/**
 * Run: the command task-work would get typed, with the sheet's flags. The
 * plugin's own `command.run` hook never hears a command the plugin sends, so the
 * band is pinned and the run started here, its brake armed as the sheet says.
 * The sheet closes, and its `--auto` goes with it.
 */
async function runTask($: EngineInterface, ref: string) {
  const choice = await read($, launch)
  const command = workCommand(ref, choice)
  const started = startRun(ref, lineOf(command), command.args, 'panel', choice.isBrakeOn)
  await pin($, ref)
  await update($, run, () => started)
  void sendRun($, command, started)
  await closeLaunch($)
}

/**
 * A /lorvel:task-work the person typed, or the model ran through the Skill tool:
 * the band holds its task, and the panel follows the run, with no brake (the
 * owner's call, LO-697). Its STOP-2 may be the repository's: read it as the
 * sheet does.
 */
async function startTyped($: EngineInterface, ref: string, args: string) {
  const started = startRun(ref, `/lorvel:task-work ${args.trim()}`, args, 'typed', false)
  await pin($, ref)
  await update($, run, () => started)
  if (started.stop2 === 'repo') {
    void loadRepoDefault($)
  }
}

async function showRun($: EngineInterface, ref: string) {
  await update($, view, (): PanelView => ({ screen: 'running', ref }))
}

/** A tool call of the model's main loop that says where the run is. */
async function noticeTool($: EngineInterface, tool: string, skill: string | undefined) {
  await update($, run, now => (now === null ? now : seeTool(now, tool, skill)))
}

/**
 * The run whose brake holds this Bash command for the person: a push, in a run
 * still open whose brake is on. A push that comes while the brake already asks
 * about another (two at once, or a subagent's) is asked about on its own.
 */
async function brakedRun($: EngineInterface, command: string): Promise<Run | null> {
  if (!isGitPush(command)) {
    return null
  }
  const now = await read($, run)

  return now !== null && now.end === null && now.brake !== 'off' ? now : null
}

/**
 * The brake: asks the person before a push of an armed run goes on. Anything
 * but Push, a closed dialog too, holds it. A `tool.call` hook's clock stops while
 * `$.ui.ask` waits (measured on the Desktop app, LO-697: 517 s and 204 s).
 */
async function askBeforePush($: EngineInterface, ref: string): Promise<boolean> {
  await update($, run, (now): Run | null => (now?.brake === 'armed' ? { ...now, brake: 'asking' } : now))
  try {
    const answer = await $.ui.ask(`git push is about to run for ${ref}. Let it push?`, ['Hold', PUSH])

    return answer === PUSH
  } catch {
    return false
  } finally {
    await update($, run, (now): Run | null => (now?.brake === 'asking' ? { ...now, brake: 'armed' } : now))
  }
}

/** A commit or a push went through: the run is shipping. */
async function noticeShipped($: EngineInterface) {
  await update($, run, now => (now === null ? now : seeShipped(now)))
}

/** The session went busy: a run whose command it took has begun its turn. */
async function noticeBusy($: EngineInterface) {
  await update($, run, now => (now === null ? now : seeBusy(now)))
}

/** A reload drops the ask that was waiting: the brake is armed again for the next push. */
async function forgetAsking($: EngineInterface) {
  await update($, run, (now): Run | null => (now?.brake === 'asking' ? { ...now, brake: 'armed' } : now))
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
    await update($, run, now => (now === null ? now : seeAnswer(now, call.tool, answer.task)))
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
    launch: await read($, launch),
    repo: await read($, repo),
    sending: await read($, sending),
    session: await read($, session),
    run: await read($, run),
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
      const following = await read($, run)
      if (now !== null && following?.ref === now.ref) {
        await showRun($, now.ref)
      } else if (now !== null) {
        await showTask($, now.ref)
      }
    },
    work: ref => openLaunch($, ref),
    setStop2: value => setStop2($, value),
    toggleAuto: () => toggleAuto($),
    toggleBrake: () => toggleBrake($),
    run: ref => runTask($, ref),
    cancel: () => closeLaunch($),
    plan: async ref => void send($, planCommand(ref)),
    split: async ref => void send($, splitCommand(ref)),
    dismiss: () => dismiss($),
    showRun: ref => showRun($, ref),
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
    await forgetQueued($)
    await forgetAsking($)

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

  // What the session is doing: the pane says when a press would wait.
  on('session.state', async ($, e, next) => {
    await update($, session, () => e.status).catch(() => undefined)
    if (e.status === 'busy') {
      await noticeBusy($).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The model's edits, review skill and questions say where a run is.
  on('tool.call', { tool: RUN_TOOLS }, async ($, e, next) => {
    if (next.origin.plugin === 'engine' && e.agentId === undefined) {
      const skill = e.tool === 'Skill' ? e.skill : undefined
      await noticeTool($, e.tool, skill).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The brake before push, for every loop (a subagent's push too), and the
  // commits and pushes that move a run to shipping. Should it fail on a push it
  // would hold, the push is held rather than let through unasked.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const isPush = isGitPush(e.command)
    if (!isPush && !isGitCommit(e.command)) {
      return next(e)
    }
    const braked = await brakedRun($, e.command)
    if (braked !== null) {
      const isLetThrough = await askBeforePush($, braked.ref)
      if (!isLetThrough) {
        return { deny: HELD }
      }
    }
    const result = await next(e)
    if (result.deny === undefined && !result.isError) {
      await noticeShipped($).catch(() => undefined)
    }

    return result
  }).catch(async ($, e, next) => {
    const braked = await brakedRun($, e.command).catch(() => 'unread' as const)

    return braked !== null ? { deny: BRAKE_FAILED } : next(e)
  })

  // `/lorvel:task-work <ref>` typed, or run by the model through the Skill tool.
  on('command.run', { command: TASK_WORK }, async ($, e, next) => {
    const ref = refIn(e.args)
    if (ref !== null) {
      await startTyped($, ref, e.args).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Skill', skill: TASK_WORK }, async ($, e, next) => {
    const args = e.args ?? ''
    const ref = refIn(args)
    if (next.origin.plugin === 'engine' && e.agentId === undefined && ref !== null) {
      await startTyped($, ref, args).catch(() => undefined)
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
    const following = await read($, run)
    const repoDefault = await read($, repo)
    const status = await read($, session)
    const phase = following?.ref === now.ref ? runLine(runView(following, repoDefault, status)) : null

    return bandView($.ui.resolve(e), actionsFor($), now, known[now.ref], phase)
  })
}
