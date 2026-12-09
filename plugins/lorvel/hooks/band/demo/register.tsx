// LO-706 demo: the band drawn on hand-written data, one state at a time.
// `/lorvel-band-demo` shows the next state, `/lorvel-band-demo <n>` state n.
// Loaded as its own dev mod, `lorvel-band-demo` (see assemble.sh); the plugin
// `lorvel` does not load it.
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { bandView } from '../ui'
import { STATES } from './fixtures'

const COMMAND = 'lorvel-band-demo'

const shown = atom({ plugin: 'lorvel-band-demo', key: 'shown' } as const, 0)

/** What the band was last drawn into, for the command to report. */
let drawnInto: { surface: string; maxRows: number; bodyColumns: number } | null = null

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'LO-706 demo: show the next state of the Lorvel band, or state n',
      argumentHint: '[n]',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const asked = e.args.trim()
    const now = await read($, shown)
    const pick = asked === '' ? (now + 1) % STATES.length : /^\d+$/.test(asked) ? Number(asked) - 1 : -1

    if (pick < 0 || pick >= STATES.length) {
      return { text: `Give a state from 1 to ${STATES.length}, or nothing for the next one.`, isTextDisplayOnly: true }
    }
    await update($, shown, () => pick)

    return { text: report(pick), isTextDisplayOnly: true }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    drawnInto = { surface: e.surface, maxRows: e.props.maxRows, bodyColumns: e.props.bodyColumns }
    const state = STATES[await read($, shown)]

    if (e.props.hasSurvey || state === undefined || state.band === null) {
      return next(e)
    }

    return bandView($.ui.resolve(e), state.band, state.style)
  })
}

function report(pick: number): string {
  const into = drawnInto
    ? `last drawn on ${drawnInto.surface}: maxRows ${drawnInto.maxRows}, bodyColumns ${drawnInto.bodyColumns}`
    : 'not drawn since the mod loaded'

  return `${pick + 1}/${STATES.length}: ${STATES[pick]?.name ?? ''} (${into})`
}
