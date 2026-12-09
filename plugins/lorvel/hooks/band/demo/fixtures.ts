// LO-706 demo data: the states the owner steps through with /lorvel-band-demo.
// Refs, titles and links are real, so a click opens the right page; statuses
// and progress are written by hand, and nothing here is read from Lorvel.
import { bandOf } from '../ui'
import type { Band, TaskFields, TopTask, WorkingStyle } from '../ui'

export type DemoState = {
  /** What the state shows, as the command prints it. */
  name: string
  /** Null: no band, as in a session that has run no /lorvel:* command. */
  band: Band | null
  style: WorkingStyle
}

type Known = Pick<TaskFields, 'ref' | 'url' | 'title'>
type Def = 'todo' | 'in_progress' | 'ready' | 'completed' | 'dropped'

const DEFS: Record<Def, Pick<TaskFields, 'status' | 'status_def'>> = {
  todo: { status: 'todo', status_def: { slug: 'todo', label: 'To Do' } },
  in_progress: { status: 'in_progress', status_def: { slug: 'in_progress', label: 'In Progress' } },
  ready: { status: 'in_progress', status_def: { slug: 'ready_for_production', label: 'Ready for Production' } },
  completed: { status: 'completed', status_def: { slug: 'completed', label: 'Completed' } },
  dropped: { status: 'dropped', status_def: { slug: 'dropped', label: 'Dropped' } },
}

const TASKS = 'https://app.lorvel.ai/p/lorvel-ai/tasks/'

const LO702: Known = {
  ref: 'LO-702',
  url: `${TASKS}262803e9-ede3-4cd8-8df8-c9fe5f114dd3`,
  title: 'Ship mode theo task: manual/auto chọn trên webapp, task-work tự commit + push khi auto',
}

const LO704: Known = {
  ref: 'LO-704',
  url: `${TASKS}b9ab6425-36c3-4549-8ece-cd221e3c3043`,
  title: 'Band trên ô prompt Claude Code: trạng thái và tiến trình của task Lorvel top-level đang làm',
}

const LO704_SUBTASKS: readonly Known[] = [
  {
    ref: 'LO-705',
    url: `${TASKS}2185d40d-cec3-49d5-9c73-3a8dbb934a89`,
    title: 'Mockup band trong chat: chọn dạng tiến trình subtasks và lúc làm mới',
  },
  {
    ref: 'LO-706',
    url: `${TASKS}b66de3fa-1493-4b6c-9c79-58da427f6025`,
    title: 'Prototype band: mod thật trên dữ liệu giả, duyệt trong Code tab',
  },
  {
    ref: 'LO-707',
    url: `${TASKS}d0ee7bf5-e9d5-4299-b19a-87f3ba3eac27`,
    title: 'Band thật trong plugin lorvel: task top-level trên dữ liệu thật, lên main',
  },
  {
    ref: 'LO-708',
    url: `${TASKS}d518da0a-6142-4f5d-be5b-715ee3c678d3`,
    title: 'KU-sync sau đợt band trên ô prompt',
  },
]

const LO304: Known = {
  ref: 'LO-304',
  url: `${TASKS}c59a4de9-28e7-4211-94b1-ce3497aa359a`,
  title: 'Zero-downtime deploy: gỡ cửa sổ đứt ~11s do drain ghim trần grace, stack 1 replica',
}

// LO-304 has six subtasks. The six after them are made up so the count runs
// to two digits: never in progress, so never on the band, only counted.
const LO304_SUBTASKS: readonly Known[] = [
  { ref: 'LO-313', url: `${TASKS}a9fc36e6-331f-491f-b678-a98007a60f9a`, title: 'Thước đo cửa sổ đứt ở tầng NGƯỜI DÙNG: poll xuyên deploy, chứng âm bắt buộc' },
  { ref: 'LO-314', url: `${TASKS}82510e74-ab31-41e4-8c54-ec2243cada9c`, title: 'Đo và cắt đuôi TTL resolver: nginx còn trỏ IP chết tới 10s sau recreate' },
  { ref: 'LO-315', url: `${TASKS}a777fe0b-da03-409e-868d-0c310418c55b`, title: 'auth-service + share-service: khuôn shutdown có deadline — mìn ngủ, không có triệu chứng prod' },
  { ref: 'LO-316', url: `${TASKS}5388a322-5429-43d1-8a9f-21857c6ef619`, title: 'Chốt policy stop_grace_period cho cả stack, hoà giải với deadline trong app' },
  { ref: 'LO-317', url: `${TASKS}a19f595b-4bb9-4a6a-9087-ce8d457ed4e3`, title: 'do_conf: smoke phủ đủ vhost, và cân nhắc cô lập lô recreate' },
  { ref: 'LO-318', url: `${TASKS}f8b9a683-bf50-41aa-bdec-0ca8cb13603a`, title: 'Deploy không rơi request: chuyển traffic sang bản mới trước khi gỡ bản cũ' },
  ...[7, 8, 9, 10, 11, 12].map(n => ({ ref: `demo-${n}`, url: LO304.url, title: `Made-up subtask ${n}` })),
]

