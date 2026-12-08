// What this repository sets for STOP-2, from what the lorvel loader printed. The
// loader is the one reader of `.lorvel/` (KU-365): the panel runs it as
// task-work does, and believes only its own fixed lines, word for word. Any
// other output is `unknown`, and none of it is shown. tests/loader.test.sh
// fails when these lines drift from the loader's.
import type { RepoDefault } from '../../../types'

export const LOADER_HEADER = 'Customisation from .lorvel/, checked by the lorvel plugin:'
export const LOADER_NONE = 'No customisation from .lorvel/ for this command.'
export const LOADER_STOP2 = '- STOP-2 on by default — defaults.plan: true in '
export const LOADER_STOP2_END = '; typing --no-plan turns it off for one run'

/** The files the loader can name for STOP-2: the team's, the person's, or both. */
const STOP2_FILES = ['.lorvel/task-work.md', '.lorvel/task-work.local.md', '.lorvel/task-work.md and .lorvel/task-work.local.md']

const UNKNOWN: RepoDefault = { kind: 'unknown' }

export function repoDefaultOf(exitCode: number, stdout: string): RepoDefault {
  if (exitCode !== 0) {
    return UNKNOWN
  }
  const lines = stdout.replace(/\n$/, '').split('\n')
  if (lines.length === 1 && lines[0] === LOADER_NONE) {
    return { kind: 'off' }
  }
  if (lines[0] !== LOADER_HEADER) {
    // "Customisation from .lorvel/ is off for this run: …", or not the loader's.
    return UNKNOWN
  }
  const stop2 = lines.filter(line => line.startsWith('- STOP-2'))
  if (stop2.length === 0) {
    return { kind: 'off' }
  }
  const files = stop2.length === 1 ? filesIn(stop2[0]!) : null

  return files === null ? UNKNOWN : { kind: 'on', files }
}

function filesIn(line: string): string | null {
  if (!line.startsWith(LOADER_STOP2) || !line.endsWith(LOADER_STOP2_END)) {
    return null
  }
  const files = line.slice(LOADER_STOP2.length, line.length - LOADER_STOP2_END.length)

  return STOP2_FILES.includes(files) ? files : null
}
