// Work's launch sheet: pressing Work opens it, and nothing runs until Run.
// STOP-1 is fixed; STOP-2 has three settings; `--auto` is the person's say-so
// for this one run, off each time the sheet opens, and with it comes the brake
// before push, on each time. What the sheet previews is the very command Run
// sends: the brake is the panel's own, and no flag.
import type { RepoDefault } from '../../../types'
import { STOP2_OPTIONS, lineOf, workCommand } from '../run'
import type { El, PanelActions, PanelModel } from './model'
import { canSend } from './model'
import { sendingView } from './sending'

function repoLine(repo: RepoDefault): string {
  switch (repo.kind) {
    case 'reading':
      return "Reading this repository's default…"
    case 'on':
      return `This repository turns plan approval on (${repo.files}).`
    case 'off':
      return 'This repository leaves plan approval off.'
    case 'unknown':
      return "This repository's default could not be read here; the run reads it again itself."
  }
}

export function launchView(el: El, model: PanelModel, actions: PanelActions, ref: string, title: string | null) {
  const { Box, Button, Select, Text } = el
  const choice = model.launch
  const command = workCommand(ref, choice)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Text size="caption" dimColor>
          {`WORK · ${ref}`}
        </Text>
        <Text size="heading" weight="semibold">
          {title ?? ref}
        </Text>
      </Box>
      <Box flexDirection="column">
        <Text weight="semibold">STOP-1 · Questions first</Text>
        <Text size="footnote" dimColor>
          Always on: anything unclear is asked before any code is written.
        </Text>
      </Box>
      <Box flexDirection="column" rowGap="sm">
        <Select
          key="stop2"
          label="STOP-2 · Plan approval"
          options={STOP2_OPTIONS.map(one => ({ value: one.value, label: one.label }))}
          value={choice.stop2}
          onSelect={value => void actions.setStop2(value)}
        />
        <Text size="footnote" dimColor>
          {repoLine(model.repo)}
        </Text>
      </Box>
      <Box flexDirection="column" rowGap="sm">
        <Text weight="semibold">STOP-3 · Diff approval</Text>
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
          <Text size="footnote" dimColor>
            You approve the diff before anything is committed.
          </Text>
        )}
      </Box>
      <Box flexDirection="column">
        <Text size="caption" dimColor>
          COMMAND
        </Text>
        <Text>{lineOf(command)}</Text>
      </Box>
      {sendingView(el, model, actions)}
      <Box columnGap={1}>
        {canSend(model) && <Button key="run" variant="primary" label="Run" onPress={() => actions.run(ref)} />}
        <Button key="cancel" label="Cancel" dimColor onPress={() => actions.cancel()} />
      </Box>
      <Text size="footnote" dimColor>
        --auto is never remembered: the sheet opens with it off every time.
      </Text>
    </Box>
  )
}
