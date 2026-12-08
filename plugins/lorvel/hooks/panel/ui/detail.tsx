// One task: its status, plan, subtasks in the order they are worked, its
// newest log entry, and the buttons that run the lorvel commands on it.
import type { SubtaskRow, TaskDetail } from '../data'
import { taskPlanCommand, taskSplitCommand } from '../run'
import type { El, PanelActions, PanelModel } from './model'
import { NARROW_COLUMNS, runOf } from './model'
import { STATUS_MARK, STATUS_TONE, firstLine, when } from './parts'

function isClosed(task: { status: string }): boolean {
  return task.status === 'completed' || task.status === 'dropped'
}

function subtaskRow(el: El, model: PanelModel, actions: PanelActions, row: SubtaskRow) {
  const { Box, Button, Text } = el
  const isNarrow = model.columns < NARROW_COLUMNS

  return (
    <Box key={`sub-${row.ref}`} flexDirection={isNarrow ? 'column' : 'row'} columnGap={1}>
      <Box columnGap={1}>
        <Text color={STATUS_TONE[row.status]}>{STATUS_MARK[row.status]}</Text>
        <Button key={`open-${row.ref}`} label={row.ref} plain onPress={() => actions.openTask(row.ref)} />
        <Text wrap="truncate-end">{row.title}</Text>
      </Box>
      {/* Work alone: a subtask's plan is written from its own screen (its ref opens it). */}
      {!isClosed(row) && (
        <Box marginLeft={isNarrow ? 2 : 0}>
          <Button key={`work-${row.ref}`} label="Work" onPress={() => actions.work(row.ref)} />
        </Box>
      )}
    </Box>
  )
}

function taskButtons(el: El, actions: PanelActions, task: TaskDetail) {
  const { Box, Button, Text } = el
  const plan = (
    <Button
      key={`plan-${task.ref}`}
      label={task.plan ? 'Edit plan' : 'Plan'}
      onPress={() => actions.send(taskPlanCommand(task.ref))}
    />
  )

  if (isClosed(task)) {
    return <Text dimColor>Closed ({task.status_def.label}): nothing to run.</Text>
  }
  if (task.subtasks.length > 0) {
    return (
      <Box flexDirection="column">
        <Box columnGap={1}>{plan}</Box>
        <Text dimColor>Work runs on each subtask below; this task is already split.</Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      <Box columnGap={1}>
        <Button key={`work-${task.ref}`} variant="primary" label="Work" onPress={() => actions.work(task.ref)} />
        {plan}
        {task.parent_ref === null && (
          <Button key={`split-${task.ref}`} label="Split" onPress={() => actions.send(taskSplitCommand(task.ref))} />
        )}
      </Box>
      {task.parent_ref !== null && <Text dimColor>A subtask cannot be split further.</Text>}
    </Box>
  )
}

export function detailView(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail) {
  const { Box, Button, Link, Progress, Text } = el
  const latest = task.progress_log[task.progress_log.length - 1]
  const run = runOf(model)
  const parent = task.parent_ref

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box columnGap={1}>
        <Button key="back" label="← Tasks" onPress={() => actions.showList()} />
        {parent !== null && <Button key="parent" label={`↑ ${parent}`} onPress={() => actions.openTask(parent)} />}
        {run !== null && run.ref === task.ref && (
          <Button key="show-run" label="Show run" onPress={() => actions.showRun(task.ref)} />
        )}
      </Box>
      <Box flexDirection="column">
        <Text bold>
          {task.ref} · {task.title}
        </Text>
        <Box columnGap={1}>
          <Text color={STATUS_TONE[task.status]}>
            {STATUS_MARK[task.status]} {task.status_def.label}
          </Text>
          <Text dimColor>· Plan: {task.plan ? 'written' : 'none yet'}</Text>
          {parent !== null && <Text dimColor>· Subtask of {parent}</Text>}
        </Box>
      </Box>
      {taskButtons(el, actions, task)}
      {task.rollup && (
        <Box flexDirection="column">
          <Progress
            label="Subtasks"
            value={task.rollup.completed}
            max={task.rollup.total}
            valueText={`${task.rollup.completed}/${task.rollup.total} done`}
          />
          {task.subtasks.map(row => subtaskRow(el, model, actions, row))}
        </Box>
      )}
      {latest && (
        <Box flexDirection="column">
          <Text dimColor>Latest · {when(latest.created_at)}</Text>
          <Text wrap="truncate-end">{firstLine(latest.note)}</Text>
        </Box>
      )}
      <Link href={task.url} label="Open in Lorvel" />
    </Box>
  )
}
