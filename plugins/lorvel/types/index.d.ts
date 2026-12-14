// The values the lorvel plugin keeps in `$.state`, and the task shapes they
// hold. The band above the prompt (hooks/band/) is the one module that keeps any:
// the task on it, the answer of its copy icon while that shows, whether a run of
// /lorvel:task-create waits for the task it creates, and the session title it
// last saw and last set.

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
 * `key`, `reading` the task for the first time, `connecting` while the engine
 * refuses the first read before the server answers (as while the server still
 * connects) and the band reads again, `ready` with `top` read, or
 * `unreachable` when the first read failed (`reason` says why).
 */
export type BandPhase = 'waiting' | 'reading' | 'connecting' | 'ready' | 'unreachable'

/** The server the band waits on while `connecting`, and when the engine first refused a read of it (ms). */
export type Connecting = { server: string; since: number }

export type BandState = {
  /** The ref the last command named, in capitals: the task or one of its subtasks. */
  ref: string
  /** Its project key: `LO` of `LO-12`. */
  key: string
  /** The top-level task last read: `ref` itself, or its parent. */
  top: TopTask | null
  phase: BandPhase
  reason: string | null
  /**
   * Set while the band waits on a server, null otherwise. Absent from a band
   * kept before this field was: read it as null.
   */
  connecting?: Connecting | null
}

/**
 * The last press of a copy icon on the band: the ref it copied, when, and why
 * it failed (`null` when it copied). It shows for a moment, then goes.
 */
export type CopyFlash = { ref: string; at: number; reason: string | null }

/**
 * The session title, as the band knows it (LO-728). `seen` is the title the
 * classic UserPromptSubmit or SessionStart hook, or the last /rename, last
 * carried, null while none did or it carried none; `own` is the title the band
 * last set, null before it set one; `mine` is the title the person last gave
 * with /rename (`/rename` for one with no name), null while they gave none;
 * `declined` is the title the person last said no to when the band asked to
 * set it, null while they said no to none (LO-729), and missing in a state
 * stored before it was kept.
 */
export type TitleState = { own: string | null; seen: string | null; mine: string | null; declined?: string | null }

declare module 'claude-code' {
  interface PluginState {
    lorvel: {
      /** The task on the band, or null before a command named one. */
      band: BandState | null
      /** The copy icon's answer while it shows, or null. */
      copied: CopyFlash | null
      /**
       * Whether a run of /lorvel:task-create waits for the task it creates:
       * until Claude's next create_task in the main conversation, or until
       * another of the band's commands runs.
       */
      creating: boolean
      /** The session title the band last saw, and the one it last set. */
      titled: TitleState
    }
  }
}
