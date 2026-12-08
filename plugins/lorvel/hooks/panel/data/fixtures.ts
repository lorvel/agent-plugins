// PROTOTYPE ONLY (LO-694): fake tasks and the scenarios that reach every state
// of the panel. Nothing here may ship: LO-695 replaces this file with the
// person's Lorvel MCP server.
import type { Scenario, StatusCategory, StatusDef, SubtaskRow, TaskDetail } from './types'

const URL = 'https://app.lorvel.ai/p/demo/tasks/'

const STATUS: Record<StatusCategory, StatusDef> = {
  todo: { slug: 'todo', label: 'To Do' },
  in_progress: { slug: 'in_progress', label: 'In Progress' },
  completed: { slug: 'completed', label: 'Completed' },
  dropped: { slug: 'dropped', label: 'Dropped' },
}

function sub(ref: string, title: string, status: StatusCategory): SubtaskRow {
  return { ref, title, url: URL + ref, status, status_def: STATUS[status] }
}

const SUBTASKS: SubtaskRow[] = [
  sub('DEMO-13', 'Chọn cột xuất và thứ tự cột', 'completed'),
  sub('DEMO-14', 'Endpoint xuất CSV có phân trang', 'in_progress'),
  sub('DEMO-15', 'Nút Export trên trang báo cáo', 'todo'),
  sub('DEMO-16', 'Giới hạn kích thước file xuất', 'todo'),
  sub('DEMO-17', 'KU-sync', 'todo'),
]

function task(
  ref: string,
  title: string,
  status: StatusCategory,
  rest: Partial<Pick<TaskDetail, 'plan' | 'subtasks' | 'progress_log' | 'parent_ref'>>,
): TaskDetail {
  const subtasks = rest.subtasks ?? []
  const done = subtasks.filter(one => one.status === 'completed').length

  return {
    ref,
    title,
    url: URL + ref,
    status,
    status_def: STATUS[status],
    parent_ref: rest.parent_ref ?? null,
    rollup: subtasks.length > 0 ? { completed: done, total: subtasks.length } : null,
    plan: rest.plan ?? null,
    subtasks,
    progress_log: rest.progress_log ?? [],
  }
}

export const TASKS: Record<string, TaskDetail> = Object.fromEntries(
  [
    task('DEMO-12', 'Export báo cáo ra CSV', 'in_progress', {
      plan: '## Slices\n…',
      subtasks: SUBTASKS,
      progress_log: [
        { created_at: '2026-12-08T09:12:00Z', note: 'Started slice DEMO-14 via /lorvel:task-work.' },
      ],
    }),
    task('DEMO-14', 'Endpoint xuất CSV có phân trang', 'in_progress', {
      parent_ref: 'DEMO-12',
      plan: '## Steps\n…',
      progress_log: [
        { created_at: '2026-12-08T09:40:00Z', note: 'Cursor pagination done; streaming writer next.' },
      ],
    }),
    task('DEMO-21', 'Fix the flaky login test on CI', 'todo', {}),
    task('DEMO-24', 'Rate-limit the public API per key', 'todo', {
      plan: '## Approach\n…',
      progress_log: [
        { created_at: '2026-12-07T16:05:00Z', note: 'Plan written via /lorvel:task-plan. Nobody read it before it was saved.' },
      ],
    }),
    task('DEMO-9', 'Migrate the sessions table to UUID keys', 'completed', {
      plan: '## Steps\n…',
      progress_log: [
        { created_at: '2026-12-01T11:00:00Z', note: 'Verified live in production; closed.' },
      ],
    }),
  ].map(one => [one.ref, one]),
)

const READY = { kind: 'ready', server: 'lorvel' } as const
const OPEN = ['DEMO-12', 'DEMO-21', 'DEMO-24']

export const SCENARIOS: readonly Scenario[] = [
  { id: 'list', label: 'Task list', source: READY, list: OPEN, start: { screen: 'list', ref: null }, run: null },
  { id: 'list-empty', label: 'Task list: nothing open', source: READY, list: [], start: { screen: 'list', ref: null }, run: null },
  { id: 'no-server', label: 'No Lorvel server seen', source: { kind: 'no-server' }, list: [], start: { screen: 'list', ref: null }, run: null },
  {
    id: 'mcp-error',
    label: 'MCP error',
    source: { kind: 'error', server: 'lorvel', message: 'list_tasks failed: 401 Unauthorized' },
    list: [],
    start: { screen: 'list', ref: null },
    run: null,
  },
  { id: 'detail-leaf', label: 'Task: no plan yet', source: READY, list: OPEN, start: { screen: 'detail', ref: 'DEMO-21' }, run: null },
  { id: 'detail-plan', label: 'Task: has a plan', source: READY, list: OPEN, start: { screen: 'detail', ref: 'DEMO-24' }, run: null },
  { id: 'detail-parent', label: 'Task with subtasks', source: READY, list: OPEN, start: { screen: 'detail', ref: 'DEMO-12' }, run: null },
  { id: 'detail-subtask', label: 'Subtask', source: READY, list: OPEN, start: { screen: 'detail', ref: 'DEMO-14' }, run: null },
  { id: 'detail-closed', label: 'Closed task', source: READY, list: OPEN, start: { screen: 'detail', ref: 'DEMO-9' }, run: null },
  { id: 'launch', label: 'Launch sheet', source: READY, list: OPEN, start: { screen: 'launch', ref: 'DEMO-21' }, run: null },
  {
    id: 'stop1-waiting',
    label: 'Run: STOP-1 asking',
    source: READY,
    list: OPEN,
    start: { screen: 'running', ref: 'DEMO-21' },
    run: { ref: 'DEMO-21', phaseAt: 1, isWaiting: true, stop2: 'repo', isAuto: false, isBrakeOn: false },
  },
  {
    id: 'running',
    label: 'Run: implementing',
    source: READY,
    list: OPEN,
    start: { screen: 'running', ref: 'DEMO-14' },
    run: { ref: 'DEMO-14', phaseAt: 3, isWaiting: false, stop2: 'plan', isAuto: false, isBrakeOn: false },
  },
  {
    id: 'stop3-waiting',
    label: 'Run: STOP-3 waiting for the diff',
    source: READY,
    list: OPEN,
    start: { screen: 'running', ref: 'DEMO-14' },
    run: { ref: 'DEMO-14', phaseAt: 5, isWaiting: true, stop2: 'plan', isAuto: false, isBrakeOn: false },
  },
  {
    id: 'running-auto',
    label: 'Run: --auto, brake armed',
    source: READY,
    list: OPEN,
    start: { screen: 'running', ref: 'DEMO-14' },
    run: { ref: 'DEMO-14', phaseAt: 4, isWaiting: false, stop2: 'no-plan', isAuto: true, isBrakeOn: true },
  },
  {
    id: 'brake-asking',
    label: 'Run: brake asking before push',
    source: READY,
    list: OPEN,
    start: { screen: 'running', ref: 'DEMO-14' },
    run: { ref: 'DEMO-14', phaseAt: 6, isWaiting: true, stop2: 'no-plan', isAuto: true, isBrakeOn: true },
  },
]

export const FIRST_SCENARIO = 'list'

export function findScenario(id: string): Scenario {
  return SCENARIOS.find(one => one.id === id) ?? SCENARIOS[0]!
}
