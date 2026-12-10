// What the band shows, worked out from what the band holds. Pure: no `$`.
import type { BandState, TaskFields, TopTask } from '../../../types'

/** Subtasks done out of those that count: a dropped one counts in neither. */
export type Progress = { done: number; total: number }

export type Band =
  | {
      kind: 'task'
      task: TaskFields
      /** Null when the task has no subtask that counts. */
      progress: Progress | null
      /** Its subtasks in progress, in implementation order. */
      working: readonly TaskFields[]
    }
  /** A command named the task and no Lorvel call has named its server yet. */
  | { kind: 'waiting'; ref: string }
  /** The engine refuses to read the task before `server` answers, as while it still connects. */
  | { kind: 'connecting'; ref: string; server: string }
  /** The server is known and the task could not be read: `reason` says why. */
  | { kind: 'unreachable'; ref: string; reason: string }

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

/**
 * The band to draw, or null for none: before any command named a task, and
 * while its first read is under way. A task read once stays on the band while
 * it is read again, and so does the wait on a server while a call of Claude's
 * reads.
 */
export function bandFrom(state: BandState | null): Band | null {
  if (state === null) {
    return null
  }
  if (state.top !== null) {
    return bandOf(state.top)
  }
  if (state.phase === 'waiting') {
    return { kind: 'waiting', ref: state.ref }
  }
  const connecting = state.connecting ?? null
  if (connecting !== null && (state.phase === 'connecting' || state.phase === 'reading')) {
    return { kind: 'connecting', ref: state.ref, server: connecting.server }
  }
  if (state.phase === 'unreachable') {
    return { kind: 'unreachable', ref: state.ref, reason: state.reason ?? 'no answer' }
  }

  return null
}
