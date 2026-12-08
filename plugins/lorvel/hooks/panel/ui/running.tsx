// A run of /lorvel:task-work: its phases, its three gates and the brake.
import type { RunFixture, TaskDetail } from '../data'
import { runView, taskWorkCommand } from '../run'
import type { El, PanelActions, PanelModel } from './model'
import { GATE_TONE, GATE_WORDS, PHASE_MARK } from './parts'

export function runningView(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail, run: RunFixture) {
  const { Box, Button, Text } = el
  const view = runView(run, model.brakeAsk)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box columnGap={1}>
        <Button key="back" label="← Task" onPress={() => actions.openTask(task.ref)} />
      </Box>
      <Box flexDirection="column">
        <Text bold>
          Running {task.ref} · {task.title}
        </Text>
        <Text dimColor wrap="truncate-end">
          {taskWorkCommand(run.ref, run)}
        </Text>
      </Box>
      <Box flexDirection="column">
        {view.phases.map(({ phase, state }) => (
          <Text
            bold={state === 'active' || state === 'waiting'}
            dimColor={state === 'pending'}
            color={state === 'waiting' ? 'warning' : undefined}
          >
            {PHASE_MARK[state]} {phase.n} {phase.name}
            {phase.isEstimated ? ' (estimated)' : ''}
            {phase.gate ? ` · ${phase.gate}` : ''}
          </Text>
        ))}
      </Box>
      <Box flexDirection="column">
        {view.gates.map(({ gate, state }) => (
          <Text color={GATE_TONE[state]}>
            {gate} {GATE_WORDS[state]}
          </Text>
        ))}
      </Box>
      {view.waitingFor && <Text color="warning">{view.waitingFor}</Text>}
      {view.brake !== 'off' && (
        <Box flexDirection="column">
          <Text>
            Brake · {view.brake === 'asking' ? 'git push is waiting for your answer' : 'armed: asks you before git push runs'}
          </Text>
          {/* While the brake asks, a second press would ask twice. */}
          {view.brake === 'armed' && (
            <Button
              key="simulate-push"
              label="Simulate the push (prototype)"
              onPress={() => actions.simulatePush(task.ref)}
            />
          )}
        </Box>
      )}
      <Text dimColor>Phases 1, 3 and 4 are estimated from the tool calls the panel can see.</Text>
    </Box>
  )
}
