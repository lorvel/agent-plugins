// The launch sheet: Work opens it instead of running at once.
import type { TaskDetail } from '../data'
import { STOP2_OPTIONS, taskWorkCommand } from '../run'
import type { El, PanelActions, PanelModel } from './model'

export function launchView(el: El, model: PanelModel, actions: PanelActions, task: TaskDetail) {
  const { Box, Button, Select, Text } = el
  const choice = model.launch

  return (
    <Box flexDirection="column" rowGap={1}>
      <Text bold>
        Work {task.ref} · {task.title}
      </Text>
      <Box flexDirection="column">
        <Text>STOP-1 · Questions first</Text>
        <Text dimColor>Locked on: anything unclear is asked before any code is written.</Text>
      </Box>
      <Select
        key="stop2"
        label="STOP-2 · Plan approval"
        options={STOP2_OPTIONS.map(one => ({ value: one.value, label: one.label }))}
        value={choice.stop2}
        onSelect={value => void actions.setStop2(value)}
      />
      <Box flexDirection="column">
        <Text>STOP-3 · Diff approval</Text>
        <Button
          key="auto"
          label={`${choice.isAuto ? '[x]' : '[ ]'} --auto: commit and push once the gates are green`}
          onPress={() => actions.toggleAuto()}
        />
        {choice.isAuto ? (
          <Box flexDirection="column">
            <Text color="warning">--auto skips only your diff approval, for this run.</Text>
            <Text color="warning">A red gate or a review not run still stops it.</Text>
            <Text color="warning">A migration, a deploy pin or production data still waits for you.</Text>
            <Button
              key="brake"
              label={`${choice.isBrakeOn ? '[x]' : '[ ]'} Hold before push: ask me before git push runs`}
              onPress={() => actions.toggleBrake()}
            />
          </Box>
        ) : (
          <Text dimColor>You approve the diff before anything is committed.</Text>
        )}
      </Box>
      <Box flexDirection="column">
        <Text dimColor>Command</Text>
        <Text bold>{taskWorkCommand(task.ref, choice)}</Text>
      </Box>
      <Box columnGap={1}>
        <Button key="run" variant="primary" label="Run" onPress={() => actions.run(task.ref)} />
        <Button key="cancel" label="Cancel" onPress={() => actions.openTask(task.ref)} />
      </Box>
      <Text dimColor>--auto is never remembered: the sheet opens with it off every time.</Text>
    </Box>
  )
}
