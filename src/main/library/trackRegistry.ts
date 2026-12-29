import { withAccountReads } from '../../services/integrations/accountReads'
import { needsContainerCheck, restoreContainer } from './audioRepair'
import fs from 'node:fs'
import { active } from '../../shared/model'
import type { Local } from '../../shared/model'
import { localHlsInfo } from '../../services/media/localHlsInfo'
import { audit } from '../audit'
import { trackChanged, publishTrack } from '../../core/queueTransfer'
import { type Library, publicInfo } from './library'
import { EntityArtwork } from './entityArtwork'
import { validAlbumId } from '../../shared/album'
import { scan } from '../playback/localConversion'
import { artwork } from '../../services/catalogue/discover'
import { entityKey, type Entity } from '../../shared/model'
import { sourceManifest } from '../../shared/sources'
import { validPlaylistId } from '../../shared/playlist'
import { validUserId } from '../../shared/user'
import { userInfo } from '../../services/catalogue/userInfo'
import { validRadioId } from '../../shared/radio'
import { radioInfo } from '../../services/catalogue/radioInfo'
import { artistInfo } from '../../services/catalogue/artistInfo'
import { validArtistId } from '../../shared/artist'
import { playlistInfo } from '../../services/catalogue/playlistInfo'
import type { createCatalogueQueries } from './catalogueQueries'
import { createCatalogueView } from './catalogueView'

