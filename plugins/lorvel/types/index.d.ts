// The type contract of the plugin's $.state: every value the task panel keeps.
// Task fields follow the answers of the Lorvel MCP tools (`list_tasks`, `get_task`).

export type StatusCategory = 'todo' | 'in_progress' | 'completed' | 'dropped'

export type StatusDef = { slug: string; label: string }

/** Subtasks done out of all; null for a task with no subtasks. */
export type Rollup = { completed: number; total: number }

export type SubtaskRow = {
  ref: string
  title: string
  url: string
  status: StatusCategory
  status_def: StatusDef
}

export type LogEntry = { created_at: string; note: string }

/** A task as every Lorvel answer carries it. */
export type TaskRow = {
  id: string
  ref: string
  title: string
  url: string
  status: StatusCategory
  status_def: StatusDef
  parent_id: string | null
  rollup: Rollup | null
}

/** A task as `get_task` answers it: subtasks in the order they are worked, newest log entry last. */
export type TaskDetail = TaskRow & {
  plan: string | null
  subtasks: SubtaskRow[]
  progress_log: LogEntry[]
}

/** What the panel knows of one task: the whole of it, or the row an answer carried. */
export type KnownTask = TaskRow | TaskDetail

/** Which screen the pane shows, and for which task. */
export type Screen = 'list' | 'detail'
export type PanelView = { screen: Screen; ref: string | null }

/**
 * The task this session works on, and what said so: a command holds it until
 * the next command, a Lorvel call only moves it while no command has spoken.
 */
export type Current = { ref: string; by: 'command' | 'call' } | null

/** The open tasks the list shows: top-level ones, in progress first. */
export type TaskList = { rows: TaskRow[]; hasMore: boolean }

/** A read the panel makes itself: the list, or one task by its ref. */
export type Fetch =
  | { kind: 'idle' }
  | { kind: 'loading'; what: string }
  | { kind: 'error'; what: string; message: string }

declare module 'claude-code' {
  interface PluginState {
    lorvel: {
      view: PanelView
      server: string | null
      current: Current
      tasks: Record<string, KnownTask>
      list: TaskList | null
      fetch: Fetch
    }
  }
}
