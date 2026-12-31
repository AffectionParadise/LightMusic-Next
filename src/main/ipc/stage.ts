import { app, dialog, ipcMain } from 'electron'
import { active } from '../../shared/model'
import type { Library } from '../library/library'
import { MovieExport } from '../playback/movieExport'
import { PvFiles } from '../playback/pvFiles'
import { isPvRequest } from '../../shared/pvEditor'
import { movieTrack, movieAudioFormats } from '../playback/movieAudio'
import { StageProbe } from '../playback/stageProbe'
import { backgroundVideo, videoFormats } from '../playback/backgroundVideo'
import type { MainWindowFor } from './mainWindow'

export function connectStage(windowFor: MainWindowFor, lib: Pick<Library, 's' | 'data'>, paths: {
  profile: string
  root: string
  cache: string
  modelDir: () => string
}, refresh: () => void) {
  const { s } = lib
  const { profile, root, cache } = paths
  const movieExport = new MovieExport()
  const pv = new PvFiles()
  const stageProbe = new StageProbe(() => app.getAppMetrics())
  function stop() {
    stageProbe.stop()
    void movieExport.cancel()
    void pv.stop()
  }
  app.once('before-quit', stop)
  ipcMain.handle('pv-editor', (e, input: unknown) => {
    const main = windowFor(e)
    if (!main || !isPvRequest(input)) return { status: 'error' }
    const current = () => windowFor(e) === main && (input.type !== 'audio' ||
      (input.session === s.session && input.track === active(s)?.id && movieTrack(lib.data[input.track]) === source))
    const source = input.type === 'audio' ? movieTrack(lib.data[input.track]) : undefined
    return pv.handle(input, {
      current, root, cache, source,
      choose: async (name, format) => {
        if (!current()) return
        const result = await dialog.showSaveDialog(main, {
          defaultPath: name,
          filters: [{ name: 'JIZURA · ' + format.toUpperCase(), extensions: [format] }]
        })
        return result.canceled || !current() ? undefined : result.filePath
      }
    })
  })
  ipcMain.handle('lyric-movie', (e, request: unknown) => {
    const main = windowFor(e)
    if (!main) return 'error'
    const session = s.session
    const track = lib.data[active(s)?.id ?? '']
    return movieExport.handle(request, session, async (codec) => {
      if (windowFor(e) !== main || s.session !== session) return
      const extension = codec === 'vp9' ? 'webm' : 'mov'
      const name = codec === 'vp9' ? 'WebM · VP9 Alpha'
        : codec === 'prores' ? 'ProRes 4444 · RGBA' : 'QuickTime Animation · RGBA'
      const choice = await dialog.showSaveDialog(main, {
        defaultPath: ((track?.title || 'LightMusic').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100).trim() || 'LightMusic') + '-lyrics.' + extension,
        filters: [{ name, extensions: [extension] }]
      })
      return choice.canceled || windowFor(e) !== main ? undefined : choice.filePath
    }, {
      root, cache,
      track: movieTrack(track),
      current: () => s.session === session && windowFor(e) === main,
      choose: async () => {
        if (windowFor(e) !== main || s.session !== session) return
        const result = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [{name:s.prefs.language==='en'?'Local audio':'本地音频',extensions:movieAudioFormats}]
        })
        return result.canceled || windowFor(e) !== main ? undefined : result.filePaths[0]
      }
    })
  })
  let choosingBackdrop = false
  ipcMain.handle('video-backdrop', async (event, remove: unknown) => {
    const main = windowFor(event)
    if (typeof remove !== 'boolean' || !main || choosingBackdrop) return 'error'
    choosingBackdrop = true
    try {
      let path: string | undefined
      if (!remove) {
        const selected = await dialog.showOpenDialog(main, {
          properties: ['openFile'], filters: [{ name: s.prefs.language === 'en' ? 'Video' : '视频', extensions: videoFormats }]
        })
        if (windowFor(event) !== main || selected.canceled || !selected.filePaths[0]) return 'cancel'
        path = selected.filePaths[0]
      }
      s.videoBackdropFile = await backgroundVideo.choose(profile, path)
      s.prefs.videoBackdrop = !remove
      refresh()
      return 'ok'
    } catch {
      return 'error'
    } finally {
      choosingBackdrop = false
    }
  })
  ipcMain.handle('stage-probe', (event, token: unknown, start: unknown) => {
    if (!windowFor(event) || typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(token) || typeof start !== 'boolean') return
    return start ? stageProbe.begin(token, s, paths.modelDir()) : stageProbe.stop(token)
  })
  return stop
}
