import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import type { Bridge } from '../shared/bridge'
import type { State } from '../shared/model'
import type { WindowCornerClip } from '../shared/windowOptions'
import { QueueReceiver, type QueueUpdate } from '../core/queueTransfer'
import { maxArt } from '../shared/tags'
import { installWindowHints } from './windowHints'

installWindowHints(ipcRenderer)

// 仅由隔离的预加载脚本上报焦点，拒绝页面提供的选择器。
if (process.platform === 'win32') {
  let recording = false
  const syncCapture = (event:Event) => {
    const on = event.type !== 'blur' && event.type !== 'focusout' && event.type !== 'pagehide' &&
      !!document.activeElement?.matches('.shortcut-editor input.hotkey:read-only')
    if (recording === on) return
    recording = on
    ipcRenderer.send('shortcut-capture',on)
  }
  document.addEventListener('focusin',syncCapture,true)
  document.addEventListener('focusout',syncCapture,true)
  window.addEventListener('blur',syncCapture)
  window.addEventListener('focus',syncCapture)
  window.addEventListener('pagehide',syncCapture)
}

for (const event of ['desktop-paused', 'desktop-changing', 'desktop-recovered']) {
  ipcRenderer.on(event, () => window.dispatchEvent(new Event(event)))
}

// 监听器留在隔离的预加载环境，页面无法接触编解码或文件能力。主进程校验编码头和返回的 PNG。
ipcRenderer.on('download-webp', async ({ ports }, data: unknown) => {
  const [port] = ports
  if (!port) return
  let bitmap: ImageBitmap | undefined
  let png: ArrayBuffer | undefined
  try {
    if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength > maxArt) return
    bitmap = await createImageBitmap(new Blob([data], { type: 'image/webp' }))
    const { width, height } = bitmap
    if (!width || !height || width > 4096 || height > 4096) return
    const scale = Math.min(1, 1200 / Math.max(width, height))
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale))
    )
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    if (blob.size <= maxArt) png = await blob.arrayBuffer()
  } catch {
    // 封面无效时仍应写入文本标签。
  } finally {
    bitmap?.close()
    // MessagePortMain 只接收复制的字节，不转移 ArrayBuffer 所有权。
    port.postMessage(png)
    port.close()
  }
})

// 即使监视面板已关闭，主进程的每条请求也须恰好回复一次。
ipcRenderer.on('diagnostic-heap', (_, id: number) => {
  const perf = performance as Performance & { memory?: { usedJSHeapSize: number } }
  ipcRenderer.send('diagnostic-heap', id, perf.memory?.usedJSHeapSize ?? null)
})

// 快照和热更新调试共用此回执。状态订阅早于 React 首次提交，不能把启动占位当作已就绪的主界面。
ipcRenderer.once('snapshot-frame', () => {
  const root = document.getElementById('root')
  if (!root) return
  const ready = () => {
    if (!root.querySelector('main')) return
    observer.disconnect()
    let frame = 0
    const reply = () => {
      document.removeEventListener('visibilitychange', reply)
      cancelAnimationFrame(frame)
      ipcRenderer.send('snapshot-frame')
    }
    // 从托盘启动或首帧前最小化时，隐藏文档可能一直没有动画帧。
    if (document.hidden) reply()
    else {
      document.addEventListener('visibilitychange', reply)
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(reply)
      })
    }
  }
  const observer = new MutationObserver(ready)
  observer.observe(root, { childList: true })
  ready()
})

// 先让 Chromium 绘制调整后的迷你窗口，再打开原生裁剪区域。
ipcRenderer.on('mini-frame', (_, id: number) => {
  requestAnimationFrame(() => requestAnimationFrame(() => ipcRenderer.send('mini-frame', id)))
})
ipcRenderer.on('mini-opacity', (_, alpha: number) => {
  document.documentElement.style.opacity = alpha === 1 ? '' : String(alpha)
})

