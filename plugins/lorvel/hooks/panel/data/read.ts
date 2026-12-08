// The panel's own reads of the Lorvel server, through the session's connection.
import type { EngineInterface } from 'claude-code'

import { detailOf, jsonOf, pageOf } from './parse'
import type { TaskDetail, TaskList } from './types'

const PAGE = 100

async function callJson($: EngineInterface, server: string, tool: string, args: Record<string, unknown>) {
  const result = await $.mcp.call(server, tool, args)
  const text = result.content.map(block => block.text ?? '').join('')
  if (result.isError) {
    throw new Error(text.split('\n')[0] || `${tool} answered with an error`)
  }

  return jsonOf(text)
}

/** Open top-level tasks: those in progress first, then those not started, each by latest activity. */
export async function readOpenTasks($: EngineInterface, server: string): Promise<TaskList> {
  const doing = await callJson($, server, 'list_tasks', { status: 'in_progress', sortBy: 'last_activity_at', limit: PAGE })
  const waiting = await callJson($, server, 'list_tasks', { status: 'todo', sortBy: 'last_activity_at', limit: PAGE })
  const pages = [pageOf(doing), pageOf(waiting)]
  const rows = pages.flatMap(page => page?.rows ?? []).filter(row => row.parent_id === null)
  if (pages.some(page => page === null)) {
    throw new Error('list_tasks did not answer with a page of tasks')
  }

  return { rows, hasMore: pages.some(page => page?.hasMore === true) }
}

export async function readTask($: EngineInterface, server: string, ref: string): Promise<TaskDetail> {
  const answer = await callJson($, server, 'get_task', { task_id: ref })
  const task = detailOf(answer)
  if (task === null) {
    throw new Error(`get_task did not answer with a task for ${ref}`)
  }

  return task
}
