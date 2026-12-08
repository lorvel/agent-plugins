// The pane: which screen to draw, inside the prototype's frame.
import { SCENARIOS, TASKS } from '../data'
import { detailView } from './detail'
import { widgetView } from './glance'
import { launchView } from './launch'
import { listView } from './list'
import type { El, PanelActions, PanelModel } from './model'
import { currentRun, runOf } from './model'
import { runningView } from './running'
import { errorView, noServerView } from './states'

function screen(el: El, model: PanelModel, actions: PanelActions) {
  const source = model.scenario.source
  if (source.kind === 'no-server') {
    return noServerView(el)
  }
  if (source.kind === 'error') {
    return errorView(el, actions, source)
  }

  const ref = model.view.ref
  const task = ref ? TASKS[ref] : undefined
  const run = runOf(model)
  if (task === undefined || model.view.screen === 'list') {
    return listView(el, model, actions)
  }
  if (model.view.screen === 'launch') {
    return launchView(el, model, actions, task)
  }
  if (model.view.screen === 'running' && run !== null) {
    return runningView(el, model, actions, task, run)
  }

  return detailView(el, model, actions, task)
}

export function paneView(el: El, model: PanelModel, actions: PanelActions) {
  const { Box, Select, Text } = el
  if (model.placement === 'widget') {
    return widgetView(el, model, actions, currentRun(model))
  }

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Text bold color="warning">
          PROTOTYPE · fake data
        </Text>
        <Select
          key="scenario"
          label="Scenario"
          options={SCENARIOS.map(one => ({ value: one.id, label: one.label }))}
          value={model.scenario.id}
          onSelect={value => void actions.pickScenario(value)}
        />
      </Box>
      {screen(el, model, actions)}
      {model.sent && <Text dimColor>Would send: {model.sent.command}</Text>}
    </Box>
  )
}
