// Which calls the band follows, and what it reads from them: the task a command
// names, the Lorvel server a project's tasks live on, and whether a write
// touched the task on the band.
import type { StatusCategory, TaskFields, TopTask } from '../../../types'

/** The command whose task is the one it creates: its arguments describe the work, and name no task. */
export const CREATE = 'lorvel:task-create'

/**
 * The commands that put a task on the band: typed, or run by Claude through
 * the Skill tool. The others name theirs by its ref.
 */
export const COMMANDS = ['lorvel:task-work', 'lorvel:task-plan', 'lorvel:task-split', CREATE] as const

const CLOSED: readonly StatusCategory[] = ['completed', 'dropped']

/** Whether a task is done with: completed or dropped. */
export function isClosed(task: TaskFields): boolean {
  return CLOSED.includes(task.status)
}

/** Claude's Lorvel calls the band listens to, by the tool's full name. */
export const LORVEL_CALL = /^mcp__(.+)__(get_task|update_task|log_progress|create_task|reorder_subtasks)$/

/** Those of them that can change a task. */
const WRITES: readonly string[] = ['update_task', 'log_progress', 'create_task', 'reorder_subtasks']

/** A task ref as Lorvel writes it: `LO-12`. */
export const REF = /^[A-Z][A-Z0-9]*-\d+$/

/** The server and the tool of a Lorvel call, from the tool's full name. */
export function callOf(tool: string): { server: string; tool: string } | null {
  const match = LORVEL_CALL.exec(tool)

  return match ? { server: match[1]!, tool: match[2]! } : null
}

export function isWrite(tool: string): boolean {
  return WRITES.includes(tool)
}

/** A command's arguments that are not flags, trimmed of punctuation, in capitals. */
function wordsOf(args: string): string[] {
  return args
    .trim()
    .split(/\s+/)
    .filter(word => word !== '' && !word.startsWith('-'))
    .map(word => word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').toUpperCase())
}

/**
 * The task a command names: its first word that is not a flag, when that word
 * is a ref. `lo-12 --plan` and `--plan LO-12` give `LO-12`.
 */
export function refIn(args: string): string | null {
  const first = wordsOf(args)[0]

  return first !== undefined && REF.test(first) ? first : null
}

/**
 * The words further along a command's arguments that have the shape of a ref.
 * Free text has them too (`ISO-8601`, `UTF-8`): one counts only for a project
 * whose server is already known.
 */
export function laterRefsIn(args: string): string[] {
  return wordsOf(args)
    .slice(1)
    .filter(word => REF.test(word))
}

/** A ref's project key: `LO` of `LO-12`. */
export function keyOf(ref: string): string {
  return ref.slice(0, ref.lastIndexOf('-'))
}

/** Where the server of a project's tasks is kept, across sessions: one per project key. */
export function storeKey(key: string): string {
  return `server:${key}`
}

/**
 * Whether a call names the task on the band or one of its subtasks: `named`
 * holds the ids and refs the call's arguments and answer carry. A ref matches
 * whatever its case.
 */
export function touches(top: TopTask, named: readonly unknown[]): boolean {
  const own = [top, ...top.subtasks].flatMap(task => [task.id.toUpperCase(), task.ref])

  return named.some(value => typeof value === 'string' && own.includes(value.toUpperCase()))
}
