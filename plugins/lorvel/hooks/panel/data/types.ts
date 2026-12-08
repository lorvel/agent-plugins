// What the panel reads about tasks. Field names follow the Lorvel MCP tools'
// answers (`list_tasks`, `get_task`), so the real source only has to map
// `parent_id` to the parent's ref and keep the newest log entry.
import type { PanelView, Stop2 } from '../../../types'

export type StatusCategory = 'todo' | 'in_progress' | 'completed' | 'dropped'

export type StatusDef = { slug: string; label: string }

export type Rollup = { completed: number; total: number }

export type SubtaskRow = {
  ref: string
  title: string
  url: string
  status: StatusCategory
  status_def: StatusDef
}

export type LogEntry = { created_at: string; note: string }

export type TaskRow = {
  ref: string
  title: string
  url: string
  status: StatusCategory
  status_def: StatusDef
  parent_ref: string | null
  rollup: Rollup | null
}

export type TaskDetail = TaskRow & {
  plan: string | null
  subtasks: SubtaskRow[]
  progress_log: LogEntry[]
}

/** Where the data comes from: the person's Lorvel MCP server, as seen this session. */
export type Source =
  | { kind: 'ready'; server: string }
  | { kind: 'no-server' }
  | { kind: 'error'; server: string; message: string }

/** A run of `/lorvel:task-work` as the panel follows it. */
export type RunFixture = {
  ref: string
  /** The phase the run is in, 0–6. */
  phaseAt: number
  /** True while the run waits on the person at that phase's gate. */
  isWaiting: boolean
  stop2: Stop2
  isAuto: boolean
  isBrakeOn: boolean
}

/** One state of the prototype: what the source answers and where the pane opens. */
export type Scenario = {
  id: string
  label: string
  source: Source
  /** Refs the task list shows, in order. */
  list: string[]
  start: PanelView
  run: RunFixture | null
}
