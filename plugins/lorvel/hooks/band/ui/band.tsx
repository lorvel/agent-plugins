// The band above the prompt: the top-level task on the first line, and the
// subtask in progress on a line under it, with `+N more` when others are too.
// No subtask in progress, no second line. The form the owner chose in LO-705
// and approved on fake data in LO-706.
import type { Color, Elements } from 'claude-code'

import type { StatusCategory, TaskFields } from '../../../types'
import type { Band } from './model'

/** The elements of the surface drawing the band. */
export type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Link'>

export const STATUS_MARK: Record<StatusCategory, string> = {
  todo: '○',
  in_progress: '◐',
  completed: '●',
  dropped: '⊘',
}

export const STATUS_TONE: Record<StatusCategory, Color> = {
  todo: 'inactive',
  in_progress: 'warning',
  completed: 'success',
  dropped: 'inactive',
}

/** Cells the second line is indented by: under the ref, past the mark and its gap. */
const INDENT = 2

export function bandView(el: El, band: Band) {
  const { Box, Text } = el

  if (band.kind !== 'task') {
    return (
      <Box columnGap={1}>
        <Text weight="semibold">{band.ref}</Text>
        <Box flexGrow={1} flexShrink={1}>
          {band.kind === 'waiting' ? (
            <Text dimColor wrap="truncate-end">
              Waiting for Claude’s first Lorvel call
            </Text>
          ) : (
            <Text color="error" wrap="truncate-end">
              {`Couldn’t read the task · ${band.reason}`}
            </Text>
          )}
        </Box>
      </Box>
    )
  }

  const first = band.working[0]
  const more = band.working.length - 1
  const count = band.progress && `${band.progress.done}/${band.progress.total}`

  return (
    <Box flexDirection="column">
      {taskLine(el, band.task, 0, count)}
      {first !== undefined && taskLine(el, first, INDENT, more > 0 ? `+${more} more` : null)}
    </Box>
  )
}

/** One task on one line: mark, ref as a link, title cut to fit, status, then `tail`. */
function taskLine(el: El, task: TaskFields, indent: number, tail: string | null) {
  const { Box, Link, Text } = el
  const tone = STATUS_TONE[task.status]

  return (
    <Box columnGap={1} paddingLeft={indent}>
      <Text color={tone}>{STATUS_MARK[task.status]}</Text>
      <Text weight="semibold">
        <Link href={task.url}>{task.ref}</Link>
      </Text>
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate-end">{task.title}</Text>
      </Box>
      <Box flexShrink={0}>
        <Text color={tone} size="footnote" wrap="truncate-end">
          {task.status_def.label}
        </Text>
      </Box>
      {tail !== null && (
        <Box flexShrink={0}>
          <Text dimColor tabular size="footnote" wrap="truncate-end">
            {tail}
          </Text>
        </Box>
      )}
    </Box>
  )
}
