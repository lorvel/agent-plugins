// The band's own reads of the Lorvel server, through the session's connection.
// They come back through the plugin's `tool.call` hooks with the plugin as
// their origin, which is how the band tells them from Claude's calls.
import type { EngineInterface } from 'claude-code'

import type { TopTask } from '../../../types'
import type { Read } from './parse'
import { jsonOf, readOf } from './parse'

async function getTask($: EngineInterface, server: string, taskId: string): Promise<Read> {
  const result = await $.mcp.call(server, 'get_task', { task_id: taskId })
  const text = result.content.map(block => block.text ?? '').join('')
  if (result.isError) {
    throw new Error(text.split('\n')[0] || 'get_task answered with an error')
  }
  const read = readOf(jsonOf(text))
  if (read === null) {
    throw new Error(`get_task did not answer with a task for ${taskId}`)
  }

  return read
}

/** The top-level task of `ref`: the task itself, or its parent when it is a subtask. */
export async function readTop($: EngineInterface, server: string, ref: string): Promise<TopTask> {
  const read = await getTask($, server, ref)
  if (read.parentId === null) {
    return read.task
  }
  const parent = await getTask($, server, read.parentId)

  return parent.task
}
