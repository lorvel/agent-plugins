import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// LO-694: every scenario of the prototype mounts on the terminal and on the
// Desktop app, and no button sends a lorvel command (the prototype only shows it).
const SURFACES = ['terminal', 'desktop'] as const

const PANE = {
  plugin: 'lorvel',
  component: 'Pane',
  requestId: 'lorvel-task-panel',
  props: {
    title: 'Lorvel',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

// What each scenario must draw: a line of its own, found by its words.
const MARKS: Record<string, RegExp> = {
  list: /Open tasks · 3/,
  'list-empty': /Nothing open in this project/,
  'no-server': /No Lorvel server in this session/,
  'mcp-error': /answered with an error/,
  'detail-leaf': /Plan: none yet/,
  'detail-plan': /Plan: written/,
  'detail-parent': /Work runs on each subtask below/,
  'detail-subtask': /cannot be split further/,
  'detail-closed': /Closed \(Completed\): nothing to run/,
  launch: /^\/lorvel:task-work DEMO-21$/,
  'stop1-waiting': /could not settle alone/,
  running: /3 Implement \(estimated\)/,
  'stop3-waiting': /diff is waiting for your approval/,
  'running-auto': /Brake · armed/,
  'brake-asking': /git push is waiting for your answer/,
}

/** Stands for the engine beneath the plugin; collects every lorvel command run and every toast. */
function engine(on: On) {
  const sentCommands: string[] = []
  const toasts: string[] = []
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'lorvel-panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('fs.write', () => ({ value: { isSet: true, version: 1 } }))
  on('command.run', (_, e) => {
    if (e.command.startsWith('lorvel:')) {
      sentCommands.push(`${e.command} ${e.args}`)
    }

    return { text: '' }
  })

  return { sentCommands, toasts, clock }
}

/** Picks a scenario with the prototype's own switcher, as a person would. */
async function pick($: Engine, scenario: string) {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.select({ key: 'scenario', value: scenario })
  await ui.unmount()
}

for (const scenario of Object.keys(MARKS)) {
  test(`scenario ${scenario} draws on every surface`, async ($, on) => {
    engine(on)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await pick($, scenario)

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect((await ui.find({ type: 'Text', text: /PROTOTYPE · fake data/ }))?.text).toBeTruthy()
      expect((await ui.find({ type: 'Text', text: MARKS[scenario]! }))?.text).toMatch(MARKS[scenario]!)
      await ui.unmount()
    }
  })
}

test('which buttons a task shows depends on its shape', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const cases: [string, string[], string[]][] = [
    ['detail-leaf', ['work-DEMO-21', 'plan-DEMO-21', 'split-DEMO-21'], []],
    [
      'detail-parent',
      ['plan-DEMO-12', 'work-DEMO-14', 'work-DEMO-15'],
      ['work-DEMO-12', 'split-DEMO-12', 'work-DEMO-13', 'plan-DEMO-14', 'plan-DEMO-15'],
    ],
    ['detail-subtask', ['work-DEMO-14', 'plan-DEMO-14'], ['split-DEMO-14']],
    ['detail-closed', [], ['work-DEMO-9', 'plan-DEMO-9', 'split-DEMO-9']],
  ]
  for (const [scenario, present, absent] of cases) {
    await pick($, scenario)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    for (const key of present) {
      expect(await ui.find({ key })).toBeTruthy()
    }
    for (const key of absent) {
      expect(await ui.find({ key })).toBeUndefined()
    }
    await ui.unmount()
  }
})

