// What the pane says when it has no task to draw.
import type { El, PanelActions } from './model'

export function noServerView(el: El) {
  const { Box, Text } = el

  return (
    <Box flexDirection="column" rowGap={1}>
      <Text size="heading" weight="semibold">
        No Lorvel call seen in this session yet
      </Text>
      <Text dimColor>
        The panel reads your tasks through the Lorvel server Claude uses here, and learns its name from Claude's
        first call to it.
      </Text>
      <Text dimColor>{'Ask Claude about a task, or run /lorvel:task-work <ref>.'}</Text>
    </Box>
  )
}

export function errorView(el: El, actions: PanelActions, server: string, message: string, hasBack: boolean) {
  const { Box, Button, Text } = el

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Text weight="semibold" color="error">
          The Lorvel server "{server}" answered with an error
        </Text>
        <Text wrap="truncate-end">{message}</Text>
      </Box>
      <Box columnGap={1}>
        <Button key="retry" label="Retry" variant="primary" onPress={() => actions.refresh()} />
        {hasBack && <Button key="back" label="← Tasks" dimColor onPress={() => actions.showList()} />}
      </Box>
      <Text size="footnote" dimColor>
        If it keeps failing, reconnect the server with /mcp.
      </Text>
    </Box>
  )
}

/** A task the panel has not read in full yet. */
export function pendingView(el: El, actions: PanelActions, ref: string, isReading: boolean) {
  const { Box, Button, Text } = el

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box justifyContent="space-between" columnGap={1}>
        <Button key="back" label="← Tasks" dimColor onPress={() => actions.showList()} />
        <Button key="refresh" label="Refresh" dimColor onPress={() => actions.refresh()} />
      </Box>
      <Text dimColor>{isReading ? `Reading ${ref}…` : `${ref} is not read yet: press Refresh.`}</Text>
    </Box>
  )
}
