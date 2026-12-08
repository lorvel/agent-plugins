// The type contract of the plugin's $.state: every value the task panel keeps.

/** Which screen the pane shows, and for which task. */
export type Screen = 'list' | 'detail' | 'launch' | 'running'
export type PanelView = { screen: Screen; ref: string | null }

/** STOP-2 on the launch sheet: the repository's default, `--plan`, or `--no-plan`. */
export type Stop2 = 'repo' | 'plan' | 'no-plan'

/**
 * What the launch sheet holds for one run. `--auto` starts off every time the
 * sheet opens: it is the person's say-so for one run, never remembered.
 */
export type LaunchChoice = { stop2: Stop2; isAuto: boolean; isBrakeOn: boolean }

/** The last command a button would have sent (the prototype sends nothing). */
export type Sent = { command: string } | null

/** Whether the brake is asking the person right now (prototype: simulated). */
export type BrakeAsk = 'idle' | 'asking'

declare module 'claude-code' {
  interface PluginState {
    lorvel: {
      scenario: string
      view: PanelView
      launch: LaunchChoice
      sent: Sent
      brakeAsk: BrakeAsk
    }
  }
}
