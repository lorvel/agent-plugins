// The row above the prompt: the task this session works on, read at a glance.
// On the Desktop app it is also the panel's small form (LO-695: Desktop never
// hands a pane the `widget` placement).
import type { Current, KnownTask } from '../data'
import type { El, PanelActions } from './model'
import { STATUS_MARK, STATUS_TONE } from './parts'

export function bandView(el: El, actions: PanelActions, current: NonNullable<Current>, task: KnownTask | undefined) {
  const { Box, Button, Text } = el

  return (
    <Box columnGap={1}>
      {task && <Text color={STATUS_TONE[task.status]}>{STATUS_MARK[task.status]}</Text>}
      <Text weight="semibold">{current.ref}</Text>
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate-end" dimColor={task === undefined}>
          {task ? task.title : 'not read yet'}
        </Text>
      </Box>
      {task?.rollup && (
        <Text size="footnote" dimColor tabular>
          {task.rollup.completed}/{task.rollup.total}
        </Text>
      )}
      <Button key="band-open" label="Open" dimColor onPress={() => actions.openPanel()} />
    </Box>
  )
}
