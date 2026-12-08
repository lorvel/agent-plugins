// Reading Lorvel's answers. A value counts as a task only when it has the shape
// of one: a server that is not Lorvel may have a tool called `get_task` too.
import type { KnownTask, LogEntry, Rollup, StatusCategory, StatusDef, SubtaskRow, TaskDetail, TaskRow } from './types'

/** A task ref as Lorvel writes it: `LO-12`. */
export const REF = /^[A-Z][A-Z0-9]*-\d+$/

const CATEGORIES: readonly string[] = ['todo', 'in_progress', 'completed', 'dropped']

type Json = Record<string, unknown>

/** What one Lorvel answer says about its task, and the plan when it wrote one. */
export type Answer = { task: KnownTask; plan?: string | null }

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function statusOf(value: Json): { status: StatusCategory; status_def: StatusDef } | null {
  const def = value.status_def
  if (typeof value.status !== 'string' || !CATEGORIES.includes(value.status) || !isObject(def)) {
    return null
  }
  const slug = stringOf(def.slug)
  const label = stringOf(def.label)
  if (slug === null || label === null) {
    return null
  }

  return { status: value.status as StatusCategory, status_def: { slug, label } }
}

function rollupOf(value: unknown): Rollup | null {
  if (!isObject(value) || typeof value.completed !== 'number' || typeof value.total !== 'number') {
    return null
  }

  return value.total > 0 ? { completed: value.completed, total: value.total } : null
}

function subtaskOf(value: unknown): SubtaskRow | null {
  if (!isObject(value)) {
    return null
  }
  const ref = stringOf(value.ref)
  const title = stringOf(value.title)
  const url = stringOf(value.url)
  const status = statusOf(value)
  if (ref === null || !REF.test(ref) || title === null || url === null || status === null) {
    return null
  }

  return { ref, title, url, ...status }
}

function logOf(value: unknown): LogEntry | null {
  if (!isObject(value)) {
    return null
  }
  const createdAt = stringOf(value.created_at)
  const note = stringOf(value.note)

  return createdAt === null || note === null ? null : { created_at: createdAt, note }
}

function planOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/** The task row a Lorvel answer carries, or null when the value is not a task. */
export function rowOf(value: unknown): TaskRow | null {
  if (!isObject(value)) {
    return null
  }
  const id = stringOf(value.id)
  const ref = stringOf(value.ref)
  const title = stringOf(value.title)
  const url = stringOf(value.url)
  const status = statusOf(value)
  if (id === null || ref === null || !REF.test(ref) || title === null || url === null || status === null) {
    return null
  }

  return { id, ref, title, url, ...status, parent_id: stringOf(value.parent_id), rollup: rollupOf(value.rollup) }
}

/**
 * A task as `get_task` answers it, or null. Subtasks keep the array's order,
 * which is the order they are worked in; the log comes oldest first.
 */
export function detailOf(value: unknown): TaskDetail | null {
  const row = rowOf(value)
  if (row === null || !isObject(value) || !Array.isArray(value.subtasks) || !Array.isArray(value.progress_log)) {
    return null
  }

  return {
    ...row,
    plan: planOf(value.plan),
    subtasks: value.subtasks.map(subtaskOf).filter((one): one is SubtaskRow => one !== null),
    progress_log: value.progress_log.map(logOf).filter((one): one is LogEntry => one !== null),
  }
}

export function isDetail(task: KnownTask): task is TaskDetail {
  return 'subtasks' in task
}

/** JSON text as a value, or undefined when it is not JSON. */
export function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/**
 * The task a Lorvel tool answered about: `get_task` and `update_task` answer
 * with the task, `log_progress` with its entry and the task beside it.
 */
export function answerOf(tool: string, text: string): Answer | null {
  const value = jsonOf(text)
  const body = tool === 'log_progress' && isObject(value) ? value.task : value
  const task = detailOf(body) ?? rowOf(body)
  if (task === null) {
    return null
  }
  // `update_task` echoes the plan only when that call wrote it.
  const isPlanWritten = tool === 'update_task' && isObject(body) && 'plan' in body

  return isPlanWritten ? { task, plan: planOf((body as Json).plan) } : { task }
}

/**
 * What the panel knew of a task, with a new answer laid over it: a row keeps
 * the subtasks, plan and log already known, as a row does not carry them.
 */
export function merge(known: KnownTask | undefined, answer: Answer): KnownTask {
  const { task, plan } = answer
  if (isDetail(task) || known === undefined || !isDetail(known)) {
    return task
  }

  return plan === undefined ? { ...known, ...task } : { ...known, ...task, plan }
}

/** One page of `list_tasks`: its rows, and whether more pages follow. */
export function pageOf(value: unknown): { rows: TaskRow[]; hasMore: boolean } | null {
  if (!isObject(value) || !Array.isArray(value.items)) {
    return null
  }

  return {
    rows: value.items.map(rowOf).filter((one): one is TaskRow => one !== null),
    hasMore: value.hasMore === true,
  }
}
