// Small pieces the screens share.
import type { Color } from 'claude-code'

import type { KnownTask, StatusCategory } from '../data'

export const STATUS_MARK: Record<StatusCategory, string> = {
  todo: '○',
  in_progress: '◐',
  completed: '●',
  dropped: '⊘',
}

export const STATUS_TONE: Record<StatusCategory, Color | undefined> = {
  todo: undefined,
  in_progress: 'warning',
  completed: 'success',
  dropped: 'inactive',
}

/**
 * The status as a person reads it where the category already shows (a group
 * heading, the mark): only a def of the project's own, such as Backlog or
 * Ready for Production, adds a word.
 */
export function ownStatus(task: Pick<KnownTask, 'status' | 'status_def'>): string | null {
  return task.status_def.slug === task.status ? null : task.status_def.label
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** How long ago `iso` was, from `now` (ms): `just now`, `5 min ago`, `3 h ago`, `2 d ago`, then the date. */
export function ago(iso: string, now: number): string {
  const at = Date.parse(iso)
  if (Number.isNaN(at)) {
    return iso
  }
  const past = now - at
  if (past < MINUTE) {
    return 'just now'
  }
  if (past < HOUR) {
    return `${Math.floor(past / MINUTE)} min ago`
  }
  if (past < DAY) {
    return `${Math.floor(past / HOUR)} h ago`
  }
  if (past < 7 * DAY) {
    return `${Math.floor(past / DAY)} d ago`
  }
  const day = new Date(at)

  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`
}

/** The first line of a note that says something, without its markdown marks. */
export function gist(note: string): string {
  const line = note.split('\n').find(one => one.trim() !== '') ?? ''

  return line
    .replace(/^\s*(#{1,6}\s+|[-*]\s+|>\s*)/, '')
    .replace(/\*\*|__/g, '')
    .trim()
}
