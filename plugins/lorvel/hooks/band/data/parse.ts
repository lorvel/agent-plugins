// Reading Lorvel's answers. A value counts as a task only when it has the shape
// of one: a server that is not Lorvel may have a tool called `get_task` too.
import type { StatusCategory, TaskFields, TopTask } from '../../../types'
import { REF } from './calls'

const CATEGORIES: readonly string[] = ['todo', 'in_progress', 'completed', 'dropped']

type Json = Record<string, unknown>

/** What a Lorvel answer says of the task it is about: enough to learn its server and match it. */
export type Named = { id: string; ref: string; parentId: string | null }

/** A task as `get_task` answers it, and the parent it names, if any. */
export type Read = { task: TopTask; parentId: string | null }

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function fieldsOf(value: unknown): TaskFields | null {
  if (!isObject(value) || !isObject(value.status_def)) {
    return null
  }
  const id = stringOf(value.id)
  const ref = stringOf(value.ref)
  const url = stringOf(value.url)
  const title = stringOf(value.title)
  const slug = stringOf(value.status_def.slug)
  const label = stringOf(value.status_def.label)
  const status = stringOf(value.status)
  if (id === null || ref === null || !REF.test(ref) || url === null || title === null || slug === null || label === null) {
    return null
  }
  if (status === null || !CATEGORIES.includes(status)) {
    return null
  }

  return { id, ref, url, title, status: status as StatusCategory, status_def: { slug, label } }
}

/** JSON text as a value, or undefined when it is not JSON. */
export function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/** The task `get_task` answered with, or null when the answer is not one. */
export function readOf(value: unknown): Read | null {
  const task = fieldsOf(value)
  if (task === null || !isObject(value) || !Array.isArray(value.subtasks)) {
    return null
  }
  const subtasks = value.subtasks.map(fieldsOf).filter((one): one is TaskFields => one !== null)

  return { task: { ...task, subtasks }, parentId: stringOf(value.parent_id) }
}

/**
 * The task a Lorvel tool answered about: `get_task`, `update_task` and
 * `create_task` answer with the task, `log_progress` with its entry and the
 * task beside it. Null for anything else, `reorder_subtasks`' answer included.
 */
export function namedIn(tool: string, text: string): Named | null {
  const value = jsonOf(text)
  const body = tool === 'log_progress' && isObject(value) ? value.task : value
  const task = fieldsOf(body)
  if (task === null || !isObject(body)) {
    return null
  }

  return { id: task.id, ref: task.ref, parentId: stringOf(body.parent_id) }
}
