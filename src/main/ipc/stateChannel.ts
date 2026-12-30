import type { BrowserWindow } from 'electron'
import type { Clock, State } from '../../shared/model'
import { QueueSender } from '../../core/queueTransfer'
import { costs } from '../diagnostics/performance'
import { DownloadProgress } from '../downloads/progress'
import type { Role } from '../windows/playerWindows'
import type { AudioCache } from '../playback/mediaBuffer'
import type { createTrackRegistry } from '../library/trackRegistry'
import type { createCatalogueQueries } from '../library/catalogueQueries'

type Metrics = {
  queries: Pick<ReturnType<typeof createCatalogueQueries>, 'browseCache' | 'summaryCache'>
  audioCache: Pick<AudioCache, 'metrics'>
  catalogue: () => ReturnType<typeof createTrackRegistry>['catalogueView']
}

// 每个窗口持有独立的增量基线。渲染内容与原生窗口可能分两步销毁，发送前同时检查。
export function createStateChannel(
  windows: ReadonlyMap<Role, BrowserWindow>,
  state: () => State,
  exiting: () => boolean,
  metrics: Metrics
) {
  const ready = (w: BrowserWindow) => !w.isDestroyed() && !w.webContents.isDestroyed()
  const downloadProgress = new DownloadProgress((batch) => {
    const main = windows.get('main')
    if (main && !exiting() && ready(main)) main.webContents.send('download-progress', batch)
  })
  const queueSenders = new WeakMap<BrowserWindow, QueueSender>()
  let performanceSequence = 0
  function stateFor(w: BrowserWindow) {
    const s = state()
    let sender = queueSenders.get(w)
    if (!sender) {
      sender = new QueueSender()
      queueSenders.set(w, sender)
    }
    const end = costs?.start('state.encode')
    const packet = sender.send(s)
    end?.()
    if (costs) {
      const { browseCache, summaryCache } = metrics.queries
      const catalogueView = metrics.catalogue()
      costs.gauge('queue', s.queue.length)
      costs.gauge(
        'lists.ids',
        s.lists.reduce((n, l) => n + l.ids.length, 0)
      )
      costs.gauge('jobs.active', s.jobs.filter((job) => job.state === '下载中').length)
      costs.gauge('cache.pages', browseCache.size)
      costs.gauge('cache.details', summaryCache.size)
      costs.gauge('cache.estimated', browseCache.estimatedBytes + summaryCache.estimatedBytes)
      costs.gauge('cache.art', catalogueView.art.size)
      costs.gauge('cache.entities', catalogueView.entities.size)
      const audio = metrics.audioCache.metrics()
      costs.gauge('audio.reserved', audio.reservedBytes)
      costs.gauge('audio.replay', audio.replayBytes)
      const role = [...windows].find(([, window]) => w === window)?.[0]
      if (role) costs.count('state.' + role)
      costs.count('queueBase' in packet ? 'state.delta' : 'state.base')
      if ('catalogPages' in packet)
        for (const page of packet.catalogPages) costs.count('state.catalogBytes', page.byteLength)
      costs.gauge('state.sequence', ++performanceSequence)
      return { ...packet, performanceSequence }
    }
    return packet
  }

  function sendState(w: BrowserWindow) {
    if (!exiting() && ready(w) && queueSenders.has(w)) w.webContents.send('state', stateFor(w))
  }
  function resetSender(w: BrowserWindow) {
    queueSenders.delete(w)
  }
  function syncSender(w: BrowserWindow) {
    resetSender(w)
    if (!exiting() && ready(w)) w.webContents.send('state', stateFor(w))
  }
  function publish(channel: string, value: unknown, aux: boolean) {
    const s = state()
    // 初始状态由渲染端拉取。此前广播尚无人接收，队列重新同步时还会重复编码整个目录。
    // 一次发送可能触发退出，后续窗口即使仍保有队列基线也不能继续接收。
    for (const [role, w] of windows) {
      if (exiting()) return
      if (
        ready(w) &&
        (channel !== 'state' || value !== s || queueSenders.has(w)) &&
        (!aux || role !== 'main') &&
        (role === 'main' || w.isVisible())
      )
        w.webContents.send(
          channel,
          channel === 'state' && value === s
            ? stateFor(w)
            : role === 'mini' && channel === 'clock'
              ? { ...(value as Clock), bins: [], peak: 0 }
              : value
        )
    }
  }
  return { sendState, syncSender, resetSender, publish, downloadProgress }
}