export function createTrackRegistry({
  lib,
  refresh,
  isExiting,
  broadcast,
  cache,
  queries
}: {
  lib: Library
  refresh: () => void
  isExiting: () => boolean
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  cache: string
  queries: ReturnType<typeof createCatalogueQueries>
}) {
  const s = lib.s
  const { browse } = queries
  let coverUpdate: NodeJS.Timeout | undefined
  const directoryArt = new EntityArtwork(
    () => s.favorites,
    findFavoriteCover,
    () => {
      if (isExiting() || coverUpdate) return
      coverUpdate = setTimeout(() => {
        coverUpdate = undefined
        if (isExiting()) return
        lib.later()
        broadcast('state', s)
      }, 160)
    }
  )
  const catalogueView = createCatalogueView(directoryArt, queries.recentSummary)
  const { art, cover } = catalogueView
  async function findFavoriteCover(item: Entity, signal: AbortSignal) {
    const { source = 'NC', id, kind } = item
    if (isExiting() || !sourceManifest(source) || typeof id !== 'string') return
    switch (kind) {
      case 'playlist':
        if (validPlaylistId(source, id))
          return (await withAccountReads(source, () => playlistInfo(source, id, signal))).item
        break
      case 'artist':
        if (source !== 'DB' && validArtistId(source, id))
          return (await withAccountReads(source, () => artistInfo(source, id, signal))).item
        break
      case 'radio':
        if (source !== 'DB' && validRadioId(source, id))
          return (await withAccountReads(source, () => radioInfo(source, id, signal))).item
        break
      case 'user':
        if (validUserId(source, id))
          return (await withAccountReads(source, () => userInfo(source, id, signal, item))).item
        break
      case 'album':
        if (validAlbumId(source, id) && sourceManifest(source)?.browse.includes('albumId'))
          return (await browse('albumId', id, 1, signal, source)).album?.item
        break
      case 'rank':
        if (/^[\w-]{1,120}$/.test(id) && sourceManifest(source)?.browse.includes('rank')) {
          const data = await browse('rank', '', 1, signal, source)
          return data.items.find((row) => entityKey(row) === entityKey(item))
        }
    }
  }
  function registerCover(t: import('../../shared/model').Local) {
    const url = trackArtwork(t)
    if (!url) return
    art.set(t.id, url)
    t.cover = 'light://art/' + t.id
  }
  function registeredCover(id: string) {
    const found = directoryArt.registered(id)
    if (found) return found
    const track = Object.hasOwn(lib.data, id) && lib.data[id]
    if (!track || track.cover !== 'light://art/' + id) return
    registerCover(track)
    return art.get(id)
  }
  function trackArtwork(t: import('../../shared/model').Local) {
    return artwork(t.remote?.albumThumbUrl, t.video) || (t.video && artwork(t.remote?.coverImgUrl, true))
  }
  // 小批量升级已有曲库，保留用户编辑过的标签。
  async function restoreAudioMetadata(songs: Local[]) {
    const cached = new Set(await fs.promises.readdir(cache))
    const missingCover = (t: Local) =>
      !!t.path &&
      /\.m4a$/i.test(t.path) &&
      ((!t.coverChecked && !t.cover) ||
        (t.cover?.startsWith('light://cover/') && !cached.has(t.cover.slice('light://cover/'.length))))
    const pending = songs.filter(
      (t): t is Local & { path: string } =>
        !!t.path &&
        !t.remote &&
        !t.video &&
        !t.missing &&
        (needsContainerCheck(t) ||
          missingCover(t) ||
          (!t.qualityChecked && (!t.bitrate || (/\.m4a$/i.test(t.path) && t.lossless === undefined))))
    )
    const pathKey = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path)
    for (let start = 0; start < pending.length && !isExiting(); start += 64) {
      const batch = pending.slice(start, start + 64).filter((t) => lib.data[t.id] === t)
      if (!batch.length) continue
      // 以相同内容哈希恢复图片前，先让旧图片地址失效。
      const stale = batch.filter((t) => t.cover && missingCover(t))
      if (stale.length) {
        for (const t of stale) {
          delete t.cover
          delete t.coverChecked
          if (s.tracks[t.id]) delete s.tracks[t.id].cover
          trackChanged(s, t.id)
        }
        broadcast('state', s)
      }
      const tracks = await scan(
        batch.map((t) => t.path),
        { ...s.prefs, recursive: false, minimum: 0 },
        cache
      )
      const scanned = new Map(tracks.map((t) => [pathKey(t.path!), t]))
      if (isExiting()) return
      let changed = false
      for (const t of batch) {
        const found = scanned.get(pathKey(t.path))
        if (!found || lib.data[t.id] !== t) continue
        if (found.qualityChecked) {
          restoreContainer(t, found)
          t.qualityChecked = true
          t.bitrate = found.bitrate
          t.lossless = found.lossless
          t.bitDepth = found.bitDepth
          t.sampleRate = found.sampleRate
          t.channels = found.channels
          if (!t.duration) t.duration = found.duration
        }
        if (found.coverChecked) t.coverChecked = true
        if (!t.cover && found.cover) t.cover = found.cover
        if (s.tracks[t.id]) publishTrack(s, publicInfo(t))
        changed = true
      }
      if (isExiting()) return
      if (changed) refresh()
      else if (tracks.length) lib.later()
    }
  }
  function restoreCovers(songs = Object.values(lib.data)) {
    void restoreAudioMetadata(songs).catch((e) => console.warn('Audio metadata scan failed', e))
    for (const item of s.favorites) cover(item)
    for (const t of songs) {
      if (!t.remote) continue
      registerCover(t)
      if (s.tracks[t.id]) s.tracks[t.id].cover = t.cover
      trackChanged(s, t.id)
    }
  }
  function putSongs(tracks: import('../../shared/model').Local[]) {
    for (const t of tracks) {
      if (t.source === 'NC' && t.remote && !t.remote.albumThumbUrl) {
        t.remote.albumThumbUrl = lib.data[t.id]?.remote?.albumThumbUrl || ''
      }
      registerCover(t)
    }
    lib.add(tracks)
  }
  async function repairStartupTracks(startupSongs: Local[]) {
    // 旧曲库把所有本地清单都归为影片。
    const manifests = startupSongs.filter((t) => t.format === 'M3U8' && t.video && t.path && !t.missing)
    const inspect = async (t: Local) => {
      const info = await localHlsInfo(t.path!).catch(() => undefined)
      if (isExiting() || !info || info.video || lib.data[t.id] !== t) return
      Object.assign(t, info)
      publishTrack(s, publicInfo(t))
    }
    const initial = active(s)
    if (initial?.format === 'M3U8' && lib.data[initial.id]?.path) await inspect(lib.data[initial.id])
    void (async () => {
      for (const track of manifests) {
        if (isExiting()) return
        if (track.id !== initial?.id) await inspect(track)
      }
      if (manifests.length && !isExiting()) refresh()
    })()
    const legacyFiles = startupSongs.filter((t) => t.path && !t.filename)
    if (legacyFiles.length)
      void audit(legacyFiles).then(() => {
        if (isExiting()) return
        for (const t of legacyFiles) if (lib.data[t.id] === t) publishTrack(s, publicInfo(t))
        refresh()
      })
  }
  return {
    catalogueView,
    directoryArt,
    registeredCover,
    putSongs,
    restoreCovers,
    repairStartupTracks,
    close: () => clearTimeout(coverUpdate),
    trackArtwork
  }
}