test('the launch sheet builds all six flag combinations, and --auto is never remembered', async ($, on) => {
  const { sentCommands } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await pick($, 'detail-leaf')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  const combos: [string, boolean, string][] = [
    ['repo', false, '/lorvel:task-work DEMO-21'],
    ['repo', true, '/lorvel:task-work DEMO-21 --auto'],
    ['plan', false, '/lorvel:task-work DEMO-21 --plan'],
    ['plan', true, '/lorvel:task-work DEMO-21 --plan --auto'],
    ['no-plan', false, '/lorvel:task-work DEMO-21 --no-plan'],
    ['no-plan', true, '/lorvel:task-work DEMO-21 --no-plan --auto'],
  ]
  for (const [stop2, isAuto, command] of combos) {
    await ui.press({ key: 'work-DEMO-21' })
    expect((await ui.find({ key: 'auto' }))?.props.label).toMatch(/^\[ \] --auto/)
    await ui.select({ key: 'stop2', value: stop2 })
    if (isAuto) {
      await ui.press({ key: 'auto' })
      expect((await ui.find({ type: 'Text', text: /skips only your diff approval/ }))?.text).toBeTruthy()
    }
    expect((await ui.find({ type: 'Text', text: /^\/lorvel:task-work / }))?.text).toBe(command)
    await ui.press({ key: 'cancel' })
  }

  // Run shows the command and moves to the run; nothing is sent.
  await ui.press({ key: 'work-DEMO-21' })
  await ui.select({ key: 'stop2', value: 'plan' })
  await ui.press({ key: 'run' })
  expect((await ui.find({ type: 'Text', text: /^Would send: / }))?.text).toBe(
    'Would send: /lorvel:task-work DEMO-21 --plan',
  )
  expect((await ui.find({ type: 'Text', text: /1 Read and analyse \(estimated\)/ }))?.text).toBeTruthy()
  expect(sentCommands).toEqual([])
  await ui.unmount()
})

test('Plan and Split only show the command they would send', async ($, on) => {
  const { sentCommands } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await pick($, 'detail-leaf')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'plan-DEMO-21' })
  expect((await ui.find({ type: 'Text', text: /^Would send: / }))?.text).toBe('Would send: /lorvel:task-plan DEMO-21')
  await ui.press({ key: 'split-DEMO-21' })
  expect((await ui.find({ type: 'Text', text: /^Would send: / }))?.text).toBe('Would send: /lorvel:task-split DEMO-21')
  expect(sentCommands).toEqual([])
  await ui.unmount()
})

test('the widget and the band follow the task being worked', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await pick($, 'stop3-waiting')

  const widget = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, placement: 'widget' } })
  expect((await widget.find({ type: 'Text', text: /^DEMO-14$/ }))?.text).toBe('DEMO-14')
  expect((await widget.find({ type: 'Text', text: /STOP-3 waiting for you/ }))?.text).toBeTruthy()
  expect(await widget.find({ type: 'Text', text: /PROTOTYPE/ })).toBeUndefined()
  await widget.unmount()

  for (const surface of SURFACES) {
    const band = await $.ui.mount({
      plugin: 'lorvel',
      component: 'AbovePrompt',
      surface,
      props: {
        hasSurvey: false,
        isCollapsed: false,
        isWorking: true,
        maxRows: 3,
        bodyColumns: 100,
        scroll: { offset: 0, bodyRows: 3 },
        view: {},
      },
    })
    expect((await band.find({ type: 'Text', text: /5 Hand over/ }))?.text).toBeTruthy()
    expect(await band.find({ key: 'band-open' })).toBeTruthy()
    await band.unmount()
  }
})

test('a narrow pane still draws every screen', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const scenario of ['list', 'detail-parent', 'launch', 'running']) {
    await pick($, scenario)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 40 } })
    expect((await ui.find({ type: 'Text', text: MARKS[scenario]! }))?.text).toBeTruthy()
    await ui.unmount()
  }
})

test('the push brake asks once the press has returned', { timeoutMs: 3000 }, async ($, on) => {
  const { toasts, clock } = engine(on)
  // Nobody answers until the test says so: a press that waits for the answer
  // never returns here, as on the Desktop app it ran past its 10 s budget.
  let answer = () => {}
  const answered = new Promise<void>(resolve => {
    answer = resolve
  })
  on('tool.call', { tool: 'AskUserQuestion' }, async () => {
    await answered
    throw new Error('dismissed')
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await pick($, 'running-auto')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'simulate-push' })
  await clock.settle()
  expect((await ui.find({ type: 'Text', text: /holding git push until you answer/ }))?.text).toBeTruthy()
  expect(await ui.find({ key: 'simulate-push' })).toBeUndefined()

  answer()
  await clock.settle()
  expect(await ui.find({ type: 'Text', text: /holding git push/ })).toBeUndefined()
  expect(await ui.find({ key: 'simulate-push' })).toBeTruthy()
  expect(toasts[toasts.length - 1]).toMatch(/^Prototype: you chose .+\. Nothing was pushed\.$/)
  await ui.unmount()
})
