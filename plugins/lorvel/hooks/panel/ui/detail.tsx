// One task: its status, whether it has a plan, its subtasks in the order they
// are worked, its newest log entry, and its link; and the buttons that run the
// lorvel commands on it. A task already split is worked one subtask at a time:
// it keeps Plan, and Work moves to each open subtask's row. A subtask cannot be
// split, and a closed task runs nothing. The run of /lorvel:task-work on the
// task, or on one of its subtasks, shows in one line that opens it.
import { isDetail } from '../data'
import type { KnownTask, SubtaskRow, TaskDetail } from '../data'
import type { El, PanelActions, PanelModel } from './model'
import { canSend, isFetching } from './model'
import { STATUS_MARK, STATUS_TONE, ago, gist, ownStatus } from './parts'
import { runLine, viewOf } from './running'
import { sendingView } from './sending'

function isClosed(task: { status: string }): boolean {
  return task.status === 'completed' || task.status === 'dropped'
}

/** `Subtask 2/6 of LO-693`: where a subtask sits in the order its parent's subtasks are worked. */
function placeOf(task: TaskDetail, parent: KnownTask | undefined): string {
  if (parent === undefined) {
    return 'Subtask'
  }
  const index = isDetail(parent) ? parent.subtasks.findIndex(one => one.ref === task.ref) : -1
  if (index < 0 || !isDetail(parent)) {
    return `Subtask of ${parent.ref}`
  }

  return `Subtask ${index + 1}/${parent.subtasks.length} of ${parent.ref}`
}

function subtaskRow(el: El, model: PanelModel, actions: PanelActions, row: SubtaskRow) {
  const { Box, Button, Text } = el
  const isDone = isClosed(row)

  return (
    <Box key={`sub-${row.ref}`} columnGap={1} alignItems="flex-start">
      <Text color={STATUS_TONE[row.status]}>{STATUS_MARK[row.status]}</Text>
      <Button key={`open-${row.ref}`} label={row.ref} dimColor onPress={() => actions.openTask(row.ref)} />
      <Box flexGrow={1} flexShrink={1}>
        <Text dimColor={isDone}>{row.title}</Text>
      </Box>
      {/* Work alone: a subtask's plan is written from its own screen (its ref opens it). */}
      {!isDone && canSend(model) && <Button key={`work-${row.ref}`} label="Work" onPress={() => actions.work(row.ref)} />}
    </Box>
  )
}

function taskButtons(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail) {
  const { Box, Button, Text } = el
  const status = sendingView(el, model, actions)
  // A closed task runs nothing, but an open subtask's Work on its screen can.
  if (isClosed(task) || !canSend(model)) {
    return status
  }
  const isSplit = task.subtasks.length > 0
  const isSubtask = task.parent_id !== null

  return (
    <Box flexDirection="column" rowGap="sm">
      <Box columnGap={1}>
        {!isSplit && <Button key={`work-${task.ref}`} variant="primary" label="Work" onPress={() => actions.work(task.ref)} />}
        <Button key={`plan-${task.ref}`} label={task.plan ? 'Edit plan' : 'Plan'} onPress={() => actions.plan(task.ref)} />
        {!isSplit && !isSubtask && (
          <Button key={`split-${task.ref}`} label="Split" onPress={() => actions.split(task.ref)} />
        )}
      </Box>
      {isSplit && (
        <Text size="footnote" dimColor>
          Already split: Work runs on each subtask below.
        </Text>
      )}
      {status}
    </Box>
  )
}

/** The run on this task or on one of its subtasks, in one line, with the button that shows it. */
function runRow(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail) {
  const { Box, Button, Text } = el
  const run = model.run
  if (run === null || (run.ref !== task.ref && !task.subtasks.some(one => one.ref === run.ref))) {
    return null
  }
  const own = run.ref === task.ref ? 'Run' : `Run on ${run.ref}`

  return (
    <Box columnGap={1} alignItems="flex-start">
      <Box flexGrow={1} flexShrink={1}>
        <Text>{`${own} · ${runLine(viewOf(model, run))}`}</Text>
      </Box>
      <Button key="show-run" label="Show run" onPress={() => actions.showRun(run.ref)} />
    </Box>
  )
}

export function detailView(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail, problem: string | null) {
  const { Box, Button, Link, Progress, Text } = el
  const latest = task.progress_log[task.progress_log.length - 1]
  // The parent's ref is known only when the panel has read the parent: an answer names it by id.
  const parent = task.parent_id === null ? undefined : Object.values(model.tasks).find(one => one.id === task.parent_id)
  const own = ownStatus(task)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box justifyContent="space-between" columnGap={1}>
        <Box columnGap={1}>
          <Button key="back" label="← Tasks" dimColor onPress={() => actions.showList()} />
          {parent && <Button key="parent" label={`↑ ${parent.ref}`} dimColor onPress={() => actions.openTask(parent.ref)} />}
        </Box>
        {isFetching(model, task.ref) ? (
          <Text size="footnote" dimColor>
            Reading…
          </Text>
        ) : (
          <Button key="refresh" label="Refresh" dimColor onPress={() => actions.refresh()} />
        )}
      </Box>
      {problem !== null && (
        <Text color="error" wrap="truncate-end">
          Refresh failed: {problem}
        </Text>
      )}
      <Box flexDirection="column">
        <Text size="caption" dimColor>
          {task.parent_id === null ? task.ref : `${task.ref} · ${placeOf(task, parent)}`}
        </Text>
        <Text size="heading" weight="semibold">
          {task.title}
        </Text>
        <Box columnGap={1}>
          <Text size="footnote" color={STATUS_TONE[task.status]}>
            {STATUS_MARK[task.status]} {own ?? task.status_def.label}
          </Text>
          <Text size="footnote" dimColor>
            · {task.plan ? 'Plan written' : 'No plan yet'}
          </Text>
        </Box>
      </Box>
      {taskButtons(el, model, actions, task)}
      {runRow(el, model, actions, task)}
      {task.rollup && (
        <Box flexDirection="column" rowGap="sm">
          <Progress
            label="Subtasks"
            value={task.rollup.completed}
            max={task.rollup.total}
            valueText={`${task.rollup.completed}/${task.rollup.total} done`}
            color="success"
          />
          {task.subtasks.map(row => subtaskRow(el, model, actions, row))}
        </Box>
      )}
      {latest && (
        <Box flexDirection="column">
          <Text size="caption" weight="semibold" dimColor>
            {`LATEST UPDATE · ${ago(latest.created_at, model.now)}`}
          </Text>
          <Text maxLines={2}>{gist(latest.note)}</Text>
        </Box>
      )}
      <Link href={task.url} label="Open in Lorvel ↗" />
    </Box>
  )
}
