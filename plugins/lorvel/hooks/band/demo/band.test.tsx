import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { bandOf } from '../ui'
import { STATES } from './fixtures'

const BAND = {
  plugin: 'lorvel-band-demo',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 96,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const SURFACES = ['terminal', 'desktop'] as const

const MARK = /^[○◐●⊘]$/

/** What each state draws: the links in order, the count, the lines, and words that must show. */
const EXPECTED: Record<number, { links: string[]; count: string | null; lines: number; shows?: RegExp[] }> = {
  1: { links: ['LO-702'], count: null, lines: 1, shows: [/^In Progress$/] },
  2: { links: ['LO-704'], count: '0/4', lines: 1, shows: [/^To Do$/] },
  3: { links: ['LO-704', 'LO-707'], count: '2/4', lines: 2 },
  4: { links: ['LO-704', 'LO-707'], count: '2/4', lines: 2, shows: [/^Ready for Production$/] },
  5: { links: ['LO-704', 'LO-706'], count: '1/4', lines: 2, shows: [/^\+1 more$/] },
  6: { links: ['LO-704', 'LO-706', 'LO-707'], count: '1/4', lines: 3 },
  7: { links: ['LO-704'], count: '4/4', lines: 1, shows: [/^Ready for Production$/] },
  8: { links: ['LO-304', 'LO-317'], count: '6/11', lines: 2 },
  9: { links: ['LO-704'], count: '4/4', lines: 1, shows: [/^Completed$/] },
  10: { links: ['LO-693'], count: '4/4', lines: 1, shows: [/^Dropped$/] },
}

async function begin($: Engine, on: On) {
  on('command.register', () => ({ value: { command: 'lorvel-band-demo' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

/** `/lorvel-band-demo <args>` as the person types it at the prompt. */
function demo($: Engine, args = '') {
  return $.command.run({
    command: 'lorvel-band-demo',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })
}

test('every task state draws its lines, links and count', async ($, on) => {
  await begin($, on)

  for (const [n, want] of Object.entries(EXPECTED)) {
    const ran = await demo($, n)
    expect(ran.text).toMatch(new RegExp(`^${n}/${STATES.length}: `))

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })
      const links = await ui.findAll({ type: 'Link' })
      expect(links.map(one => one.children.join(''))).toEqual(want.links)
      for (const link of links) {
        expect(String(link.props.href)).toMatch(/^https:\/\/app\.lorvel\.ai\/p\/lorvel-ai\/tasks\/[0-9a-f-]{36}$/)
      }
      expect(await ui.findAll({ type: 'Text', text: MARK })).toHaveLength(want.lines)
      const count = await ui.find({ type: 'Text', text: /^\d+\/\d+$/ })
      expect(count?.text ?? null).toBe(want.count)
      for (const words of want.shows ?? []) {
        expect(await ui.find({ type: 'Text', text: words })).toBeDefined()
      }
      if (!(want.shows ?? []).some(words => words.test('+1 more'))) {
        expect(await ui.find({ type: 'Text', text: /more$/ })).toBeUndefined()
      }
      const indented = (await ui.findAll({ type: 'Box' })).filter(box => box.props.paddingLeft === 2)
      expect(indented).toHaveLength(want.lines - 1)
      await ui.unmount()
    }
  }
})

test('the states with no task read show the ref and why, with no link', async ($, on) => {
  await begin($, on)

  for (const [n, words] of [
    ['11', /^Waiting for Claude’s first Lorvel call$/],
    ['12', /^Couldn’t read the task · Lorvel server not connected$/],
  ] as const) {
    await demo($, n)
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })
      expect(await ui.find({ type: 'Link' })).toBeUndefined()
      expect((await ui.find({ type: 'Text', text: /^LO-704$/ }))?.text).toBe('LO-704')
      expect(await ui.find({ type: 'Text', text: words })).toBeDefined()
      await ui.unmount()
    }
  }
})

test('no band in the last state, and none while a survey holds the band', async ($, on) => {
  // Stands for the engine beneath: what draws when the mod passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await begin($, on)

  await demo($, '13')
  const none = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await none.find({ type: 'Text' }))?.text).toBe('engine')
  await none.unmount()

  await demo($, '3')
  const survey = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, hasSurvey: true } })
  expect((await survey.find({ type: 'Text' }))?.text).toBe('engine')
  await survey.unmount()
})

test('the command steps through the states and refuses one out of range', async ($, on) => {
  await begin($, on)

  const first = await demo($, '13')
  expect(first.text).toMatch(/^13\/13: /)
  const wrapped = await demo($)
  expect(wrapped.text).toMatch(/^1\/13: /)
  const next = await demo($)
  expect(next.text).toMatch(/^2\/13: /)
  const refused = await demo($, '14')
  expect(refused.text).toMatch(/^Give a state from 1 to 13/)
  const notDigits = await demo($, '1e1')
  expect(notDigits.text).toMatch(/^Give a state from 1 to 13/)
  const after = await demo($)
  expect(after.text).toMatch(/^3\/13: /)
})

test('a dropped subtask counts in neither side, and all dropped shows no count', async () => {
  const task = {
    ref: 'LO-1',
    url: 'https://app.lorvel.ai/p/x/tasks/1',
    title: 'One',
    status: 'in_progress',
    status_def: { slug: 'in_progress', label: 'In Progress' },
  } as const
  const sub = (status: 'completed' | 'dropped') => ({ ...task, status, status_def: { slug: status, label: status } })

  const some = bandOf({ ...task, subtasks: [sub('completed'), sub('dropped')] })
  expect(some.kind === 'task' && some.progress).toEqual({ done: 1, total: 1 })
  const none = bandOf({ ...task, subtasks: [sub('dropped'), sub('dropped')] })
  expect(none.kind === 'task' && none.progress).toBe(null)
})
