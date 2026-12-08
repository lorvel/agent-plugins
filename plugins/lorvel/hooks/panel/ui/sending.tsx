// What the panel says about the commands its buttons send: one waiting for the
// session to take it, one the session refused, or a session that would make a
// press wait. A command waits in the queue from the press until the session
// takes it (`$.command.run` resolves then, LO-696 log).
import type { El, PanelActions, PanelModel } from './model'

export function sendingView(el: El, model: PanelModel, actions: PanelActions) {
  const { Box, Button, Text } = el
  const sending = model.sending

  if (sending?.state === 'queued') {
    return (
      <Box flexDirection="column">
        <Text weight="semibold">{`Queued: ${sending.line}`}</Text>
        <Text size="footnote" dimColor>
          It runs once Claude is free.
        </Text>
      </Box>
    )
  }
  if (sending?.state === 'failed') {
    return (
      <Box columnGap={1} alignItems="flex-start">
        <Box flexGrow={1} flexShrink={1}>
          <Text color="error">{`Could not send ${sending.line}: ${sending.message}`}</Text>
        </Box>
        <Button key="dismiss" label="Dismiss" dimColor onPress={() => actions.dismiss()} />
      </Box>
    )
  }
  if (model.session === 'busy') {
    return (
      <Text size="footnote" dimColor>
        Claude is busy: what you press waits until it is free.
      </Text>
    )
  }
  if (model.session === 'waiting') {
    return (
      <Text size="footnote" dimColor>
        Claude is waiting for your answer: what you press runs after this turn.
      </Text>
    )
  }

  return null
}
