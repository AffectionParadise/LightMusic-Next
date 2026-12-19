import type { State } from '../shared/model'
import type { Entry, QueueView } from './queue'

// Each renderer has its own cursor. A hidden window can miss any number of
// revisions, so deltas always refer to the last delivery to that window.
type Delta = Omit<State, 'queue' | 'queueView'> & {
  queueBase: number
  queueView?: QueueView
  indices?: Uint32Array
  inserted?: Entry[]
}
export type QueueUpdate = State | Delta
type Base = Pick<State, 'queue' | 'queueView'>
export class QueueSender {
  private previous?: Base
  send(s: State): QueueUpdate {
    const previous = this.previous
    const { queue, queueView, ...rest } = s
    this.previous = queue.length >= 512 && queueView ? { queue, queueView } : undefined
    if (!this.previous || !previous?.queueView) return s
    let indices: Uint32Array | undefined, inserted: Entry[] | undefined
    if (queue !== previous.queue) {
      const known = new Map(previous.queue.map((e, i) => [e, i]))
      inserted = []
      indices = new Uint32Array(queue.length)
      for (let i = 0; i < queue.length; i++) {
        const index = known.get(queue[i])
        indices[i] = index ?? previous.queue.length + inserted.push(queue[i]) - 1
        if (inserted.length > queue.length / 2) return s
      }
    }
    return {
      ...rest,
      queueBase: previous.queueView.version,
      indices,
      inserted,
      queueView: queueView === previous.queueView ? undefined : queueView
    }
  }
}
export class QueueReceiver {
  private previous?: Base
  receive(update: QueueUpdate): State | undefined {
    if ('queue' in update) {
      this.previous = { queue: update.queue, queueView: update.queueView }
      return update
    }
    const { queueBase, indices, inserted, queueView, ...rest } = update
    const p = this.previous
    if (!p || p.queueView?.version !== queueBase) return
    const queue = indices
      ? Array.from(indices, (i) => (i < p.queue.length ? p.queue[i] : inserted![i - p.queue.length]))
      : p.queue
    if (indices && queue.some((e) => !e)) return
    this.previous = { queue, queueView: queueView ?? p.queueView }
    return { ...rest, ...this.previous }
  }
}
