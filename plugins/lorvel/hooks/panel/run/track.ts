// A run of /lorvel:task-work as the panel follows it. The panel sees a run only
// through what reaches its hooks: the command, the model's Lorvel calls on the
// task, edits, a review skill, a commit or a push, and whether the session is
// busy. So the phase is the furthest mark seen (never back), phases 1, 3 and 4
// are estimates, and a gate is named only where the run stopped at it.
import type { Brake, RepoDefault, Run, RunMarks, RunSource, SessionStatus } from '../../../types'
import type { KnownTask } from '../data'
import { flagsOf } from './flags'

export type Gate = 'STOP-1' | 'STOP-2' | 'STOP-3'
export type GateState = 'on' | 'off' | 'repo-default' | 'waiting' | 'passed'
export type PhaseState = 'done' | 'active' | 'waiting' | 'pending'

export type Phase = { n: number; name: string; isEstimated: boolean; gate: Gate | null }

export const PHASES: readonly Phase[] = [
  { n: 0, name: 'Locate', isEstimated: false, gate: null },
  { n: 1, name: 'Read and analyse', isEstimated: true, gate: 'STOP-1' },
  { n: 2, name: 'Plan', isEstimated: false, gate: 'STOP-2' },
  { n: 3, name: 'Implement', isEstimated: true, gate: null },
  { n: 4, name: 'Review', isEstimated: true, gate: null },
  { n: 5, name: 'Hand over', isEstimated: false, gate: 'STOP-3' },
  { n: 6, name: 'Ship, verify, close', isEstimated: false, gate: null },
]

/** Where a run waits on the person: at a gate, on the brake, or in the chat. */
export type Wait = Gate | 'brake' | 'chat' | null

export type RunView = {
  phases: { phase: Phase; state: PhaseState }[]
  gates: { gate: Gate; state: GateState }[]
  wait: Wait
  isDone: boolean
}

const NO_MARKS: RunMarks = {
  read: false,
  asked: false,
  started: false,
  edited: false,
  reviewed: false,
  handedOver: false,
  shipped: false,
}

/** A run as its command starts it: a typed one is taken at once, the panel's once the session takes it. */
export function startRun(ref: string, line: string, args: string, source: RunSource, isBrakeOn: boolean): Run {
  const flags = flagsOf(args)
  const brake: Brake = source === 'panel' && flags.isAuto && isBrakeOn ? 'armed' : 'off'

  return { ref, line, source, ...flags, brake, marks: NO_MARKS, startDef: null, isTaken: source === 'typed', hasRun: false, end: null }
}

function mark(run: Run, key: keyof RunMarks): Run {
  return run.marks[key] ? run : { ...run, marks: { ...run.marks, [key]: true } }
}

/**
 * A Lorvel answer on the run's task, from the model's call `tool`. Only a
 * `log_progress` is the run moving the task: a read finds it where an earlier
 * run left it (in progress, handed over, or closed and about to be redone). The
 * first `log_progress` that leaves it in progress starts the work on that def;
 * a later one landing on another in-progress def hands it over.
 */
export function seeAnswer(run: Run, tool: string, task: KnownTask): Run {
  if (run.end !== null || task.ref !== run.ref) {
    return run
  }
  const next = tool === 'get_task' ? mark(run, 'read') : run
  if (tool !== 'log_progress') {
    return next
  }
  if (task.status === 'completed' || task.status === 'dropped') {
    return { ...next, end: task.status }
  }
  if (task.status !== 'in_progress') {
    return next
  }
  if (next.startDef === null) {
    return mark({ ...next, startDef: task.status_def.slug }, 'started')
  }

  return task.status_def.slug === next.startDef ? next : mark(next, 'handedOver')
}

