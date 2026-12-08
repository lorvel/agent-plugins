// The commands the panel's buttons send, and the launch sheet's flags.
import type { LaunchChoice, Stop2 } from '../../../types'

export type Stop2Option = { value: Stop2; label: string; flag: string | null }

export const STOP2_OPTIONS: readonly Stop2Option[] = [
  { value: 'repo', label: 'Repository default', flag: null },
  { value: 'plan', label: 'Approve the plan first (--plan)', flag: '--plan' },
  { value: 'no-plan', label: 'Skip plan approval this run (--no-plan)', flag: '--no-plan' },
]

/** The sheet as it opens: `--auto` off every time, the brake on. */
export function freshChoice(): LaunchChoice {
  return { stop2: 'repo', isAuto: false, isBrakeOn: true }
}

export function isStop2(value: string): value is Stop2 {
  return STOP2_OPTIONS.some(one => one.value === value)
}

export function taskWorkCommand(ref: string, choice: LaunchChoice): string {
  const stop2 = STOP2_OPTIONS.find(one => one.value === choice.stop2)?.flag ?? null
  const flags = [stop2, choice.isAuto ? '--auto' : null].filter((one): one is string => one !== null)

  return ['/lorvel:task-work', ref, ...flags].join(' ')
}

export function taskPlanCommand(ref: string): string {
  return `/lorvel:task-plan ${ref}`
}

export function taskSplitCommand(ref: string): string {
  return `/lorvel:task-split ${ref}`
}
