// The values the lorvel plugin keeps in `$.state`, and the task shapes they
// hold. The band above the prompt (hooks/band/) is the one module that keeps any.

export type StatusCategory = 'todo' | 'in_progress' | 'completed' | 'dropped'

/** The fields of a task, or of one of its subtasks, that the band reads. */
export type TaskFields = {
  id: string
  ref: string
  url: string
  title: string
  status: StatusCategory
  status_def: { slug: string; label: string }
}

/** A top-level task as `get_task` returns it: its subtasks in implementation order. */
export type TopTask = TaskFields & { subtasks: readonly TaskFields[] }

/**
 * Where the band stands: `waiting` for a Lorvel call to name the server of
 * `key`, `reading` the task for the first time, `ready` with `top` read, or
 * `unreachable` when the first read failed (`reason` says why).
 */
export type BandPhase = 'waiting' | 'reading' | 'ready' | 'unreachable'

export type BandState = {
  /** The ref the last command named, in capitals: the task or one of its subtasks. */
  ref: string
  /** Its project key: `LO` of `LO-12`. */
  key: string
  /** The top-level task last read: `ref` itself, or its parent. */
  top: TopTask | null
  phase: BandPhase
  reason: string | null
}

declare module 'claude-code' {
  interface PluginState {
    lorvel: {
      /** The task on the band, or null before a command named one. */
      band: BandState | null
    }
  }
}
