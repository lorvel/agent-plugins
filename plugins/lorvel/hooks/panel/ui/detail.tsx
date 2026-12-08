// One task: its status, whether it has a plan, its subtasks in the order they
// are worked, its newest log entry, and its link. The panel runs nothing yet:
// the buttons that run the lorvel commands come with LO-696.
import { isDetail } from '../data'
import type { KnownTask, SubtaskRow, TaskDetail } from '../data'
import type { El, PanelActions, PanelModel } from './model'
import { isFetching } from './model'
import { STATUS_MARK, STATUS_TONE, ago, gist, ownStatus } from './parts'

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

function subtaskRow(el: El, actions: PanelActions, row: SubtaskRow) {
  const { Box, Button, Text } = el
  const isClosed = row.status === 'completed' || row.status === 'dropped'

  return (
    <Box key={`sub-${row.ref}`} columnGap={1} alignItems="flex-start">
      <Text color={STATUS_TONE[row.status]}>{STATUS_MARK[row.status]}</Text>
      <Button key={`open-${row.ref}`} label={row.ref} dimColor onPress={() => actions.openTask(row.ref)} />
      <Box flexGrow={1} flexShrink={1}>
        <Text dimColor={isClosed}>{row.title}</Text>
      </Box>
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
      {task.rollup && (
        <Box flexDirection="column" rowGap="sm">
          <Progress
            label="Subtasks"
            value={task.rollup.completed}
            max={task.rollup.total}
            valueText={`${task.rollup.completed}/${task.rollup.total} done`}
            color="success"
          />
          {task.subtasks.map(row => subtaskRow(el, actions, row))}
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
