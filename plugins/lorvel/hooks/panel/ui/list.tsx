// The project's open tasks, to pick one: in progress first, then to do.
import type { StatusCategory, TaskRow } from '../data'
import type { El, PanelActions, PanelModel } from './model'
import { LIST_FETCH, NARROW_COLUMNS, isFetching } from './model'
import { STATUS_MARK, STATUS_TONE, ownStatus } from './parts'

const GROUPS: { status: StatusCategory; heading: string }[] = [
  { status: 'in_progress', heading: 'In progress' },
  { status: 'todo', heading: 'To do' },
]

/** The project's task list in the webapp, from one task's link. */
function tasksUrl(taskUrl: string): string {
  return taskUrl.replace(/\/tasks\/[^/]+$/, '/tasks')
}

function taskRow(el: El, actions: PanelActions, task: TaskRow, isNarrow: boolean) {
  const { Box, Button, Text } = el
  const own = ownStatus(task)

  return (
    <Box key={`row-${task.ref}`} columnGap={1} alignItems="flex-start">
      <Text color={STATUS_TONE[task.status]}>{STATUS_MARK[task.status]}</Text>
      <Button key={`open-${task.ref}`} label={task.ref} dimColor onPress={() => actions.openTask(task.ref)} />
      <Box flexGrow={1} flexShrink={1}>
        <Text>{task.title}</Text>
      </Box>
      {own !== null && !isNarrow && (
        <Text size="footnote" dimColor>
          {own}
        </Text>
      )}
      {task.rollup && (
        <Text size="footnote" dimColor tabular>
          {task.rollup.completed}/{task.rollup.total}
        </Text>
      )}
    </Box>
  )
}

export function listView(el: El, model: PanelModel, actions: PanelActions) {
  const { Box, Button, Link, Text } = el
  const list = model.list
  const isNarrow = model.columns < NARROW_COLUMNS
  const isReading = isFetching(model, LIST_FETCH)
  const first = list?.rows[0]

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box justifyContent="space-between" columnGap={1}>
        <Box columnGap={1}>
          <Text size="heading" weight="semibold">
            Open tasks
          </Text>
          {list && (
            <Text size="heading" dimColor tabular>
              {list.rows.length}
            </Text>
          )}
        </Box>
        {isReading ? (
          <Text size="footnote" dimColor>
            Reading…
          </Text>
        ) : (
          <Button key="refresh" label="Refresh" dimColor onPress={() => actions.refresh()} />
        )}
      </Box>
      {list === null && !isReading && <Text dimColor>Not read yet: press Refresh.</Text>}
      {list !== null && list.rows.length === 0 && (
        <Text dimColor>Nothing open in this project. Create a task with /lorvel:task-create.</Text>
      )}
      {list !== null &&
        GROUPS.map(group => {
          const rows = list.rows.filter(task => task.status === group.status)
          if (rows.length === 0) {
            return null
          }

          return (
            <Box key={`group-${group.status}`} flexDirection="column" rowGap="sm">
              <Text size="caption" weight="semibold" dimColor>
                {`${group.heading.toUpperCase()} · ${rows.length}`}
              </Text>
              {rows.map(task => taskRow(el, actions, task, isNarrow))}
            </Box>
          )
        })}
      {list?.hasMore && first && (
        <Box flexDirection="column">
          <Text size="footnote" dimColor>
            More open tasks than the panel reads at once.
          </Text>
          <Link href={tasksUrl(first.url)} label="All tasks in Lorvel ↗" />
        </Box>
      )}
    </Box>
  )
}
