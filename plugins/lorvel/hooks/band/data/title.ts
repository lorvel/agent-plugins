// The session title the band asks for: the ref and title of its top-level
// task, cut to fit a sidebar row; and who set the title the session has now,
// as far as the band can tell (LO-728).
import type { TaskFields } from '../../../types'
import { jsonOf } from './parse'
import { messageOf } from './read'

/** The most characters, counted by code point, a title the band sets may have. */
export const TITLE_MAX = 60

/** What stands between the ref and the task's title. */
const JOIN = ' · '

/** A title that opens the way the band writes one: `LO-12 · `, or the bare ref of a task with no title. */
const BAND_TITLE = /^[A-Z][A-Z0-9]*-\d+(?: · |$)/

/**
 * Who set a session's title, as the desktop app says: the app itself, Claude
 * (`set_session_title`), the person, or nobody yet. The app keeps a title
 * that /rename set as one of its own.
 */
export type TitleSource = 'auto' | 'agent' | 'user' | 'none'

/** The session's title and who set it, as the desktop app answers; `source` null when its label does not say. */
export type DesktopTitle = { title: string; source: TitleSource | null }

/**
 * The desktop app's server of session tools, and how its `get_session` label
 * names who set a title other than the person: `"<title>" (auto-generated
 * title), folder …`. A title the person set has no such mark: `"<title>", folder …`.
 */
export const DESKTOP_SESSIONS = 'ccd_session_mgmt'
const MARKS: ReadonlyArray<[string, TitleSource]> = [
  [' (auto-generated title)', 'auto'],
  [' (title set by an agent)', 'agent'],
  ['', 'user'],
]

/** What follows the quoted title and its mark in a label. */
const FOLDER = ', folder '

/**
 * How the engine words its refusal of every command a plugin runs once the
 * person has stopped a turn, until they send input again (2.1.341):
 * `$.command.run: the session was stopped and nobody has sent input since`.
 */
const STOPPED = 'the session was stopped'

/**
 * `<REF> · <title>`, with the title's runs of white space made one space. Too
 * long, it is cut at the last space that leaves room for `…`, or within the word
 * when the title has no such space.
 */
export function titleFor(task: Pick<TaskFields, 'ref' | 'title'>): string {
  const name = task.title.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (name === '') {
    return task.ref
  }
  const whole = Array.from(`${task.ref}${JOIN}${name}`)
  if (whole.length <= TITLE_MAX) {
    return whole.join('')
  }
  const kept = whole.slice(0, TITLE_MAX - 1)
  // The space where the cut falls, or the last one within the title.
  const at = whole[TITLE_MAX - 1] === ' ' ? kept.length : kept.lastIndexOf(' ')
  const start = Array.from(`${task.ref}${JOIN}`).length
  const head = at > start ? kept.slice(0, at) : kept

  return `${head.join('').trimEnd()}…`
}

/**
 * Whether a title has the band's shape. A session resumed in a new process
 * keeps the title the band set, but not the band's memory of setting it.
 */
export function isBandTitle(title: string): boolean {
  return BAND_TITLE.test(title)
}

/**
 * How the band sets a title: the engine's /rename, or the desktop app's
 * `set_session_title`, which also moves a title the person set on the app's
 * sidebar, where /rename does not. Called by a plugin, the app asks nobody
 * (app 2.1.345), so the band asks first (LO-729).
 */
export type TitleRoute = 'rename' | 'set'

/**
 * What the band does about the session's title: `keep` it, when it is the one
 * the band wants already; `leave` it; or `change` it by `route`, asking the
 * person first when `ask`.
 */
export type TitleChoice = { kind: 'keep' } | { kind: 'leave' } | { kind: 'change'; route: TitleRoute; ask: boolean }

