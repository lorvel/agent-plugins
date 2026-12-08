// Small pieces the screens share.
import type { Color } from 'claude-code'

import type { StatusCategory } from '../data'
import type { GateState, PhaseState } from '../run'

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

export const PHASE_MARK: Record<PhaseState, string> = {
  done: '✓',
  active: '▶',
  waiting: '⏸',
  pending: '·',
}

export const GATE_WORDS: Record<GateState, string> = {
  on: 'on',
  off: 'off',
  'repo-default': 'repo default',
  waiting: 'waiting for you',
  passed: 'passed',
}

export const GATE_TONE: Record<GateState, Color | undefined> = {
  on: undefined,
  off: 'inactive',
  'repo-default': undefined,
  waiting: 'warning',
  passed: 'success',
}

/** `2026-12-08T09:40:00Z` as `2026-12-08 09:40 UTC`. */
export function when(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`
}

export function firstLine(text: string): string {
  return text.split('\n')[0] ?? ''
}
