// Which tool calls the panel follows, and what it reads from their names and
// arguments: the Lorvel server's name, and the ref a command was given.
import type { Current } from './types'
import { REF } from './parse'

/** The Lorvel tools whose calls name the server and the task. */
export const LORVEL_CALL = /^mcp__(.+)__(get_task|update_task|log_progress)$/

/** The command whose ref the band holds until the next command. */
export const TASK_WORK = 'lorvel:task-work'

/** The server and the tool of a Lorvel call, from the tool's full name. */
export function callOf(tool: string): { server: string; tool: string } | null {
  const match = LORVEL_CALL.exec(tool)

  return match ? { server: match[1]!, tool: match[2]! } : null
}

/** Where the last server seen is kept across sessions: one per folder. */
export function storeKey(cwd: string): string {
  return `server:${cwd}`
}

/** The first task ref among a command's arguments, in capitals: `lo-12 --plan` gives `LO-12`. */
export function refIn(args: string): string | null {
  const ref = args
    .trim()
    .split(/\s+/)
    .map(word => word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').toUpperCase())
    .find(word => REF.test(word))

  return ref ?? null
}

/** A command names the task: it holds until the next command. */
export function byCommand(ref: string): Current {
  return { ref, by: 'command' }
}

/** A Lorvel call names a task: it moves the band only while no command has named one. */
export function byCall(now: Current, ref: string): Current {
  return now === null || now.by === 'call' ? { ref, by: 'call' } : now
}
