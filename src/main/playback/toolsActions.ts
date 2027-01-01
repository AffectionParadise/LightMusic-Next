import { ask } from '../decision'
import { reviewEpisodes } from '../../services/library/episodeRetention'
import { isFoliaAction } from '../commandGroups'
import type { PlaybackSession } from '../playback/session'
import { privateMode } from '../../shared/playHistory'
import { appendUnique } from '../../core/lists'
import { type BrowserWindow, dialog } from 'electron'
import { readableLyrics } from '../../shared/lyricFiles'
import { FoliaAiError } from '../integrations/foliaAi'
import { foliaCommand, foliaAiFailure } from '../integrations/foliaCommands'
import { editFoliaProject, transferFoliaProject, offlineLyrics } from '../integrations/foliaProject'
import type { PlaybackTools } from './playbackTools'
import { active, type Command } from '../../shared/model'
import type { FmRecorder } from './fmRecorder'
import type { Library } from '../library/library'
import { readLyrics, songFileExtensions } from '../../services/lyrics/localLyrics'
import { scan } from './localConversion'
import { listener } from '../../services/integrations/sourceAccount'
import type { HomeLibrary } from '../library/homeLibrary'
import { podcastFailure, type Podcasts } from '../../services/catalogue/podcast'
import type { StyleDirector } from './styleDirector'
import { estimateTempo } from '../../shared/foliaDirector'
import type { createCatalogueQueries } from '../library/catalogueQueries'

