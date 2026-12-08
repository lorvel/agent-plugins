// The short forms: the band above the prompt, and the Desktop widget.
import { TASKS } from '../data'
import type { RunFixture } from '../data'
import { runView } from '../run'
import type { El, PanelActions, PanelModel } from './model'
import { GATE_WORDS, PHASE_MARK, STATUS_MARK } from './parts'

function phaseLine(model: PanelModel, run: RunFixture) {
  const view = runView(run, model.brakeAsk)
  const now = view.phases.find(one => one.state === 'active' || one.state === 'waiting') ?? view.phases[0]!
  const gate = view.gates.find(one => one.state === 'waiting')

  return {
    view,
    text: `${PHASE_MARK[now.state]} ${now.phase.n} ${now.phase.name}${now.phase.isEstimated ? ' (est.)' : ''}`,
    waiting: gate ? `${gate.gate} ${GATE_WORDS[gate.state]}` : view.brake === 'asking' ? 'brake asking' : null,
  }
}

/** One row above the prompt while a task is being worked; nothing otherwise. */
export function bandView(el: El, model: PanelModel, actions: PanelActions, run: RunFixture) {
  const { Box, Button, Text } = el
  const line = phaseLine(model, run)
  const stop3 = line.view.gates.find(one => one.gate === 'STOP-3')

  return (
    <Box columnGap={1}>
      <Text bold>{run.ref}</Text>
      <Text>{line.text}</Text>
      {line.waiting ? (
        <Text color="warning">· {line.waiting}</Text>
      ) : (
        <Text dimColor>· STOP-3 {stop3 ? GATE_WORDS[stop3.state] : ''}</Text>
      )}
      <Button key="band-open" label="Panel" onPress={() => actions.openPanel()} />
    </Box>
  )
}

/** The minimized Desktop pane: read at a glance, since clicks may not reach it. */
export function widgetView(el: El, model: PanelModel, actions: PanelActions, run: RunFixture | null) {
  const { Box, Button, Text } = el
  const open = model.scenario.list.length

  if (run === null) {
    const ref = model.view.ref
    const task = ref ? TASKS[ref] : undefined

    return (
      <Box flexDirection="column">
        <Text bold>Lorvel</Text>
        <Text dimColor>
          {task ? `${STATUS_MARK[task.status]} ${task.ref} ${task.status_def.label}` : `${open} open tasks`}
        </Text>
        <Button key="widget-open" label="Open" plain onPress={() => actions.openPanel()} />
      </Box>
    )
  }

  const line = phaseLine(model, run)

  return (
    <Box flexDirection="column">
      <Text bold>{run.ref}</Text>
      <Text>{line.text}</Text>
      {line.waiting && <Text color="warning">{line.waiting}</Text>}
      <Button key="widget-open" label="Open" plain onPress={() => actions.openPanel()} />
    </Box>
  )
}
