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
//
// The session takes the band's top-level task for its title, `LO-12 · <title>`,
// once the session falls idle (LO-728). A title the person or another agent set
// is changed only once the person says yes, asked once for each task (LO-729):
// in the desktop app, one the app says it did not set, or one they gave with
// /rename; elsewhere, one that is not the band's.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface, Timer, ToolCallResult } from 'claude-code'

import type { BandPhase, BandState, CopyFlash, TitleState } from '../../types'
import {
  COMMANDS,
  CREATE,
  DESKTOP_SESSIONS,
  LORVEL_CALL,
  Unreached,
  callOf,
  isClosed,
  isStopped,
  isWrite,
  keyOf,
  laterRefsIn,
  messageOf,
  namedIn,
  readTop,
  refIn,
  sessionIn,
  storeKey,
  titleChoice,
  titleFor,
  touches,
} from './data'
import type { DesktopTitle, TitleChoice, TitleRoute } from './data'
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

/**
 * The session title the band last saw, the one it last set, and the one the
 * person gave. Kept in `$.state`, so a reload does not take the band's own
 * title for the person's.
 */
const titled = atom({ plugin: 'lorvel', key: 'titled' } as const, { own: null, seen: null, mine: null, declined: null } as TitleState)

/** What the band notes after a /rename with no name: a title it did not set. */
const RENAMED = '/rename'

/** How many times in a row the engine may refuse a title before the band stops trying it. */
const RENAME_TRIES = 3

/**
 * The title a change of the band's is set to make, from the idle that decides
 * until the engine or the app answers. A reload drops it with the timer, so the
 * next idle tries again.
 */
let renaming: string | null = null

/** The title last refused, by the engine or the desktop app, and how many times in a row. */
let refusals = { want: '', count: 0 }

/**
 * The title the band is asking the person about, from the idle that asks until
 * they answer: one question at a time. A reload drops it, and the next idle
 * asks again.
 */
let asking: string | null = null

/**
 * The title the person last said yes to, until the band sets it or asks about
 * another. A change the engine or the app refused is tried again at a later
 * idle without asking again; a reload drops it, and the band asks again.
 */
let agreed: string | null = null

/**
 * Whether the session was idle when it last said what it was doing. A session
 * starts idle, and so does a reload, which raises a busy or waiting state again
 * (LO-731).
 */
let isIdle = true

/**
 * The answers the band offers when it asks to set a title. Keeping it comes
 * first: a key pressed as the question shows picks the first (LO-729).
 */
const KEEP = 'Keep current title'
const RENAME_IT = 'Rename'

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

/** The title a classic hook says the session has: null for none. */
async function see($: EngineInterface, title: string | null) {
  await update($, titled, (state): TitleState => ({ ...state, seen: title }))
}

/** /rename ran with `args`: the person's own, unless a plugin ran it. */
async function renamed($: EngineInterface, args: string, isPersons: boolean) {
  const title = args.trim() || RENAMED
  await update($, titled, (state): TitleState => ({ ...state, seen: title, mine: isPersons ? title : state.mine }))
}

/** The session's title and who set it, by the desktop app's word; null when the app does not answer. */
async function desktopTitle($: EngineInterface): Promise<DesktopTitle | null> {
  try {
    const result = await $.mcp.call(DESKTOP_SESSIONS, 'get_session', { session_id: 'self' })

    return result.isError ? null : sessionIn(result.content.map(block => block.text ?? '').join(''))
  } catch {
    return null
  }
}

/** The title the band's task asks for, or null while the band has read none. */
async function wanted($: EngineInterface): Promise<string | null> {
  const now = await read($, band)

  return now?.top != null ? titleFor(now.top) : null
}

/**
 * What the band does about the session's title, wanting `want`, and the title
 * the session has now, as far as the band knows. `titleChoice` decides, from
 * what the band has seen and, in the desktop app, the app's word on who set the
 * title; a title the band saw is `want` already needs no word.
 */
async function decide($: EngineInterface, state: TitleState, want: string): Promise<{ choice: TitleChoice; current: string | null }> {
  if (state.seen === want) {
    return { choice: { kind: 'keep' }, current: want }
  }
  // A desktop session the person has left for another draws on no surface, as a
  // -p run does; the app still answers for it (LO-731).
  const surfaces = await $.session.surfaces()
  const isViewed = surfaces.length > 0
  const desktop = isViewed && !surfaces.includes('desktop') ? null : await desktopTitle($)
  const where = isViewed ? (surfaces.includes('desktop') ? 'desktop' : 'terminal') : desktop === null ? null : 'desktop'
  const facts = { want, where, isViewed, seen: state.seen, own: state.own, mine: state.mine, declined: state.declined ?? null, desktop } as const

  return { choice: titleChoice(facts), current: desktop?.title ?? state.seen }
}

