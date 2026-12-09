// What the band shows, worked out from a top-level task as `get_task` returns
// it. Pure: no `$`, so the demo (LO-706) and the real band (LO-707) draw from
// the same rules.

export type StatusCategory = 'todo' | 'in_progress' | 'completed' | 'dropped'

/** The fields of a task, or of one of its subtasks, that the band reads. */
export type TaskFields = {
  ref: string
  url: string
  title: string
  status: StatusCategory
  status_def: { slug: string; label: string }
}

/** A top-level task as `get_task` returns it: its subtasks in implementation order. */
export type TopTask = TaskFields & { subtasks: readonly TaskFields[] }

/** Subtasks done out of those that count: a dropped one counts in neither. */
export type Progress = { done: number; total: number }

/**
 * How the second line shows two or more subtasks in progress at once:
 * `first` shows the first in implementation order with `+N more`,
 * `each` gives every one its own line.
 */
export type WorkingStyle = 'first' | 'each'

export type Band =
  | {
      kind: 'task'
      task: TaskFields
      /** Null when the task has no subtask that counts. */
      progress: Progress | null
      /** Its subtasks in progress, in implementation order. */
      working: readonly TaskFields[]
    }
  /** A command named the task and no Lorvel call has named the server yet. */
  | { kind: 'waiting'; ref: string }
  /** The server is known and the task could not be read. */
  | { kind: 'unreachable'; ref: string }

export function bandOf(task: TopTask): Band {
  const counted = task.subtasks.filter(one => one.status !== 'dropped')
  const done = counted.filter(one => one.status === 'completed').length

  return {
    kind: 'task',
    task,
    progress: counted.length === 0 ? null : { done, total: counted.length },
    working: task.subtasks.filter(one => one.status === 'in_progress'),
  }
}
