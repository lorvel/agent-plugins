// What every drawing function takes: the elements of the surface drawing it,
// the state it draws, and the actions its buttons call. Drawing functions are
// pure: they read the model and call actions, and never touch $.
import type { Elements } from 'claude-code'

import type { Current, Fetch, KnownTask, PanelView, TaskList } from '../data'

/** The elements every surface carries that the panel draws with. */
export type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button' | 'Link' | 'Progress'>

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
}

export type PanelActions = {
  showList: () => Promise<void>
  openTask: (ref: string) => Promise<void>
  /** Reads again what the pane shows: the list, or the open task. */
  refresh: () => Promise<void>
  openPanel: () => Promise<void>
}

/** What `Fetch.what` holds while the list is read; a task's read holds its ref. */
export const LIST_FETCH = 'list'

/** Below this many cells the pane stacks what it would put side by side. */
export const NARROW_COLUMNS = 56

export function isFetching(model: PanelModel, what: string): boolean {
  return model.fetch.kind === 'loading' && model.fetch.what === what
}
