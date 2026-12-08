// A run of /lorvel:task-work: its phases, its three gates and the brake before
// push, as the prototype the owner approved drew them (LO-694). The panel sees
// a run only through the tool calls that reach it, so phases 1, 3 and 4 are
// estimated, and the screen says so.
import type { Color } from 'claude-code'

import type { Run } from '../../../types'
import type { GateState, PhaseState, RunView, Wait } from '../run'
import { runView } from '../run'
import type { El, PanelActions, PanelModel } from './model'

export const PHASE_MARK: Record<PhaseState, string> = {
  done: '✓',
  active: '▶',
  waiting: '⏸',
  pending: '·',
}

const GATE_WORDS: Record<GateState, string> = {
  on: 'on',
  off: 'off',
  'repo-default': "on if the repository's default says so",
  waiting: 'waiting for you',
  passed: 'passed',
}

const GATE_TONE: Record<GateState, Color | undefined> = {
  on: undefined,
  off: 'inactive',
  'repo-default': undefined,
  waiting: 'warning',
  passed: 'success',
}

const WAIT_LINES: Record<NonNullable<Wait>, string> = {
  'STOP-1': 'Claude asked something it could not settle alone. Answer in the chat.',
  'STOP-2': 'The plan is waiting for your approval in the chat.',
  'STOP-3': 'The diff is waiting for your approval: nothing is committed yet.',
  brake: 'The brake is holding git push until you answer.',
  chat: 'Waiting on you in the chat.',
}

export function viewOf(model: PanelModel, run: Run): RunView {
  return runView(run, model.repo, model.session)
}

/** The run in one line: `▶ 3 Implement (est.)`, `⏸ 2 Plan · STOP-2`, or `✓ Done`. */
export function runLine(view: RunView): string {
  if (view.isDone) {
    return '✓ Done'
  }
  const now = view.phases.find(one => one.state === 'active' || one.state === 'waiting') ?? view.phases[0]!
  const { phase, state } = now
  const gate = view.wait === null || view.wait === 'chat' ? '' : ` · ${view.wait === 'brake' ? 'brake' : view.wait}`

  return `${PHASE_MARK[state]} ${phase.n} ${phase.name}${phase.isEstimated ? ' (est.)' : ''}${gate}`
}

function endLine(run: Run): string {
  return run.end === 'dropped' ? 'Done: the task was dropped.' : 'Done: the task is closed.'
}

export function runningView(el: El, model: PanelModel, actions: PanelActions, run: Run, title: string | null) {
  const { Box, Button, Text } = el
  const view = viewOf(model, run)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box columnGap={1}>
        <Button key="back-task" label={`← ${run.ref}`} dimColor onPress={() => actions.openTask(run.ref)} />
      </Box>
      <Box flexDirection="column">
        <Text size="caption" dimColor>
          {`RUN · ${run.ref}`}
        </Text>
        <Text size="heading" weight="semibold">
          {title ?? run.ref}
        </Text>
        <Text size="footnote" dimColor wrap="truncate-end">
          {run.line}
        </Text>
      </Box>
      <Box flexDirection="column">
        {view.phases.map(({ phase, state }) => (
          <Text
            key={`phase-${phase.n}`}
            weight={state === 'active' || state === 'waiting' ? 'semibold' : undefined}
            dimColor={state === 'pending'}
            color={state === 'waiting' ? 'warning' : undefined}
          >
            {`${PHASE_MARK[state]} ${phase.n} ${phase.name}${phase.isEstimated ? ' (estimated)' : ''}${phase.gate ? ` · ${phase.gate}` : ''}`}
          </Text>
        ))}
      </Box>
      <Box flexDirection="column">
        {view.gates.map(({ gate, state }) => (
          <Text key={`gate-${gate}`} color={GATE_TONE[state]}>
            {`${gate} ${GATE_WORDS[state]}`}
          </Text>
        ))}
      </Box>
      {view.isDone ? (
        <Text color="success">{endLine(run)}</Text>
      ) : (
        view.wait !== null && <Text color="warning">{WAIT_LINES[view.wait]}</Text>
      )}
      {run.brake !== 'off' && !view.isDone && (
        <Text>
          {run.brake === 'asking' ? 'Brake · git push is waiting for your answer' : 'Brake · armed: asks you before git push runs'}
        </Text>
      )}
      <Text size="footnote" dimColor>
        Phases 1, 3 and 4 are estimated from the tool calls the panel can see.
      </Text>
    </Box>
  )
}
