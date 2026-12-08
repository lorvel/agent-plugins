// The Lorvel task panel: a pane, a band above the prompt and a Desktop widget.
// PROTOTYPE (LO-694): fake data, and buttons that only show the command they
// would send. LO-695..697 put the person's Lorvel server and real runs behind it.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BrakeAsk, PanelView, Screen, Sent } from '../../types'
import { FIRST_SCENARIO, findScenario } from './data'
import { freshChoice, isStop2, taskWorkCommand } from './run'
import { bandView, currentRun, paneView } from './ui'
import type { PanelActions, PanelModel, Placement } from './ui'

const PANE = 'lorvel-task-panel'
const TITLE = 'Lorvel'
const COMMAND = 'lorvel-panel'
const PLACEMENTS = ['widget', 'full'] as const

// PROTOTYPE ONLY: each draw and press is recorded here, to show which seat each
// surface gave the pane and which presses reached the hook.
const MEASURE = '/private/tmp/claude-501/s/563909986735/scratchpad/probe-b'

// The scan that checks $.state reads an atom only from a const of the file that
// reads it. The plugin name must be the plugin's own: `lorvel` here, rewritten
// when the prototype is synced into a dev mod of another name.
const scenario = atom({ plugin: 'lorvel', key: 'scenario' } as const, FIRST_SCENARIO)
const view = atom({ plugin: 'lorvel', key: 'view' } as const, screenOf('list', null))
const launch = atom({ plugin: 'lorvel', key: 'launch' } as const, freshChoice())
const sent = atom({ plugin: 'lorvel', key: 'sent' } as const, null as Sent)
const brakeAsk = atom({ plugin: 'lorvel', key: 'brakeAsk' } as const, 'idle' as BrakeAsk)

function screenOf(screen: Screen, ref: string | null): PanelView {
  return { screen, ref }
}

async function record($: EngineInterface, name: string, data: Record<string, unknown>) {
  const at = await $.clock.now()
  await $.fs.write(`${MEASURE}/${name}.json`, JSON.stringify({ at, ...data }))
}

async function openPane($: EngineInterface, placement: (typeof PLACEMENTS)[number] | undefined) {
  // `full` is in the 2.1.335 types and not in the 2.1.327 CLI's: cast, so the
  // older validator passes while the Desktop app still gets the ask.
  const args = placement ? { id: PANE, title: TITLE, placement } : { id: PANE, title: TITLE }
  // Resolves once the pane closes, or at once when no surface places it.
  const closed = await $.ui.open(args as Parameters<typeof $.ui.open>[0])
  await record($, `open-${placement ?? 'default'}`, { result: closed })
}

// A press hook has 10 s of its own, and a person answers in their own time:
// awaited inside the press, this ask overran that budget on the Desktop app
// (LO-694), so the press starts it and returns.
async function askBeforePush($: EngineInterface, ref: string) {
  await update($, brakeAsk, () => 'asking')
  const answer = await $.ui
    .ask(`git push is about to run for ${ref}. Let it push?`, ['Hold', 'Push'])
    .catch(() => 'nothing (dismissed)')
  await update($, brakeAsk, () => 'idle')
  $.ui.toast(`Prototype: you chose ${answer}. Nothing was pushed.`)
}

async function pickScenario($: EngineInterface, id: string) {
  const picked = findScenario(id)
  await update($, scenario, () => picked.id)
  await update($, view, () => picked.start)
  await update($, launch, () => freshChoice())
  await update($, sent, () => null)
  await update($, brakeAsk, () => 'idle')
}

async function model($: EngineInterface, columns: number, placement: Placement): Promise<PanelModel> {
  return {
    scenario: findScenario(await read($, scenario)),
    view: await read($, view),
    launch: await read($, launch),
    sent: await read($, sent),
    brakeAsk: await read($, brakeAsk),
    columns,
    placement,
  }
}

function actionsFor($: EngineInterface, where: string): PanelActions {
  const pressed = (key: string) => record($, `press-${where}-${key}`, {})
  const send = async (command: string) => {
    await update($, sent, () => ({ command }))
    $.ui.toast(`Prototype: would send ${command}`)
  }

  return {
    pickScenario: async id => {
      await pressed('scenario')
      await pickScenario($, id)
    },
    showList: async () => {
      await pressed('list')
      await update($, view, () => screenOf('list', null))
    },
    openTask: async ref => {
      await pressed(`open-${ref}`)
      await update($, view, () => screenOf('detail', ref))
    },
    work: async ref => {
      await pressed(`work-${ref}`)
      await update($, launch, () => freshChoice())
      await update($, view, () => screenOf('launch', ref))
    },
    send: async command => {
      await pressed('send')
      await send(command)
    },
    setStop2: async value => {
      await pressed(`stop2-${value}`)
      if (isStop2(value)) {
        await update($, launch, choice => ({ ...choice, stop2: value }))
      }
    },
    toggleAuto: async () => {
      await pressed('auto')
      await update($, launch, choice => ({ ...choice, isAuto: !choice.isAuto }))
    },
    toggleBrake: async () => {
      await pressed('brake')
      await update($, launch, choice => ({ ...choice, isBrakeOn: !choice.isBrakeOn }))
    },
    run: async ref => {
      await pressed(`run-${ref}`)
      await send(taskWorkCommand(ref, await read($, launch)))
      await update($, view, () => screenOf('running', ref))
    },
    showRun: async ref => {
      await pressed(`show-run-${ref}`)
      await update($, view, () => screenOf('running', ref))
    },
    simulatePush: async ref => {
      await pressed('simulate-push')
      void askBeforePush($, ref)
    },
    retry: async () => {
      await pressed('retry')
      $.ui.toast('Prototype: would ask the Lorvel server again.')
    },
    openPanel: async () => {
      await pressed('open-panel')
      void openPane($, undefined)
    },
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Open the Lorvel task panel (prototype, fake data)',
      argumentHint: '[widget | full | scenario <id>]',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const [first, second] = e.args.trim().split(/\s+/)
    if (first === 'scenario' && second) {
      await pickScenario($, second)
    }
    const placement = PLACEMENTS.find(one => one === first)
    void openPane($, placement)

    return { text: `Lorvel task panel opened${placement ? ` (${placement})` : ''}.` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const placement = e.props.placement
    const now = await model($, e.props.bodyColumns, placement)
    await record($, `render-pane-${e.surface}-${placement}`, {
      columns: e.props.bodyColumns,
      rows: e.props.scroll.bodyRows,
      edges: e.props.anchoredEdges?.join(',') ?? '-',
      scenario: now.scenario.id,
      screen: now.view.screen,
    })

    return paneView($.ui.resolve(e), now, actionsFor($, `pane-${e.surface}-${placement}`))
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await model($, 0, 'inline')
    const run = currentRun(now)
    if (e.props.hasSurvey || run === null) {
      return next(e)
    }
    await record($, `render-band-${e.surface}`, { scenario: now.scenario.id })

    return bandView($.ui.resolve(e), now, actionsFor($, `band-${e.surface}`), run)
  })
}