export function createPlaybackToolsHandler({
  lib,
  tools,
  refresh,
  styleDirector,
  applyTheme,
  playback,
  cache,
  queries,
  home,
  addHomeRecording,
  fmRecorder,
  podcasts
}: {
  lib: Library
  tools: PlaybackTools
  refresh: () => void
  styleDirector: StyleDirector
  applyTheme: (id: string) => void
  playback: PlaybackSession
  cache: string
  queries: ReturnType<typeof createCatalogueQueries>
  home: HomeLibrary
  addHomeRecording: (path: string, entry: { title: string; artist: string; album: string }) => Promise<void>
  fmRecorder: FmRecorder
  podcasts: Podcasts
}) {
  const s = lib.s
  const { memoryRecords } = queries
  const {
    toggle,
    seekInSession,
    songLyrics: { useTemporaryLyrics }
  } = playback
  return async function handle(c: Command, main: BrowserWindow): Promise<string> {
    if (isFoliaAction(c))
      return foliaCommand(s, c, { applyTheme, refresh, persist: () => lib.later() })
    switch (c.type) {
      case 'openLyrics': {
        const session = s.session
        if (!active(s)) return ''
        const pick = await dialog.showOpenDialog(main, {
          properties: ['openFile'],
          filters: [
            { name: 'Lyrics', extensions: [...new Set([...songFileExtensions, ...readableLyrics])] }
          ]
        })
        if (!pick.filePaths[0] || session !== s.session) return ''
        const data = await readLyrics(pick.filePaths[0], undefined, s.tools?.notes, active(s)?.title).catch(
          () => null
        )
        if (session !== s.session) return ''
        if (!data) return s.prefs.language === 'en' ? 'Cannot read this lyrics file' : '无法读取此歌词文件'
        useTemporaryLyrics(data)
        refresh()
        return ''
      }
      case 'home':
        if (c.action === 'pollSessions' && (!s.prefs.homeRefreshSeconds || !main.isVisible() || main.isMinimized())) return ''
        return home.run(
          c,
          main,
          lib.data,
          () => {
            s.home = home.view
            refresh()
          },
          addHomeRecording,
          s.prefs.language === 'en',
          (id, time) => {
            if (active(s)?.id === id) seekInSession(main, s.session, time)
          }
        )
      case 'fmRecord': {
        if (!c.id) {
          fmRecorder.stop()
          return ''
        }
        const track = Object.values(lib.data).find(
          (t) => t?.source === 'XM' && t.remote?.id === c.id && !t.path && !t.video
        )
        const en = s.prefs.language === 'en'
        if (!track) return en ? 'Open the station first' : '请先打开电台'
        try {
          await fmRecorder.start(main, c.id, track.title, en)
          return ''
        } catch {
          return en ? 'Choose a new AAC file' : '请选择新的 AAC 文件'
        }
      }
      case 'podcast': {
        let added = false
        const en = s.prefs.language === 'en'
        try {
          await podcasts.run(
            c.action,
            c.id,
            () => {
              s.podcasts = podcasts.view()
              refresh()
            },
            async (path, title, artist, signal, sha256) => {
              const [track] = await scan([path], { ...s.prefs, minimum: 0, recursive: false }, cache)
              signal.throwIfAborted()
              const list = s.lists.find((l) => l.id === 'local')
              if (!track || !list || !(track.duration > 0)) throw Error('Invalid episode')
              track.episodeReceipt = sha256 ? { sha256 } : lib.data[track.id]?.episodeReceipt
              track.title = title
              track.artist = artist
              track.album = artist
              lib.add([track])
              list.ids = appendUnique(list.ids, [track.id])
              added = true
            },
            async (root, days, signal) => {
              const count = await reviewEpisodes(root, s, lib.data, days, () => !signal.aborted)
              if (signal.aborted) return false
              const answer = await ask({
                kind: 'remove', danger: true,
                title: en ? `Keep finished downloads for ${days} days?` : `听完后保留 ${days} 天？`,
                description: en
                  ? `${count} downloads currently qualify. On startup eligible files will be checked again and moved to the Trash. No files move now.`
                  : `当前有 ${count} 个下载符合条件。每次启动时会重新检查，符合条件的文件将移入回收站。本次不会移动文件。`,
                confirm: en ? 'Save policy' : '确认保留期限'
              })
              return !signal.aborted && answer === 'confirm'
            }
          )
          return added ? (en ? 'Added to local music' : '已下载到本地音乐') : ''
        } catch (err) {
          return podcastFailure(c.action, err, en)
        }
      }
      case 'offlineLyrics':
        return offlineLyrics(main, s, c, lib.data, (track) =>
          s.prefs.lyricMemory &&
          !privateMode(s) &&
          !s.privateTrack &&
          track.source &&
          !listener(track.source)
            ? memoryRecords.cachedLyrics(track)
            : undefined
        )
      case 'foliaEdit':
        return editFoliaProject(main, s, c, useTemporaryLyrics)
      case 'foliaProject':
        try {
          return await transferFoliaProject(main, s, c)
        } catch {
          return foliaAiFailure(new FoliaAiError('invalidShape', '工程与当前歌词不匹配或文件不可用'))
        }
      case 'captionCorrection':
        return tools.correct(c)
      case 'albumMeasurement':
        return tools.albumMeasurement({ ...c, ids: c.members })
      case 'styleEstimate':
        if (
          c.session !== s.session ||
          s.privateTrack ||
          privateMode(s) ||
          !styleDirector.result(s.prefs, c)
        )
          return ''
        lib.later()
        refresh()
        return ''
      case 'styleDirector': {
        if (c.session !== s.session) return ''
        const track = lib.data[active(s)?.id ?? '']
        if (c.action === 'activate') {
          styleDirector.activate(s.prefs, track, s.session, privateMode(s) || !!s.privateTrack)
        } else if (c.action === 'draw') {
          styleDirector.cancel()
          styleDirector.draw(s.prefs)
        } else if (track && !track.video && !privateMode(s) && !s.privateTrack) {
          const beats = s.foliaScan?.session === s.session ? s.foliaScan.data?.beatTimes : undefined
          styleDirector.tempo(
            s.prefs,
            track,
            s.session,
            false,
            c.action === 'detect',
            s.tools?.notes.measurement?.bpm ?? (beats && estimateTempo(beats))
          )
        }
        lib.later()
        refresh()
        return ''
      }
      case 'measurement': {
        const result = tools.measurement(c)
        if (s.session === c.session && s.tools?.notes.measurement?.bpm === c.bpm)
          styleDirector.measured(s.prefs, c.session, c.bpm)
        return result
      }
      case 'playbackTools':
        if (c.action === 'beginPractice') {
          if (
            c.session === s.session &&
            !s.playing &&
            !s.error &&
            !s.deferred &&
            !s.stopping &&
            c.value != null &&
            Math.abs(c.value - s.time) < 0.2
          )
            toggle()
          return ''
        }
        return tools.command(c, main)
      case 'subtitle':
        return tools.load(main, c.id, c.name)
      default:
        return '操作不可用'
    }
  }
}
