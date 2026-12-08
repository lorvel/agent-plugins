// The pane: which screen to draw.
import { isDetail } from '../data'
import { detailView } from './detail'
import { listView } from './list'
import type { El, PanelActions, PanelModel } from './model'
import { LIST_FETCH, isFetching } from './model'
import { errorView, noServerView, pendingView } from './states'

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
  const task = model.tasks[ref]
  const problem = fetch.kind === 'error' && fetch.what === ref ? fetch.message : null
  if (task && isDetail(task)) {
    // A failed Refresh keeps what the panel already holds, and says it failed.
    return detailView(el, model, actions, task, problem)
  }

  return problem === null ? pendingView(el, actions, ref, isFetching(model, ref)) : errorView(el, actions, server, problem, true)
}