const LO693: Known = {
  ref: 'LO-693',
  url: `${TASKS}151c02d8-7117-4226-b7b9-c1290b10abbb`,
  title: 'Panel task Lorvel trong Claude Code: mod trong plugin lorvel, chọn task và bấm chạy lệnh',
}

const LO693_SUBTASKS: readonly Known[] = [
  { ref: 'LO-694', url: `${TASKS}cf88e00d-397a-42f6-9b25-a903ef081e5d`, title: 'Khung mod và prototype đầy đủ trên dữ liệu giả' },
  { ref: 'LO-695', url: `${TASKS}cbcef8c0-9b06-4877-81d6-858d97e01a70`, title: 'Panel đọc dữ liệu thật và nhận task đang làm' },
  { ref: 'LO-696', url: `${TASKS}8c9ac1e6-8f64-4a4f-b6cb-d55933300b67`, title: 'Nút chạy lệnh và bảng khởi chạy' },
  { ref: 'LO-697', url: `${TASKS}1ff5fafa-6867-4644-8ef5-88827f9d43c0`, title: 'Theo dõi lượt chạy và phanh tay trước push' },
  { ref: 'LO-698', url: `${TASKS}eccc1879-286d-40fb-931e-af438e8e9dc0`, title: 'Kiểm đầu-cuối trên bản cài từ marketplace' },
  { ref: 'LO-699', url: `${TASKS}1766dfd0-e670-4116-ba1b-c777d028ce45`, title: 'KU-sync' },
]

/** `known` at status `def`, its subtasks at the statuses `defs` gives, in order. */
function top(known: Known, def: Def, subtasks: readonly Known[] = [], defs: readonly Def[] = []): TopTask {
  return {
    ...known,
    ...DEFS[def],
    subtasks: subtasks.map((one, at) => ({ ...one, ...DEFS[defs[at] ?? 'todo'] })),
  }
}

function state(name: string, task: TopTask, style: WorkingStyle = 'first'): DemoState {
  return { name, band: bandOf(task), style }
}

export const STATES: readonly DemoState[] = [
  state('A task with no subtasks', top(LO702, 'in_progress')),
  state('A parent at 0/4, no subtask in progress: one line', top(LO704, 'todo', LO704_SUBTASKS, ['todo', 'todo', 'todo', 'todo'])),
  state(
    '/lorvel:task-work LO-707 names a subtask: the band shows its parent LO-704',
    top(LO704, 'in_progress', LO704_SUBTASKS, ['completed', 'completed', 'in_progress', 'todo']),
  ),
  state(
    'The subtask in progress is Ready for Production',
    top(LO704, 'in_progress', LO704_SUBTASKS, ['completed', 'completed', 'ready', 'todo']),
  ),
  state(
    'Two subtasks in progress, the first shown with +1 more',
    top(LO704, 'in_progress', LO704_SUBTASKS, ['completed', 'ready', 'in_progress', 'todo']),
    'first',
  ),
  state(
    'Two subtasks in progress, a line each',
    top(LO704, 'in_progress', LO704_SUBTASKS, ['completed', 'ready', 'in_progress', 'todo']),
    'each',
  ),
  state(
    'Every subtask done, the parent not closed: one line',
    top(LO704, 'ready', LO704_SUBTASKS, ['completed', 'completed', 'completed', 'completed']),
  ),
  state(
    'Twelve subtasks, one dropped, a long title (six subtasks made up)',
    top(LO304, 'in_progress', LO304_SUBTASKS, [
      'completed', 'completed', 'completed', 'completed', 'in_progress', 'todo',
      'completed', 'dropped', 'completed', 'todo', 'todo', 'todo',
    ]),
  ),
  state(
    'The task is closed',
    top(LO704, 'completed', LO704_SUBTASKS, ['completed', 'completed', 'completed', 'completed']),
  ),
  state(
    'The task was dropped: 4 done, 2 dropped',
    top(LO693, 'dropped', LO693_SUBTASKS, ['completed', 'completed', 'completed', 'completed', 'dropped', 'dropped']),
  ),
  { name: 'Not read yet: no Lorvel call has named the server', band: { kind: 'waiting', ref: LO704.ref }, style: 'first' },
  { name: 'Could not read: the Lorvel server is not connected', band: { kind: 'unreachable', ref: LO704.ref }, style: 'first' },
  { name: 'No /lorvel:* command in this session: no band', band: null, style: 'first' },
]
