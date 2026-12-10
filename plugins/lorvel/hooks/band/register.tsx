// The band above the prompt: the Lorvel task this session works on, always the
// top-level one, with how far its subtasks have got. It reads the person's
// Lorvel server through the session's own connection, and writes nothing to
// it; in the desktop app, a copy icon puts a ref on the clipboard.
//
// Only a command puts a task on the band, typed or run by Claude through the
// Skill tool: /lorvel:task-work, /lorvel:task-plan or /lorvel:task-split with a
// ref, or /lorvel:task-create with the task it creates, when the band has none
// or the one on it has closed. Claude's other Lorvel calls never move it. They
// name the server a project's tasks live on, and a write to the task on the
// band, or to one of its subtasks, has it read again; so does the end of each
// turn. A first read that the engine refuses before the server answers, as
// while that server still connects as the session opens, shows
// `Connecting to <server>…` and is tried again every two seconds; still refused
// 30 seconds after the first, it shows why, as a failed read does (LO-717).
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface, Timer, ToolCallResult } from 'claude-code'

import type { BandPhase, BandState, CopyFlash } from '../../types'
import { COMMANDS, CREATE, LORVEL_CALL, Unreached, callOf, isClosed, isWrite, keyOf, laterRefsIn, messageOf, namedIn, readTop, refIn, storeKey, touches } from './data'
import { bandFrom, bandView } from './ui'
import type { Copy } from './ui'

const band = atom({ plugin: 'lorvel', key: 'band' } as const, null as BandState | null)

/** The copy icon's last answer, while the band shows it. */
const copied = atom({ plugin: 'lorvel', key: 'copied' } as const, null as CopyFlash | null)

/**
 * Whether a run of /lorvel:task-create waits for the task it creates. Kept in
 * `$.state`, so a reload during the run does not forget it.
 */
const creating = atom({ plugin: 'lorvel', key: 'creating' } as const, false as boolean)

/** How long the tick shows after a copy, and the reason after one that failed. */
const COPIED_MS = 1_500
const FAILED_MS = 4_000

/**
 * How long the band waits on a server the engine refuses its first read of,
 * from the first refusal, and how often it reads again meanwhile.
 */
const CONNECT_MS = 30_000
const RETRY_MS = 2_000

/** The phases in which a Lorvel call of Claude's that names the band's project starts a read. */
const UNREAD: readonly BandPhase[] = ['waiting', 'connecting', 'unreachable']

/**
 * How many reads this session has started. Reads can answer out of order: only
 * the one started last writes what it read, so an older answer never lands on
 * a newer one.
 */
let started = 0

/** The read set to run again while the band waits on a server: one at a time. */
let retrying: Timer | null = null

/** The server a project's tasks were last seen on, on this machine, or null. */
async function serverFor($: EngineInterface, key: string): Promise<string | null> {
  try {
    const stored = await $.store.get(storeKey(key))

    return typeof stored === 'string' ? stored : null
  } catch {
    return null
  }
}

/** Keeps the server of a project's tasks for the next session: a failed write only loses that. */
async function learn($: EngineInterface, key: string, server: string) {
  try {
    const known = await $.store.get(storeKey(key))
    if (known !== server) {
      await $.store.set(storeKey(key), server)
    }
  } catch {
    // This session still reads from `server`; only the next one starts without it.
  }
}

/**
 * Reads the top-level task of the band's ref, while that ref is still the one
 * on the band. A failed read keeps a task already read; with none, the band
 * says why it could not read one, or, while the engine refuses the read before
 * the server answers, waits on that server and reads again. A read another one
 * started after it writes nothing.
 */
async function load($: EngineInterface, ref: string, server: string) {
  const now = await read($, band)
  if (now === null || now.ref !== ref) {
    return
  }
  started += 1
  const ticket = started
  const target = now.top?.ref ?? ref
  try {
    const top = await readTop($, server, target)
    if (ticket !== started) {
      return
    }
    await update($, band, (state): BandState | null =>
      state?.ref === ref ? { ...state, top, phase: 'ready', reason: null, connecting: null } : state,
    )
  } catch (error) {
    if (ticket !== started) {
      return
    }
    const reason = messageOf(error)
    // A clock that fails leaves a phase to write all the same.
    const at = await $.clock.now().catch(() => Date.now())
    let isWaiting = false
    await update($, band, (state): BandState | null => {
      isWaiting = false
      if (state?.ref !== ref || state.top !== null) {
        return state
      }
      // The wait runs from the first refusal on this server, across reads.
      const since = state.connecting?.server === server ? state.connecting.since : at
      isWaiting = error instanceof Unreached && at - since < CONNECT_MS

      return isWaiting
        ? { ...state, phase: 'connecting', reason, connecting: { server, since } }
        : { ...state, phase: 'unreachable', reason, connecting: null }
    })
    if (isWaiting) {
      retryLater($, ref, server)
    }
  }
}