function listen<T>(name: string, fn: (v: T) => void) {
  const handler = (_: unknown, v: T) => fn(v)
  ipcRenderer.on(name, handler)
  return () => {
    ipcRenderer.removeListener(name, handler)
  }
}
// 旧订阅者通过 contextBridge 通信，只能传普通对象。
const queueReceiver = new QueueReceiver(false)
const observers = new Set<(s:State)=>void>()
listen<QueueUpdate>('state',update=>{
  if (!observers.size) return
  const value=queueReceiver.receive(update)
  if(!value){ipcRenderer.send('queue-resync');return}
  for(const observer of observers)observer(value)
})
// 分数 DPI 下 Chromium 向右、向下取整。超出一个取整单位说明这是放大前的旧尺寸，
// 此时不应扣掉任何像素。按当前帧的视口逐轴判断，避免等下一次 IPC 才补齐直边。
function clientInset(size: number, limit: number, extent = '100%') {
  if (!size) return '0px'
  // 175% 下同一边界转换为视口单位和 CSS 像素时可能相差几个浮点尾数。
  // 给等值比较预留一个布局单位，避免把恰好达到上限的有效测量误判为旧帧。
  const stale = `max(0, sign(${extent} - ${size + limit + 1 / 64}px))`
  return `calc(max(0px, ${extent} - ${size}px) * (1 - ${stale}))`
}
listen<WindowCornerClip>('main-corner-clip', ({ radius, width, height, limit }) => {
  document.documentElement.style.clipPath = radius > 0
    ? `inset(0 ${clientInset(width, limit)} ${clientInset(height, limit)} 0 round ${radius + 0.5}px)` : ''
})
// 迷你窗已有 CSS 圆角，直接让外壳贴合物理客户区，避免重复裁剪同一抗锯齿边缘。
listen<WindowCornerClip>('mini-client-size', ({ width, height, limit }) => {
  const style = document.documentElement.style
  style.setProperty('--mini-inset-right', clientInset(width, limit, '100vw'))
  style.setProperty('--mini-inset-bottom', clientInset(height, limit, '100vh'))
})
let mainVisible = true
let releaseImages: ReturnType<typeof setTimeout> | undefined
listen<boolean>('main-visible', (visible) => {
  if (visible === mainVisible) return
  mainVisible = visible
  clearTimeout(releaseImages)
  // 主场景停用后一次性释放闲置解码图片，保留媒体管线、网络缓存和数据库。
  if (!visible) releaseImages = setTimeout(() => {
    if (!mainVisible) webFrame.clearCache()
  }, 5000)
})
let lookupId = 0
let chartId = 0
let lookupKind: string | undefined
const bridge: Bridge = {
  cancelLookup: (kind) => {
    // React 销毁上一视图前，下一个分类可能已开始查询。
    if (lookupKind !== undefined && (kind === undefined || kind === lookupKind))
      ipcRenderer.send('cancel-lookup', lookupId)
  },
  lookup: async(request,preview) => {
    const id=++lookupId
    lookupKind = request.kind
    const stop=listen<{id:number; page:import('../shared/lookup').SearchPage}>('lookup-ready',data=>{
      if(data.id===id && id===lookupId)preview?.(data.page)
    })
    try {return await ipcRenderer.invoke('lookup',id,request,!!preview)}
    finally {
      if (id === lookupId) lookupKind = undefined
      stop()
    }
  },
  onDecision: (cb) => {
    const stop = listen('decision', cb)
    ipcRenderer.send('decision-ready')
    return stop
  },
  answerDecision: (token, answer) => ipcRenderer.send('decision-answer', token, answer),
  tray: (action, value, session) => ipcRenderer.send('tray-action', action, value, session),
  onTray: (cb) => listen('tray-view', cb),
  desk: (event) => ipcRenderer.send('desk-action', event),
  onMiniLayout: (cb) => {
    const stop = listen('mini-layout', cb)
    // 初始状态就绪后随真实条带挂载订阅。Linux 隐藏窗口映射前可能没有动画帧，回退计时须等条带挂载。
    const ready = () => {
      cancelAnimationFrame(frame)
      clearTimeout(fallback)
      ipcRenderer.send('mini-ready')
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(ready)
    })
    const fallback = process.platform === 'linux' ? setTimeout(ready, 300) : undefined
    return () => {
      clearTimeout(fallback)
      cancelAnimationFrame(frame)
      stop()
    }
  },
  onMiniFailure: (cb) => listen('mini-failure', cb),
  onDeskSide: (cb) => listen('desk-side', cb),
  onCloseRequest: (cb) => listen('close-request', cb),
  onCommandShortcut: (cb) => listen('command-shortcut', cb),
  onTool: (cb) => listen('track-tool', cb),
  onCredit: (cb) => listen('track-credit', cb),
  onPlayerOffset: (cb) => listen('player-offset', cb),
  playerPage: (visible) => ipcRenderer.send('player-page', visible),
  sheets: (id, sheet) => ipcRenderer.invoke('sheets', id, sheet),
  readTags: (ids) => ipcRenderer.invoke('readTags', ids),
  findSources: (session, token, currentOnly) =>
    ipcRenderer.invoke('find-sources', session, token, currentOnly),
  inspectSource: (session, token, id) => ipcRenderer.invoke('inspect-source', session, token, id),
  onWarmAudio: (cb) => listen('warm-audio', cb),
  audioWarmed: (id, ok) => ipcRenderer.send('audio-warmed', id, ok),
  cancelSources: (token) => ipcRenderer.send('cancel-sources', token),
  captions: (revision) => ipcRenderer.invoke('captions',revision),
  initial: () => ipcRenderer.invoke('initial'),
  requestState: () => ipcRenderer.send('queue-resync'),
  onLxProgress: (cb) => listen('lx-progress', cb),
  onDownloadProgress: (cb) => listen('download-progress', cb),
  onQueueUpdate: (cb) => listen<QueueUpdate>('state', cb),
  exportV4a: (options) => ipcRenderer.invoke('export-v4a', options),
  deviceEffects: (request) => ipcRenderer.invoke('device-effects', request),
  ddcLibrary: (request) => ipcRenderer.invoke('ddc-library', request),
  sourceAccount: (request) => ipcRenderer.invoke('source-account', request),
  obsSample: (session,color)=>ipcRenderer.send('obs-sample',session,color),
  integration: (action) => ipcRenderer.invoke('integration', action),
  recording: (kind, action, after) => ipcRenderer.invoke('developer-recording', kind, action, after),
  developerInfo: () => ipcRenderer.invoke('developer-info'),
  openDeveloperTools: () => ipcRenderer.invoke('open-developer-tools'),
  openBiliDetails: (term, title) => ipcRenderer.invoke('bili-window', term, title),
  onBiliDetails: (cb) => listen('bili-details', cb),
  closeBiliDetails: () => ipcRenderer.invoke('bili-window-close'),
  historyPage: async (offset) => JSON.parse(await ipcRenderer.invoke('history-page', offset)),
  historyPageText: (offset) => ipcRenderer.invoke('history-page', offset),
  listeningReport: (query, scope, details, library) => ipcRenderer.invoke('listening-report', query, scope, details, library),
  saveListeningPoster: ({start, end}, data) => ipcRenderer.invoke('listening-poster', {kind:'custom', day:start,end}, data),
  outputEvent: (event, preference) => ipcRenderer.send('outputEvent', event, preference),
  strokeModels: () => ipcRenderer.invoke('stroke-models'),
  stemWindow: (session, index, native = false, shift = 0) => ipcRenderer.invoke('stem-window', session, index, native, shift),
  foliaWindow: (job, index, summary) => ipcRenderer.invoke('folia-window', job, index, summary),
  mixWindow: (session, key, stamp) => ipcRenderer.invoke('mix-window', session, key, stamp),
  stageProbe: (token, start) => ipcRenderer.invoke('stage-probe', token, start),
  chooseVideoBackdrop: (remove) => ipcRenderer.invoke('video-backdrop', remove),
  lyricMovie: (request) => ipcRenderer.invoke('lyric-movie', request),
  pvEditor: (request) => ipcRenderer.invoke('pv-editor', request),
  endpoints: () => ipcRenderer.invoke('endpoints'),
  send: (cmd) => ipcRenderer.invoke('command', cmd),
  pcm: (token, rate, bytes) => ipcRenderer.send('pcm', token, rate, bytes),
  onState: (cb) => {
    if (!observers.size) ipcRenderer.send('queue-resync')
    observers.add(cb)
    return ()=>{observers.delete(cb)}
  },
  onMainVisible: (cb) => {
    cb(mainVisible)
    return listen('main-visible', cb)
  },
  clock: (c) => ipcRenderer.send('clock', c),
  onClock: (cb) => listen('clock', cb),
  onProbe: (cb) => listen('probe', cb),
  probed: (id, ok) => ipcRenderer.send('probed', id, ok),
  onSeek: (cb) => listen('seek', cb),
  report: (...args) => ipcRenderer.send('report', ...args),
  recommendationTags: (...args) => ipcRenderer.invoke('recommendation-tags', ...args),
  userInfo: (...args) => ipcRenderer.invoke('user-info', ...args),
  cancelUserInfo: (source, id) => ipcRenderer.send('cancel-user-info', source, id),
  radioInfo: (...args) => ipcRenderer.invoke('radio-info', ...args),
  cancelRadioInfo: (source, id) => ipcRenderer.send('cancel-radio-info', source, id),
  artistInfo: (...args) => ipcRenderer.invoke('artist-info', ...args),
  cancelArtistInfo: (source, id) => ipcRenderer.send('cancel-artist-info', source, id),
  rankInfo: (...args) => ipcRenderer.invoke('rank-info', ...args),
  cancelRankInfo: (source, id) => ipcRenderer.send('cancel-rank-info', source, id),
  chartLeaders: (key, retry) => ipcRenderer.invoke('chart-leaders', key, retry),
  cancelChartLeaders: (key) => ipcRenderer.send('cancel-chart-leaders', key),
  playlistInfo: (...args) => ipcRenderer.invoke('playlist-info', ...args),
  cancelPlaylistInfo: (source, id) => ipcRenderer.send('cancel-playlist-info', source, id),
  neteaseInfo: id => ipcRenderer.invoke('netease-info', id),
  neteaseMatch: (id, choices) => ipcRenderer.invoke('netease-match', id, choices),
  cancelNetEase: id => ipcRenderer.send('cancel-netease', id),
  discover: async (kind, term, page, source, retry, options, preview) => {
    if (!preview || source !== 'KW' || page !== 1 || !['rankId', 'hotSongs', 'new', 'rising'].includes(kind))
      return ipcRenderer.invoke('discover', kind, term, page, source, retry, options)
    const previewId = ++chartId
    const stop = listen<{ id: number; songs: import('../shared/model').CatalogueTrack[] }>('chart-ready', data => {
      if (data.id === previewId && chartId === previewId) preview(data.songs)
    })
    try {
      return await ipcRenderer.invoke('discover', kind, term, page, source, retry, { ...options, previewId })
    } finally {
      stop()
    }
  },
  search: (...args) => ipcRenderer.invoke('search', ...args),
  guideImport: (source) => ipcRenderer.invoke(
    'guide-import',
    Array.isArray(source) ? source.map((file) => webUtils.getPathForFile(file)) : source
  ),
  drop: (files, list) =>
    ipcRenderer.invoke(
      'drop',
      files.map((f) => webUtils.getPathForFile(f)),
      list
    )
}
contextBridge.exposeInMainWorld('light', bridge)
