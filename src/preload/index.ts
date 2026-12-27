import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import type { Bridge, State } from '../shared/model'
import { QueueReceiver, type QueueUpdate } from '../core/queueTransfer'
import { maxArt } from '../shared/tags'

// A WebView can lose focus independently of its BrowserWindow. Only
// retire real pointer feedback. Keep keyboard navigation and selection.
function exitHover(event: Event) {
  if (event.isTrusted && document.documentElement?.matches(':hover:not([data-list-keys])'))
    ipcRenderer.send('hover-exit')
}
window.addEventListener('blur', exitHover)
window.addEventListener('pointercancel', exitHover, true)
document.addEventListener('visibilitychange', (event) => {
  if (document.hidden) exitHover(event)
})

// Only the isolated preload reports focus, never a page-supplied selector.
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

ipcRenderer.on('hint-regions', (_, value: string) => {
  document.documentElement?.setAttribute('data-hint-regions', value)
})
for (const event of ['desktop-paused', 'desktop-changing', 'desktop-recovered']) {
  ipcRenderer.on(event, () => window.dispatchEvent(new Event(event)))
}

// This listener stays in the isolated preload. No codec or file capability
// is exposed to the page. Main checks the encoded header and the returned PNG.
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
    // Invalid artwork is optional. The text tags should still be written.
  } finally {
    bitmap?.close()
    // MessagePortMain only receives cloned bytes, not a transferred ArrayBuffer.
    port.postMessage(png)
    port.close()
  }
})

// One response per request from the main process, even when the monitor panel is closed.
ipcRenderer.on('diagnostic-heap', (_, id: number) => {
  const perf = performance as Performance & { memory?: { usedJSHeapSize: number } }
  ipcRenderer.send('diagnostic-heap', id, perf.memory?.usedJSHeapSize ?? null)
})

// Let Chromium paint the resized mini surface before the native clip opens.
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
// Legacy subscribers cross contextBridge, which requires plain objects.
const queueReceiver = new QueueReceiver(false)
const observers = new Set<(s:State)=>void>()
listen<QueueUpdate>('state',update=>{
  if (!observers.size) return
  const value=queueReceiver.receive(update)
  if(!value){ipcRenderer.send('queue-resync');return}
  for(const observer of observers)observer(value)
})
// Only a transparent main HWND needs a soft edge. Its native region
// supplies hit testing, while Chromium paints fractional pixel coverage.
listen<number>('main-corner-radius', (radius) => {
  document.documentElement.style.clipPath = radius > 0 ? `inset(0 round ${radius}px)` : ''
})
let mainVisible = true
let releaseImages: ReturnType<typeof setTimeout> | undefined
listen<boolean>('main-visible', (visible) => {
  if (visible === mainVisible) return
  mainVisible = visible
  clearTimeout(releaseImages)
  // Drop unused decoded images once after the main scene has been parked.
  // Leave the media pipeline, network cache and database untouched.
  if (!visible) releaseImages = setTimeout(() => {
    if (!mainVisible) webFrame.clearCache()
  }, 5000)
})
let lookupId = 0
let chartId = 0
let lookupKind: string | undefined
const bridge: Bridge = {
  cancelLookup: (kind) => {
    // The next category may have started a lookup before React disposes the previous view.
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
    // This subscription is mounted with the actual strip, after initial state.
    // A hidden Linux surface may get no animation frames before it is
    // mapped. Start the fallback only after the real strip has mounted.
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