/** Sets the band's next read of `ref` on `server`, in place of one already set. */
function retryLater($: EngineInterface, ref: string, server: string) {
  retrying?.cancel()
  retrying = $.clock.after(RETRY_MS, () => {
    retrying = null
    void retry($, ref, server).catch(() => undefined)
  })
}

/** A read set while the band waited on a server comes due: it runs if the band still waits for `ref`. */
async function retry($: EngineInterface, ref: string, server: string) {
  const now = await read($, band)
  if (now?.ref === ref && now.phase === 'connecting') {
    await load($, ref, server)
  }
}

/**
 * A reload drops timers: a band still waiting on a server has its next read
 * set again. A wait older than its window, as one kept from a session that is
 * resumed later, starts over, so the next refusal does not end it at once.
 */
async function resume($: EngineInterface) {
  const now = await read($, band)
  const connecting = now?.connecting ?? null
  if (now === null || now.phase !== 'connecting' || connecting === null) {
    return
  }
  const at = await $.clock.now()
  if (at - connecting.since >= CONNECT_MS) {
    await update($, band, (state): BandState | null =>
      state?.ref === now.ref && state.phase === 'connecting' ? { ...state, connecting: { server: connecting.server, since: at } } : state,
    )
  }
  retryLater($, now.ref, connecting.server)
}

/**
 * A command named `ref`: it goes on the band. A ref that is the task already on
 * the band, or one of its subtasks, keeps that task drawn while it is read again.
 * `known` is a server the caller has just seen answer for that project, should
 * the store not hold one.
 */
async function pin($: EngineInterface, ref: string, known: string | null = null) {
  const key = keyOf(ref)
  const server = (await serverFor($, key)) ?? known
  const now = await read($, band)
  const top = now?.top != null && touches(now.top, [ref]) ? now.top : null
  const phase: BandPhase = top !== null ? 'ready' : server === null ? 'waiting' : 'reading'
  // The same ref named again while the band waits on its server: the wait goes on, and shows.
  const connecting = now?.ref === ref && top === null ? (now.connecting ?? null) : null
  await update($, band, (): BandState => ({ ref, key, top, phase, reason: null, connecting }))
  if (server !== null) {
    await load($, ref, server)
  }
}

/**
 * The task a command's arguments name: their first word that is not a flag,
 * when it is a ref; else the first ref-shaped word further along whose
 * project's server is known, so that free text such as `ISO-8601` is not taken
 * for a task.
 */
async function refNamed($: EngineInterface, args: string): Promise<string | null> {
  const first = refIn(args)
  if (first !== null) {
    return first
  }
  for (const ref of laterRefsIn(args)) {
    const server = await serverFor($, keyOf(ref))
    if (server !== null) {
      return ref
    }
  }

  return null
}

/**
 * One of the band's commands ran with `args`. /lorvel:task-create waits for the
 * task it creates: its arguments describe the work, and a ref-shaped word in
 * them is not its task. Any other ends that wait, and the task its arguments
 * name goes on the band; none named, the band stays.
 */
async function commandRan($: EngineInterface, command: string, args: string) {
  if (command === CREATE) {
    await update($, creating, () => true)

    return
  }
  await update($, creating, () => false)
  const ref = await refNamed($, args)
  if (ref !== null) {
    await pin($, ref)
  }
}

/**
 * Claude's create_task in the main conversation answered from `server` with
 * the task `ref`. A run of /lorvel:task-create waiting for it stops waiting,
 * and puts it on the band when the band has no task, or the one it read has
 * closed. A task not read yet may be open: it keeps its place. Says whether it
 * put it there.
 */
async function created($: EngineInterface, server: string, ref: string): Promise<boolean> {
  // Only one call ends the wait, should two answer together.
  let isWaited = false
  await update($, creating, isWaiting => {
    isWaited = isWaiting

    return false
  })
  if (!isWaited) {
    return false
  }
  const now = await read($, band)
  if (now !== null && (now.top === null || !isClosed(now.top))) {
    return false
  }
  await pin($, ref, server)

  return true
}

/**
 * One of Claude's Lorvel calls answered. Its answer names the server of its
 * task's project. A create_task in the main conversation may be the task a
 * run of /lorvel:task-create waits for. A band still waiting for that server,
 * waiting on it to connect, or that could not read its task, reads it now; a
 * write to the task on the band, or to one of its subtasks, has it read again.
 */