/**
 * The session fell idle: its title becomes the band's top-level task, once the
 * band has read it, as `decide` allows, asking the person first where it says
 * to. One change and one question run at a time, set apart from the hook: the
 * engine refuses a command its turn would wait on.
 */
async function retitle($: EngineInterface) {
  const want = await wanted($)
  if (want === null || renaming === want || asking !== null) {
    return
  }
  const state = await read($, titled)
  if (state.own === want || state.declined === want || (refusals.want === want && refusals.count >= RENAME_TRIES)) {
    return
  }
  const { choice, current } = await decide($, state, want)
  if (choice.kind === 'keep') {
    await update($, titled, (now): TitleState => ({ ...now, own: want }))

    return
  }
  // Another idle may have set the same change, or a question, while this one read.
  if (choice.kind === 'leave' || renaming === want || asking !== null) {
    return
  }
  const { route } = choice
  if (choice.ask && agreed !== want) {
    asking = want
    $.clock.after(0, () => {
      void confirm($, want, route, current).catch(() => undefined)
    })

    return
  }
  renaming = want
  $.clock.after(0, () => {
    void change($, want, route, state.mine).catch(() => undefined)
  })
}

/**
 * Asks the person whether the session's title, `current`, becomes `want`. A
 * yes sets it by `route`, unless the band has moved to another task while they
 * thought. Any other answer is a no: `Keep current title`, words typed under
 * Other (the desktop app's question has no other way out), or the question
 * closed, as Esc does in the terminal. After a no the band asks again only for
 * another task. A question the engine refused because the person stopped a turn
 * is asked again at the next idle.
 */
async function confirm($: EngineInterface, want: string, route: TitleRoute, current: string | null) {
  agreed = null
  try {
    const question = current === null || current === RENAMED ? `Rename this session to "${want}"?` : `Rename this session from "${current}" to "${want}"?`
    let answer: string
    try {
      answer = await $.ui.ask(question, { options: [KEEP, RENAME_IT], header: 'Title' })
    } catch (error) {
      if (!isStopped(error)) {
        await update($, titled, (now): TitleState => ({ ...now, declined: want }))
      }

      return
    }
    if (answer !== RENAME_IT) {
      await update($, titled, (now): TitleState => ({ ...now, declined: want }))

      return
    }
    agreed = want
    if ((await wanted($)) !== want) {
      return
    }
    const state = await read($, titled)
    await change($, want, route, state.mine)
  } finally {
    if (asking === want) {
      asking = null
    }
  }
}

/**
 * Sets the session's title to `want` by `route`, unless the band has moved to
 * another task or the person has named the session since `mine` was read. Once
 * set, the title is the band's, and neither a yes nor a no the person gave
 * before holds any longer: the next title they give is asked about again, and
 * a task they said no to is free once the title is the band's. Refused, the
 * next idle tries again, up to
 * RENAME_TRIES times in a row. After a turn the person stopped, the engine
 * refuses /rename until they send input: the idle after their next turn tries
 * again, uncounted.
 */
async function change($: EngineInterface, want: string, route: TitleRoute, mine: string | null) {
  try {
    const state = await read($, titled)
    if (state.mine !== mine || (await wanted($)) !== want) {
      return
    }
    try {
      if (route === 'rename') {
        await $.command.run({ command: 'rename', args: want })
      } else {
        const result = await $.mcp.call(DESKTOP_SESSIONS, 'set_session_title', { session_id: 'self', title: want })
        if (result.isError) {
          throw new Error(result.content.map(block => block.text ?? '').join(''))
        }
      }
    } catch (error) {
      if (!isStopped(error)) {
        refusals = { want, count: refusals.want === want ? refusals.count + 1 : 1 }
      }

      return
    }
    refusals = { want: '', count: 0 }
    agreed = null
    await update($, titled, (now): TitleState => ({ ...now, own: want, seen: want, declined: null }))
  } finally {
    if (renaming === want) {
      renaming = null
    }
  }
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

  // The session's title (LO-728). The classic hooks say which title the session
  // has, and so does the person's own /rename, which reaches no classic hook; an
  // idle session takes the band's task for its title.
  on('classic.SessionStart', async ($, e, next) => {
    void see($, e.session_title || null).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.UserPromptSubmit', async ($, e, next) => {
    void see($, e.session_title || null).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  // A /rename the band runs itself never reaches this hook; one another plugin
  // runs is not the person's.
  on('command.run', { command: 'rename' }, async ($, e, next) => {
    void renamed($, e.args, e.origin.kind !== 'plugin').catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.state', async ($, e, next) => {
    isIdle = e.status === 'idle'
    if (isIdle) {
      void retitle($).catch(() => undefined)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The person is back in a desktop session they had left: what the band would
  // not ask while nobody viewed it is asked now, if the session is idle; a busy
  // one waits for its next idle (LO-731). The engine lists the surface before it
  // raises this.
  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    if (isIdle) {
      void retitle($).catch(() => undefined)
    }

    return result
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
