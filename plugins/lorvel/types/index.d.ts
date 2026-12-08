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

/**
 * Which screen the pane shows, and for which task: `launch` is Work's launch
 * sheet, and `from` the task whose screen opened it, where Cancel and Run go back;
 * `running` follows the run of /lorvel:task-work on that task.
 */
export type Screen = 'list' | 'detail' | 'launch' | 'running'
export type PanelView = { screen: Screen; ref: string | null; from?: string }

/** STOP-2 on the launch sheet: the repository's default, `--plan`, or `--no-plan`. */
export type Stop2 = 'repo' | 'plan' | 'no-plan'

/**
 * What the launch sheet holds for one run. `--auto` starts off every time the
 * sheet opens: it is the person's say-so for one run, never remembered. The
 * brake before push comes with `--auto`, on each time the sheet opens; it is no
 * flag, and the command sent does not carry it.
 */
export type LaunchChoice = { stop2: Stop2; isAuto: boolean; isBrakeOn: boolean }

/**
 * STOP-2 as this repository sets it, read through the lorvel loader: on, by the
 * `.lorvel/` files named; off; or unknown, when the loader could not be run or
 * printed anything but its own fixed lines.
 */
export type RepoDefault = { kind: 'reading' } | { kind: 'on'; files: string } | { kind: 'off' } | { kind: 'unknown' }

/**
 * The command a button sent, as the person would type it: `queued` from the
 * press until the session takes it, `failed` when it was refused.
 */
export type Sending = { line: string; state: 'queued' } | { line: string; state: 'failed'; message: string } | null

/** What the session is doing, as its last `session.state` said. */
export type SessionStatus = 'busy' | 'waiting' | 'idle'

/**
 * The task this session works on, and what said so: a command holds it until
 * the next command, a Lorvel call only moves it while no command has spoken.
 */
export type Current = { ref: string; by: 'command' | 'call' } | null

/** Where a run of /lorvel:task-work came from: the panel's Run, or typed (the model's Skill call too). */
export type RunSource = 'panel' | 'typed'

/** The brake before `git push`: off for this run, armed, or asking the person now. */
export type Brake = 'off' | 'armed' | 'asking'

/**
 * What the panel has seen of a run, each from the first time it saw it: the
 * model reading the task, asking the person, the work started (a
 * `log_progress` left the task in progress), files edited, a review run, the
 * task handed over (a later `log_progress` moved it to another in-progress
 * def), a commit or a push that went through.
 */
export type RunMarks = {
  read: boolean
  asked: boolean
  started: boolean
  edited: boolean
  reviewed: boolean
  handedOver: boolean
  shipped: boolean
}

/**
 * A run of /lorvel:task-work the panel follows, from the tool calls it can see.
 * `isTaken`: the session took the command (a typed one at once). `hasRun`: the
 * session has been busy since; from then on a session not busy means the run
 * waits on the person. `startDef`: the in-progress def the run's first
 * `log_progress` left the task on. `end`: the task closed, which ends the run.
 */
export type Run = {
  ref: string
  line: string
  source: RunSource
  stop2: Stop2
  isAuto: boolean
  brake: Brake
  marks: RunMarks
  startDef: string | null
  isTaken: boolean
  hasRun: boolean
  end: 'completed' | 'dropped' | null
}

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
      launch: LaunchChoice
      repo: RepoDefault
      sending: Sending
      session: SessionStatus
      run: Run | null
    }
  }
}
