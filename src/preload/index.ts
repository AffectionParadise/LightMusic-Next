import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Bridge } from '../shared/model'
function listen<T>(name: string, fn: (v: T) => void) {
  const handler = (_: unknown, v: T) => fn(v)
  ipcRenderer.on(name, handler)
  return () => {
    ipcRenderer.removeListener(name, handler)
  }
}
let mainVisible = true
listen<boolean>('main-visible', (visible) => {
  mainVisible = visible
})
let lookupId = 0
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
    try {return await ipcRenderer.invoke('lookup',id,request)}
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
  tray: (action, value) => ipcRenderer.send('tray-action', action, value),
  onTray: (cb) => listen('tray-view', cb),
  desk: (event) => ipcRenderer.send('desk-action', event),
  onMiniLayout: (cb) => listen('mini-layout', cb),
  onDeskSide: (cb) => listen('desk-side', cb),
  onCloseRequest: (cb) => listen('close-request', cb),
  onTool: (cb) => listen('track-tool', cb),
  onPlayerOffset: (cb) => listen('player-offset', cb),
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
  outputEvent: (event, preference) => ipcRenderer.send('outputEvent', event, preference),
  endpoints: () => ipcRenderer.invoke('endpoints'),
  send: (cmd) => ipcRenderer.invoke('command', cmd),
  pcm: (token, rate, bytes) => ipcRenderer.send('pcm', token, rate, bytes),
  onState: (cb) => listen('state', cb),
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
  playlistInfo: (...args) => ipcRenderer.invoke('playlist-info', ...args),
  cancelPlaylistInfo: (source, id) => ipcRenderer.send('cancel-playlist-info', source, id),
  discover: (...args) => ipcRenderer.invoke('discover', ...args),
  search: (...args) => ipcRenderer.invoke('search', ...args),
  drop: (files, list) =>
    ipcRenderer.invoke(
      'drop',
      files.map((f) => webUtils.getPathForFile(f)),
      list
    )
}
contextBridge.exposeInMainWorld('light', bridge)
