// The band above the prompt: the top-level task on the first line, and the
// subtask in progress on a line under it, with `+N more` when others are too.
// No subtask in progress, no second line. The form the owner chose in LO-705
// and approved on fake data in LO-706. An arrow opens the second line, to say
// it is a subtask of the task above (LO-716): a drawing in the desktop app, `↳`
// in the terminal. In the desktop app a copy icon follows each ref (LO-714),
// and a narrow line cuts its title first, then drops its status label: the ref
// and the count or `+N more` stay whole.
import type { Color, Elements, RenderNode, UiPressArgument } from 'claude-code'

import type { CopyFlash, StatusCategory, TaskFields } from '../../../types'
import type { Band } from './model'

/** The elements of the surface drawing the band. */
export type El = Pick<Elements['terminal'], 'Box' | 'Text' | 'Link'>

/**
 * The copy icon beside each ref, on the desktop app alone: the terminal has no
 * `Svg`. `flash` is the last press while it shows; `press` copies a ref.
 */
export type Copy = {
  Button: Elements['desktop']['Button']
  Svg: Elements['desktop']['Svg']
  flash: CopyFlash | null
  press: (ref: string, pressed: UiPressArgument) => Promise<void>
}

/** Cells the icon takes beside the ref, its gap included. */
const COPY_CELLS = 2

/** Why the last copy of `ref` failed, while that shows, as the band words it. */
function failureOf(copy: Copy | null, ref: string): string | null {
  const flash = copy?.flash

  return flash?.ref === ref && flash.reason !== null ? `Not copied · ${flash.reason}` : null
}

// The icon's shapes sit 5.5 units lower in a taller viewBox, at the same
// 14/24 scale, so that the icon is level with the ref beside it: measured on
// the desktop app 2.1.337, a 14×14 icon sat about 3 px above the text.
const ICON_WIDTH = 14
const ICON_HEIGHT = (29.5 * ICON_WIDTH) / 24

function icon(stroke: string, shapes: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -5.5 24 29.5" fill="none" ' +
    `stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`
  )
}

/** A grey that reads on light and dark. */
const GREY = '#8a8a8a'

/** Two overlapping squares. */
export const COPY_ICON = icon(
  GREY,
  '<rect x="9" y="9" width="12" height="12" rx="2"/>' +
    '<path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
)

/** A tick, in green, for a moment after a copy. */
export const COPIED_ICON = icon('#3fa05f', '<path d="M4 12.5l5 5L20 6.5"/>')

/**
 * An arrow down from the task above, then right to the subtask: `↳` drawn.
 * Its shapes are raised 2 units in the viewBox: standing bare in a Box, not in
 * a Button as the copy icon does, it otherwise sits about 1.3 px below the text
 * beside it (measured on the desktop app, LO-716).
 */
export const BRANCH_ICON = icon(GREY, '<path d="M5 2v7a4 4 0 0 0 4 4h11"/><path d="M16 9l4 4-4 4"/>')

/** The same arrow, where the surface draws no Svg. */
export const BRANCH_MARK = '↳'

export const STATUS_MARK: Record<StatusCategory, string> = {
  todo: '○',
  in_progress: '◐',
  completed: '●',
  dropped: '⊘',
}

/**
 * The colour of a line's mark and status label, one per status category, as the
 * webapp's (LO-730): to do grey, in progress blue, completed green, dropped red.
 * No theme key is named for blue: `ide` is the one that draws blue in the desktop
 * app's light and dark themes and in the terminal's dark theme, where
 * `suggestion`, `permission` and `remember` draw a pale violet (measured on
 * 2.1.346; the terminal's other themes not measured). `error` is also the red
 * of the band's failures, beside the ref or in place of a task.
 */
export const STATUS_TONE: Record<StatusCategory, Color> = {
  todo: 'inactive',
  in_progress: 'ide',
  completed: 'success',
  dropped: 'error',
}

/**
 * Cells before the second line's mark: the arrow and the gap after it, as wide
 * as the first line's mark and its gap, so the mark sits under the ref.
 */
const INDENT = 2

/**
 * Cells the title keeps before the status label gives way: on a band too
 * narrow for that, the label goes and the title is cut further.
 */
export const MIN_TITLE = 16

/**
 * `columns`: the cells the band is laid out in, as the engine says
 * (`bodyColumns`). `copy`: the icon beside each ref, null for none.
 */
