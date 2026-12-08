// What every drawing function takes: the elements of the surface drawing it,
// the state it draws, and the actions its buttons call. Drawing functions are
// pure: they read the model and call actions, and never touch $.
import type { Elements } from 'claude-code'

import type { LaunchChoice, RepoDefault, Run, Sending, SessionStatus } from '../../../types'
import type { Current, Fetch, KnownTask, PanelView, TaskList } from '../data'

/** The elements every surface carries that the panel draws with. */
export type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button' | 'Link' | 'Progress' | 'Select'>

export type PanelModel = {
  /** The Lorvel server the panel reads; null until a Lorvel call names one. */
  server: string | null
  view: PanelView
  current: Current
  /** Every task the panel has read or seen in an answer, by ref. */
  tasks: Record<string, KnownTask>
  list: TaskList | null
  fetch: Fetch
  /** Cells across the pane's body. */
  columns: number
  /** `$.clock.now()` as the drawing started: what «3 h ago» counts from. */
  now: number
  /** The launch sheet's choice for the run it would start. */
  launch: LaunchChoice
  /** STOP-2 as this repository sets it, read when the sheet opens. */
  repo: RepoDefault
  /** The command a button sent and the session has not taken yet, or that was refused. */
  sending: Sending
  session: SessionStatus
  /** The run of /lorvel:task-work the panel follows, the last one it saw start. */
  run: Run | null
}

export type PanelActions = {
  showList: () => Promise<void>
  openTask: (ref: string) => Promise<void>
  /** Reads again what the pane shows: the list, or the open task. */
  refresh: () => Promise<void>
  openPanel: () => Promise<void>
  /** Opens Work's launch sheet: it runs nothing until Run. */
  work: (ref: string) => Promise<void>
  setStop2: (value: string) => Promise<void>
  toggleAuto: () => Promise<void>
  /** The brake before push, for a run with `--auto`. */
  toggleBrake: () => Promise<void>
  /** Sends `/lorvel:task-work` with the sheet's flags, and pins the band to the task. */
  run: (ref: string) => Promise<void>
  /** Leaves the launch sheet for the screen that opened it. */
  cancel: () => Promise<void>
  plan: (ref: string) => Promise<void>
  split: (ref: string) => Promise<void>
  /** Clears what a refused command left on screen. */
  dismiss: () => Promise<void>
  /** Shows the run of /lorvel:task-work on this task. */
  showRun: (ref: string) => Promise<void>
}

/** What `Fetch.what` holds while the list is read; a task's read holds its ref. */
export const LIST_FETCH = 'list'

/** Below this many cells the pane stacks what it would put side by side. */
export const NARROW_COLUMNS = 56

export function isFetching(model: PanelModel, what: string): boolean {
  return model.fetch.kind === 'loading' && model.fetch.what === what
}

/** Whether a button may send now: nothing sent is still waiting for the session. */
export function canSend(model: PanelModel): boolean {
  return model.sending?.state !== 'queued'
}