async function notice($: EngineInterface, input: Record<string, unknown>, result: ToolCallResult) {
  const call = callOf(String(input.tool))
  if (call === null || result.deny !== undefined || result.isError || typeof result.text !== 'string') {
    return
  }
  const named = namedIn(call.tool, result.text)
  if (named !== null) {
    await learn($, keyOf(named.ref), call.server)
    // The task it put on the band has just been read: nothing more to do.
    const isPinned = call.tool === 'create_task' && input.agentId === undefined && (await created($, call.server, named.ref))
    if (isPinned) {
      return
    }
  }
  const now = await read($, band)
  if (now === null) {
    return
  }
  if (UNREAD.includes(now.phase)) {
    if (named === null || keyOf(named.ref) !== now.key) {
      return
    }
    // Calls answered together start one read between them: the first to
    // claim the band moves it to `reading`, and the rest find it there.
    let isClaimed = false
    await update($, band, (state): BandState | null => {
      isClaimed = state?.ref === now.ref && UNREAD.includes(state.phase)

      return isClaimed && state !== null ? { ...state, phase: 'reading', reason: null } : state
    })
    if (isClaimed) {
      await load($, now.ref, call.server)
    }

    return
  }
  const isTouched =
    now.top !== null &&
    isWrite(call.tool) &&
    touches(now.top, [input.task_id, input.parent_id, named?.id, named?.ref, named?.parentId])
  if (isTouched) {
    const server = await serverFor($, now.key)
    await load($, now.ref, server ?? call.server)
  }
}

/**
 * The copy icon beside `ref` was pressed on `surface`: copies the bare ref,
 * then the icon says how that went until a timer takes it away. Nothing here
 * waits on the person: a press hook has ten seconds.
 */
async function copyRef($: EngineInterface, ref: string, surface: RenderSurface) {
  let reason: string | null
  try {
    const result = await $.ui.copy({ text: ref, surface })
    reason = result.isCopied ? null : result.reason
  } catch (error) {
    reason = messageOf(error)
  }
  const at = await $.clock.now()
  await update($, copied, (): CopyFlash => ({ ref, at, reason }))
  // A later press has its own timer: this one takes away only its own answer.
  $.clock.after(reason === null ? COPIED_MS : FAILED_MS, () => {
    void update($, copied, now => (now?.at === at && now.ref === ref ? null : now)).catch(() => undefined)
  })
}

/** The turn ended: the task on the band is read again, for what changed outside this session. */
async function again($: EngineInterface) {
  const now = await read($, band)
  if (now === null || now.phase === 'waiting' || now.phase === 'reading') {
    return
  }
  const server = await serverFor($, now.key)
  if (server !== null) {
    await load($, now.ref, server)
  }
}

export const register: Register = on => {
  // Every hook here only watches: should one fail, what it watched goes on as
  // if the band were not there (its `.catch` passes it through), and the reads
  // it starts run on without holding up the command, the call or the turn.
  for (const command of COMMANDS) {
    on('command.run', { command }, async ($, e, next) => {
      void commandRan($, command, e.args).catch(() => undefined)

      return next(e)
    }).catch(($, e, next) => next(e))

    on('tool.call', { tool: 'Skill', skill: command }, async ($, e, next) => {
      if (next.origin.plugin === 'engine' && e.agentId === undefined) {
        void commandRan($, command, e.args ?? '').catch(() => undefined)
      }

      return next(e)
    }).catch(($, e, next) => next(e))
  }

  // The band's own reads come back through here too, with the plugin as their
  // origin, and must move nothing: only the engine's are Claude's calls.
  on('tool.call', { tool: LORVEL_CALL }, async ($, e, next) => {
    const result = await next(e)
    if (next.origin.plugin === 'engine') {
      void notice($, e as unknown as Record<string, unknown>, result).catch(() => undefined)
    }

    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      void again($).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // A reload keeps `$.state` and drops timers: an answer still on the icon
  // would stay there for good, and a band waiting on a server would not read
  // again.
  on('session.start', async ($, e, next) => {
    await update($, copied, () => null)
    void resume($).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, band)
    const shown = bandFrom(now)
    if (e.props.hasSurvey || shown === null) {
      return next(e)
    }
    // The copy icon is the desktop app's alone (LO-714): the terminal draws no Svg.
    if (e.surface !== 'desktop') {
      return bandView($.ui.resolve(e), shown, e.props.bodyColumns, null)
    }
    const el = $.ui.resolve(e)
    const flash = await read($, copied)
    const copy: Copy = {
      Button: el.Button,
      Svg: el.Svg,
      flash,
      press: (ref, pressed) => copyRef($, ref, pressed.surface).catch(() => undefined),
    }

    return bandView(el, shown, e.props.bodyColumns, copy)
  })
}