export function bandView(el: El, band: Band, columns: number, copy: Copy | null) {
  const { Box, Text } = el

  if (band.kind !== 'task') {
    return (
      <Box columnGap={1}>
        <Text weight="semibold">{band.ref}</Text>
        <Box flexGrow={1} flexShrink={1}>
          {band.kind === 'waiting' ? (
            <Text dimColor wrap="truncate-end">
              Waiting for Claude’s first Lorvel call
            </Text>
          ) : band.kind === 'connecting' ? (
            <Text dimColor wrap="truncate-end">
              {`Connecting to ${band.server}…`}
            </Text>
          ) : (
            <Text color="error" wrap="truncate-end">
              {`Couldn’t read the task · ${band.reason}`}
            </Text>
          )}
        </Box>
      </Box>
    )
  }

  const first = band.working[0]
  const more = band.working.length - 1
  const count = band.progress && `${band.progress.done}/${band.progress.total}`

  return (
    <Box flexDirection="column">
      {taskLine(el, band.task, null, count, columns, copy)}
      {first !== undefined && taskLine(el, first, branch(el, band.task.ref, copy), more > 0 ? `+${more} more` : null, columns, copy)}
    </Box>
  )
}

/**
 * The arrow that opens the second line, saying it is a subtask of `parent`:
 * drawn where the surface has `Svg` — the desktop app, the one surface with a
 * `copy` — and `↳` elsewhere. It and its gap take the `INDENT` cells.
 */
function branch(el: El, parent: string, copy: Copy | null) {
  const { Box, Text } = el

  return (
    <Box flexShrink={0}>
      {copy === null ? (
        <Text dimColor>{BRANCH_MARK}</Text>
      ) : (
        <copy.Svg source={BRANCH_ICON} alt={`Subtask of ${parent}`} width={ICON_WIDTH} height={ICON_HEIGHT} />
      )}
    </Box>
  )
}

/**
 * Whether the status label fits on a line `columns` wide beside the rest of
 * it and a title of at least `MIN_TITLE` cells. `beside`: the cells right
 * after the ref, for its copy icon or the reason a copy failed.
 */
export function fitsStatus(
  task: TaskFields,
  indent: number,
  tail: string | null,
  columns: number,
  beside: number,
): boolean {
  const mark = 1 + 1
  const ref = task.ref.length + beside + 1
  const status = 1 + task.status_def.label.length
  const end = tail === null ? 0 : 1 + tail.length

  return columns >= indent + mark + ref + MIN_TITLE + status + end
}

/**
 * One task on one line: `lead` when there is one, mark, ref as a link, title
 * cut to fit, status, then `tail`. All but the title and the status never
 * shrink: the title is cut first, then the status label goes.
 */
function taskLine(el: El, task: TaskFields, lead: RenderNode | null, tail: string | null, columns: number, copy: Copy | null) {
  const { Box, Link, Text } = el
  const tone = STATUS_TONE[task.status]
  const failure = failureOf(copy, task.ref)
  const beside = copy === null ? 0 : failure === null ? COPY_CELLS : 1 + failure.length
  const indent = lead === null ? 0 : INDENT

  return (
    <Box columnGap={1}>
      {lead}
      <Box flexShrink={0}>
        <Text color={tone}>{STATUS_MARK[task.status]}</Text>
      </Box>
      <Box flexShrink={0} columnGap={copy === null ? 0 : 'xs'}>
        <Text weight="semibold">
          <Link href={task.url}>{task.ref}</Link>
        </Text>
        {copy !== null && failure === null && copyButton(copy, task.ref)}
      </Box>
      {failure !== null && (
        <Box flexShrink={1} minWidth={0}>
          <Text color="error" size="footnote" wrap="truncate-end">
            {failure}
          </Text>
        </Box>
      )}
      <Box flexGrow={1} flexShrink={1} minWidth={0}>
        <Text wrap="truncate-end">{task.title}</Text>
      </Box>
      {fitsStatus(task, indent, tail, columns, beside) && (
        <Box flexShrink={0}>
          <Text color={tone} size="footnote">
            {task.status_def.label}
          </Text>
        </Box>
      )}
      {tail !== null && (
        <Box flexShrink={0}>
          <Text dimColor tabular size="footnote">
            {tail}
          </Text>
        </Box>
      )}
    </Box>
  )
}

/**
 * The icon that copies `ref`, a tick for a moment once it copied. A copy that
 * failed shows why in its place, beside the ref: see `taskLine`.
 */
function copyButton(copy: Copy, ref: string) {
  const { Button, Svg } = copy
  const isCopied = copy.flash?.ref === ref

  return (
    <Button key={`copy:${ref}`} plain label={`${isCopied ? 'Copied' : 'Copy'} ${ref}`} onPress={pressed => copy.press(ref, pressed)}>
      <Svg source={isCopied ? COPIED_ICON : COPY_ICON} alt={isCopied ? 'Copied' : 'Copy'} width={ICON_WIDTH} height={ICON_HEIGHT} />
    </Button>
  )
}