/** A tool the model called on the main loop, as far as it says where the run is. */
export function seeTool(run: Run, tool: string, skill: string | undefined): Run {
  if (run.end !== null) {
    return run
  }
  switch (tool) {
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return mark(run, 'edited')
    case 'AskUserQuestion':
      return mark(run, 'asked')
    case 'Skill':
      return skill !== undefined && /review/i.test(skill) ? mark(run, 'reviewed') : run
    default:
      return run
  }
}

/** A commit or a push that went through. */
export function seeShipped(run: Run): Run {
  return run.end === null ? mark(run, 'shipped') : run
}

/** The session took the panel's command. */
export function taken(run: Run): Run {
  return { ...run, isTaken: true }
}

/** The session went busy: once the run's command is taken, its turn has begun. */
export function seeBusy(run: Run): Run {
  return run.isTaken && !run.hasRun ? { ...run, hasRun: true } : run
}

/** The furthest phase the marks reach. */
export function phaseAt(marks: RunMarks): number {
  if (marks.shipped) {
    return 6
  }
  if (marks.handedOver) {
    return 5
  }
  if (marks.reviewed) {
    return 4
  }
  if (marks.edited || marks.started) {
    return 3
  }

  return marks.read ? 1 : 0
}

/** STOP-2 for this run: by its flags, else by the repository's default as the loader printed it. */
function stop2Of(run: Run, repo: RepoDefault): 'on' | 'off' | 'unknown' {
  if (run.stop2 !== 'repo') {
    return run.stop2 === 'plan' ? 'on' : 'off'
  }

  return repo.kind === 'on' ? 'on' : repo.kind === 'off' ? 'off' : 'unknown'
}

/** Where the run waits on the person, if it does: its turn began, and the session is no longer busy. */
export function waitOf(run: Run, repo: RepoDefault, session: SessionStatus): Wait {
  if (run.brake === 'asking') {
    return 'brake'
  }
  const hasBegun = run.hasRun || run.marks.read
  if (run.end !== null || !run.isTaken || !hasBegun || session === 'busy') {
    return null
  }
  const at = phaseAt(run.marks)
  if (at <= 1) {
    return run.marks.asked || stop2Of(run, repo) !== 'on' ? 'STOP-1' : 'STOP-2'
  }
  if (at === 5 && !run.isAuto) {
    return 'STOP-3'
  }

  return 'chat'
}

function gateState(gate: Gate, run: Run, repo: RepoDefault, wait: Wait): GateState {
  const marks = run.marks
  if (wait === gate) {
    return 'waiting'
  }
  switch (gate) {
    case 'STOP-1':
      return marks.started || phaseAt(marks) > 1 ? 'passed' : 'on'
    case 'STOP-2': {
      const stop2 = stop2Of(run, repo)
      if (stop2 === 'off') {
        return 'off'
      }
      if (marks.started || phaseAt(marks) > 2) {
        return 'passed'
      }

      return stop2 === 'unknown' ? 'repo-default' : 'on'
    }
    case 'STOP-3':
      if (run.isAuto) {
        return 'off'
      }

      return marks.shipped || run.end !== null ? 'passed' : 'on'
  }
}

/** The phase a wait shows: a gate's own phase, else the furthest one reached. */
function shownAt(run: Run, wait: Wait): number {
  const gate = PHASES.find(one => one.gate !== null && one.gate === wait)

  return gate?.n ?? phaseAt(run.marks)
}

export function runView(run: Run, repo: RepoDefault, session: SessionStatus): RunView {
  const wait = waitOf(run, repo, session)
  const isDone = run.end !== null
  const at = shownAt(run, wait)

  return {
    phases: PHASES.map(phase => ({
      phase,
      state: isDone || phase.n < at ? 'done' : phase.n > at ? 'pending' : wait === null ? 'active' : 'waiting',
    })),
    gates: (['STOP-1', 'STOP-2', 'STOP-3'] as const).map(gate => ({ gate, state: gateState(gate, run, repo, wait) })),
    wait,
    isDone,
  }
}
