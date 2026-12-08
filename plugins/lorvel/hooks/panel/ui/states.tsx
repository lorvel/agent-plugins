// What the pane says when there is no data to draw.
import type { Source } from '../data'
import type { El, PanelActions } from './model'

export function noServerView(el: El) {
  const { Box, Text } = el

  return (
    <Box flexDirection="column">
      <Text bold>No Lorvel server in this session</Text>
      <Text dimColor>The panel reads your tasks through the Lorvel MCP server you connected.</Text>
      <Text dimColor>Connect it with /mcp, then open the panel again.</Text>
    </Box>
  )
}

export function errorView(el: El, actions: PanelActions, source: Extract<Source, { kind: 'error' }>) {
  const { Box, Button, Text } = el

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Text bold color="error">
          The Lorvel server "{source.server}" answered with an error
        </Text>
        <Text wrap="truncate-end">{source.message}</Text>
      </Box>
      <Box columnGap={1}>
        <Button key="retry" label="Retry" onPress={() => actions.retry()} />
      </Box>
      <Text dimColor>If it keeps failing, reconnect the server with /mcp.</Text>
    </Box>
  )
}
