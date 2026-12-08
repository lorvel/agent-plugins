// What every drawing function takes: the elements of the surface drawing it,
// the state it draws, and the actions its buttons call. Drawing functions are
// pure: they read the model and call actions, and never touch $.
import type { Elements } from 'claude-code'

import type { BrakeAsk, LaunchChoice, PanelView, Sent } from '../../../types'
import type { RunFixture, Scenario } from '../data'

/** The elements every surface carries that the panel draws with. */
export type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button' | 'Select' | 'Link' | 'Progress'>

export type Placement = 'dock' | 'inline' | 'widget' | 'full'

export type PanelModel = {
  scenario: Scenario
  view: PanelView
  launch: LaunchChoice
  sent: Sent
  brakeAsk: BrakeAsk
  /** Cells across the pane's body; 0 for the band. */
  columns: number
  placement: Placement
}

export type PanelActions = {
  pickScenario: (id: string) => Promise<void>
  showList: () => Promise<void>
  openTask: (ref: string) => Promise<void>
  /** Opens the launch sheet for `/lorvel:task-work`, with `--auto` off. */
  work: (ref: string) => Promise<void>
  /** What a button that runs a command calls: the prototype only shows it. */
  send: (command: string) => Promise<void>
  setStop2: (value: string) => Promise<void>
  toggleAuto: () => Promise<void>
  toggleBrake: () => Promise<void>
  run: (ref: string) => Promise<void>
  showRun: (ref: string) => Promise<void>
  simulatePush: (ref: string) => Promise<void>
  retry: () => Promise<void>
  openPanel: () => Promise<void>
}

/** Below this many cells the pane stacks what it would put side by side. */
export const NARROW_COLUMNS = 56

/**
 * The run the pane follows: the scenario's own, or the one the launch sheet
 * just started (prototype: drawn at phase 1, as a fresh run would be).
 */
export function runOf(model: PanelModel): RunFixture | null {
  const ref = model.view.ref
  if (model.scenario.run && (ref === null || model.scenario.run.ref === ref)) {
    return model.scenario.run
  }
  if (model.view.screen === 'running' && ref !== null) {
    return { ref, phaseAt: 1, isWaiting: false, ...model.launch }
  }

  return null
}

/**
 * The task being worked in this session, whatever the pane shows: what the
 * band and the widget follow.
 */
export function currentRun(model: PanelModel): RunFixture | null {
  return model.scenario.run ?? runOf(model)
}
