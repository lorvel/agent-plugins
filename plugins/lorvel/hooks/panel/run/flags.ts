// The commands the panel's buttons send, and the launch sheet's flags. A command
// goes out exactly as the person would type it, and the sheet previews that
// very string: the preview and what runs cannot drift apart.
import type { LaunchChoice, Stop2 } from '../../../types'
import { TASK_WORK } from '../data'

export const TASK_PLAN = 'lorvel:task-plan'
export const TASK_SPLIT = 'lorvel:task-split'

/** A slash command, as `$.command.run` takes it. */
export type Command = { command: string; args: string }

export type Stop2Option = { value: Stop2; label: string; flag: string | null }

export const STOP2_OPTIONS: readonly Stop2Option[] = [
  { value: 'repo', label: 'Repository default', flag: null },
  { value: 'plan', label: 'Approve the plan first (--plan)', flag: '--plan' },
  { value: 'no-plan', label: 'Skip plan approval this run (--no-plan)', flag: '--no-plan' },
]

/** The sheet as it opens: the repository's STOP-2, `--auto` off and the brake on, every time. */
export function freshChoice(): LaunchChoice {
  return { stop2: 'repo', isAuto: false, isBrakeOn: true }
}

export function isStop2(value: string): value is Stop2 {
  return STOP2_OPTIONS.some(one => one.value === value)
}

/**
 * The flags of a /lorvel:task-work typed or sent: `--plan` wins over `--no-plan`
 * typed with it, as task-work reads them.
 */
export function flagsOf(args: string): { stop2: Stop2; isAuto: boolean } {
  const words = args.trim().split(/\s+/)
  const stop2: Stop2 = words.includes('--plan') ? 'plan' : words.includes('--no-plan') ? 'no-plan' : 'repo'

  return { stop2, isAuto: words.includes('--auto') }
}

/** `/lorvel:task-work <ref>`, with only the flags the person picked on the sheet. */
export function workCommand(ref: string, choice: LaunchChoice): Command {
  const stop2 = STOP2_OPTIONS.find(one => one.value === choice.stop2)?.flag ?? null
  const flags = [stop2, choice.isAuto ? '--auto' : null].filter((one): one is string => one !== null)

  return { command: TASK_WORK, args: [ref, ...flags].join(' ') }
}

export function planCommand(ref: string): Command {
  return { command: TASK_PLAN, args: ref }
}

export function splitCommand(ref: string): Command {
  return { command: TASK_SPLIT, args: ref }
}

/** The command as the person would type it at the prompt. */
export function lineOf(command: Command): string {
  return `/${command.command} ${command.args}`
}
