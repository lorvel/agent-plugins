// The pane: which screen to draw.
import { isDetail } from '../data'
import { detailView } from './detail'
import { launchView } from './launch'
import { listView } from './list'
import type { El, PanelActions, PanelModel } from './model'
import { LIST_FETCH, isFetching } from './model'
import { runningView } from './running'
import { errorView, noServerView, pendingView } from './states'

/** A task's title from what the panel holds: its own answer, or its row in a parent's. */
function titleOf(model: PanelModel, ref: string): string | null {
  const known = model.tasks[ref]
  if (known !== undefined) {
    return known.title
  }
  const row = Object.values(model.tasks)
    .flatMap(task => (isDetail(task) ? task.subtasks : []))
    .find(one => one.ref === ref)

  return row?.title ?? null
}

export function paneView(el: El, model: PanelModel, actions: PanelActions) {
  const { server, view, fetch } = model
  if (server === null) {
    return noServerView(el)
  }
  if (view.screen === 'list' || view.ref === null) {
    return fetch.kind === 'error' && fetch.what === LIST_FETCH
      ? errorView(el, actions, server, fetch.message, false)
      : listView(el, model, actions)
  }

  const ref = view.ref
  if (view.screen === 'launch') {
    return launchView(el, model, actions, ref, titleOf(model, ref))
  }
  // A run another command has since replaced shows its task instead.
  if (view.screen === 'running' && model.run !== null && model.run.ref === ref) {
    return runningView(el, model, actions, model.run, titleOf(model, ref))
  }
  const task = model.tasks[ref]
  const problem = fetch.kind === 'error' && fetch.what === ref ? fetch.message : null
  if (task && isDetail(task)) {
    // A failed Refresh keeps what the panel already holds, and says it failed.
    return detailView(el, model, actions, task, problem)
  }

  return problem === null ? pendingView(el, actions, ref, isFetching(model, ref)) : errorView(el, actions, server, problem, true)
}