/** What `titleChoice` decides from. */
export type TitleFacts = {
  /** The title the band's task asks for. */
  want: string
  /**
   * Where the session draws: the desktop app, elsewhere, or nowhere, as a -p
   * run. A desktop session the person has left for another draws on no
   * surface, yet is the desktop app's while the app answers for it.
   */
  where: 'desktop' | 'terminal' | null
  /** Whether a surface draws the session: false for a desktop session nobody views. */
  isViewed: boolean
  /** The title the classic hooks or the last /rename showed; null for none. */
  seen: string | null
  /** The title the band last set; null before it set one. */
  own: string | null
  /** The title the person last gave with /rename; null while they gave none. */
  mine: string | null
  /** The title the person said no to; null while they said no to none. */
  declined: string | null
  /** In the desktop app, its title and who set it; null when the app does not answer. */
  desktop: DesktopTitle | null
}

/**
 * Whether the band changes the session's title to `want`, how, and whether it
 * asks the person first (LO-729).
 *
 * The band's own title, and one nobody set, it changes without asking: the
 * title it set last; one of its shape, which a resumed session keeps; in the
 * desktop app, one the app set or one the app does not say who set. A title
 * the person or another agent set it changes only once the person says yes,
 * and one they said no to it leaves. Which is which: in the desktop app, its
 * word; elsewhere, only the band's own and a session with none count as free.
 * A title the person gave with /rename is theirs, though it has the band's
 * shape, and though the desktop app counts it as one it set.
 *
 * In a desktop session nobody views, the band changes what it changes without
 * asking, and asks nothing: the question waits for the person to come back
 * (LO-731).
 */
export function titleChoice(facts: TitleFacts): TitleChoice {
  const { want, where, isViewed, seen, own, mine, declined, desktop } = facts
  if (where === null) {
    return { kind: 'leave' }
  }
  const title = desktop?.title ?? seen
  if (title === want) {
    return { kind: 'keep' }
  }
  const isMine = mine !== null && title === mine
  const ask = (route: TitleRoute): TitleChoice => (declined === want || !isViewed ? { kind: 'leave' } : { kind: 'change', route, ask: true })
  if (where === 'terminal' || desktop === null) {
    if (isMine) {
      return ask('rename')
    }
    const isFree = title === null || title === own || isBandTitle(title)

    return where === 'terminal' && !isFree ? ask('rename') : { kind: 'change', route: 'rename', ask: false }
  }
  const named = desktop.title
  switch (desktop.source) {
    case 'auto':
    case 'none':
    case null:
      return isMine ? ask('rename') : { kind: 'change', route: 'rename', ask: false }
    case 'agent':
      return named === own || isBandTitle(named) ? { kind: 'change', route: 'set', ask: false } : ask('set')
    case 'user':
      return named === own ? { kind: 'change', route: 'set', ask: false } : ask('set')
  }
}

/**
 * The session's title and who set it, read from the text of the desktop app's
 * `get_session` answer; null when the text is not such an answer.
 */
export function sessionIn(text: string): DesktopTitle | null {
  const value = jsonOf(text)
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { title, label } = value as Record<string, unknown>
  if (typeof title !== 'string' || typeof label !== 'string') {
    return null
  }

  return { title, source: sourceOf(title, label) }
}

/** Who set `title`, by the mark its label puts after it; null when the label has none this knows. */
function sourceOf(title: string, label: string): TitleSource | null {
  if (title.trim() === '') {
    return 'none'
  }
  const quoted = `"${title}"`
  if (label.startsWith(quoted)) {
    const rest = label.slice(quoted.length)

    return MARKS.find(([mark]) => rest.startsWith(`${mark},`))?.[1] ?? null
  }
  // A label that writes the title otherwise, as escaped for a quote in it: the
  // mark is found by the quote that closes the title and the folder after it.
  return MARKS.find(([mark]) => label.includes(`"${mark}${FOLDER}`))?.[1] ?? null
}

/**
 * Whether the engine refused a command only because the person stopped a turn
 * and has sent nothing since: a wait, not a refusal of the command.
 */
export function isStopped(error: unknown): boolean {
  return messageOf(error).includes(STOPPED)
}
