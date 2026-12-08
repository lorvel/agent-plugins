// The person's open tasks, to pick one.
import { TASKS } from '../data'
import type { TaskDetail } from '../data'
import type { El, PanelActions, PanelModel } from './model'
import { NARROW_COLUMNS } from './model'
import { STATUS_MARK, STATUS_TONE } from './parts'

export function listView(el: El, model: PanelModel, actions: PanelActions) {
  const { Box, Button, Text } = el
  const rows = model.scenario.list
    .map(ref => TASKS[ref])
    .filter((one): one is TaskDetail => one !== undefined)
  const isNarrow = model.columns < NARROW_COLUMNS

  if (rows.length === 0) {
    return (
      <Box flexDirection="column">
        <Text bold>Open tasks</Text>
        <Text dimColor>Nothing open in this project. Create a task with /lorvel:task-create.</Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      <Text bold>Open tasks · {rows.length}</Text>
      {rows.map(task => (
        <Box key={`row-${task.ref}`} flexDirection={isNarrow ? 'column' : 'row'} columnGap={1}>
          <Box columnGap={1}>
            <Button key={`open-${task.ref}`} label={task.ref} onPress={() => actions.openTask(task.ref)} />
            <Text color={STATUS_TONE[task.status]}>
              {STATUS_MARK[task.status]} {isNarrow ? '' : task.status_def.label}
            </Text>
            {task.rollup && (
              <Text dimColor>
                {task.rollup.completed}/{task.rollup.total}
              </Text>
            )}
          </Box>
          <Text wrap="truncate-end">{task.title}</Text>
        </Box>
      ))}
    </Box>
  )
}
