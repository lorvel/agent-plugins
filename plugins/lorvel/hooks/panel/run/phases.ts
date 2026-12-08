// The phases of /lorvel:task-work as the panel draws a run, and its three gates.
// The panel sees a run only through tool calls it can observe (status moves,
// `git commit` / `git push`, closing), so phases 1, 3 and 4 are estimates.
import type { BrakeAsk } from '../../../types'
import type { RunFixture } from '../data'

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

export type Brake = 'off' | 'armed' | 'asking'

export type RunView = {
  ref: string
  phases: { phase: Phase; state: PhaseState }[]
  gates: { gate: Gate; state: GateState }[]
  isAuto: boolean
  brake: Brake
  /** One line on what the run waits for, when it waits. */
  waitingFor: string | null
}

function gateState(gate: Gate, run: RunFixture): GateState {
  const at = PHASES.find(one => one.gate === gate)?.n ?? 0
  const isOn =
    gate === 'STOP-1' ? true : gate === 'STOP-2' ? run.stop2 !== 'no-plan' : !run.isAuto

  if (!isOn) {
    return 'off'
  }
  if (run.phaseAt > at) {
    return 'passed'
  }
  if (run.phaseAt === at && run.isWaiting) {
    return 'waiting'
  }

  return gate === 'STOP-2' && run.stop2 === 'repo' ? 'repo-default' : 'on'
}

function waitingFor(run: RunFixture, brake: Brake): string | null {
  if (brake === 'asking') {
    return 'The brake is holding git push until you answer.'
  }
  if (!run.isWaiting) {
    return null
  }

  return run.phaseAt === 1
    ? 'Claude asked something it could not settle alone. Answer in the chat.'
    : run.phaseAt === 2
      ? 'The plan is waiting for your approval.'
      : run.phaseAt === 5
        ? 'The diff is waiting for your approval: nothing is committed yet.'
        : 'Waiting on you in the chat.'
}

export function runView(run: RunFixture, brakeAsk: BrakeAsk): RunView {
  const isAsking = run.isAuto && run.isBrakeOn && (brakeAsk === 'asking' || (run.phaseAt === 6 && run.isWaiting))
  const brake: Brake = !run.isAuto || !run.isBrakeOn ? 'off' : isAsking ? 'asking' : 'armed'
  const isGateWait = run.isWaiting && brake !== 'asking'

  return {
    ref: run.ref,
    phases: PHASES.map(phase => ({
      phase,
      state:
        phase.n < run.phaseAt
          ? 'done'
          : phase.n > run.phaseAt
            ? 'pending'
            : isGateWait || brake === 'asking'
              ? 'waiting'
              : 'active',
    })),
    gates: (['STOP-1', 'STOP-2', 'STOP-3'] as const).map(gate => ({ gate, state: gateState(gate, run) })),
    isAuto: run.isAuto,
    brake,
    waitingFor: waitingFor(run, brake),
  }
}
