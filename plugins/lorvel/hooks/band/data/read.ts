// The band's own reads of the Lorvel server, through the session's connection.
// They come back through the plugin's `tool.call` hooks with the plugin as
// their origin, which is how the band tells them from Claude's calls.
import type { EngineInterface, McpToolResult } from 'claude-code'

import type { TopTask } from '../../../types'
import type { Read } from './parse'
import { jsonOf, readOf } from './parse'

/**
 * The engine refused the call before the server answered: most often a server
 * still connecting as the session opens (`no connected MCP tool …`), but also
 * one that waits on sign-in, is turned off, or is not in this session. Its
 * message is the first line of the engine's.
 */
export class Unreached extends Error {}

/** The first line of what went wrong. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)

  return text.split('\n')[0] || 'no answer'
}

async function getTask($: EngineInterface, server: string, taskId: string): Promise<Read> {
  let result: McpToolResult
  try {
    result = await $.mcp.call(server, 'get_task', { task_id: taskId })
  } catch (error) {
    throw new Unreached(messageOf(error))
  }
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
