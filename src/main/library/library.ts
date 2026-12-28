import { ListeningLog } from '../../core/listening'
import { DeviceEffects } from '../preferences/deviceEffects'
import type { FolderOptions, ScanStats } from '../../shared/localLibrary'
import { empty, type Local, entityKey, type TagPatch } from '../../shared/model'
import { PlayHistory } from '../../core/playHistory'
import { type SongReadings, parseReadings } from '../../core/japanese'
import { basename, join, isAbsolute } from 'node:path'
import { SnapshotWriter, libraryChunks } from './snapshotWriter'
import fs from 'node:fs'
import { costs } from '../diagnostics/performance'
import { setCatalogs, catalogs } from './catalogs'
import { folderOptions } from '../../services/library/folderRules'
import { cleanSongSections, retainBiliMetadata } from './trackMetadata'
import { readDisplayFields } from '../../shared/tags'
import { repairTags } from '../../services/media/tagText'
import { playlistOrigin } from '../../shared/playlist'
import { styleIds, sections } from '../../core/behavior'
import { restorePreferences, update } from '../preferences/preferences'
import { libraryPage } from '../../core/libraryPage'
import { sourceManifest } from '../../shared/sources'
import { resourceFavorites, backup, decode } from '../../core/legacy'
import { readMeta, favoriteKeys, readViews } from '../../core/favorites'
import { publicInfo } from './publicTrack'
import { providerPlays } from '../../shared/playCount'
import { boundMv } from '../../services/media/mvBinding'
import { catalogueQuality } from '../../services/catalogue/catalogueQuality'
import { trackChanged } from '../../core/queueTransfer'
import { privateMode } from '../../shared/playHistory'
import { dialog } from 'electron'
import { writeFile, stat, readFile, copyFile } from 'node:fs/promises'
import { audit } from '../audit'
import { ask } from '../decision'
import { mergeJavaDesigns } from '../../core/javaDesigns'

export { publicInfo } from './publicTrack'

export class Library {
  readonly listening = new ListeningLog()
  readonly deviceEffects = new DeviceEffects()
  catalogs = new Map<string,string>()
  excludedMusic = new Map<string,string>()
  folderSettings: Record<string, FolderOptions> = {}
  scans: Record<string, ScanStats> = {}
  s = empty()
  readonly historyBook = new PlayHistory(this.s,this.listening)
  readings = new Map<string, SongReadings>()
  data: Record<string, Local> = {}
  extra: Record<string, unknown> = {}
  folder = ''
  videoFolder = ''
  setDownloadFolders(folder: string, videoFolder: string) {
    this.folder = folder
    this.videoFolder = videoFolder
    this.s.downloadDestination = basename(folder) || undefined
    this.s.videoDestination = videoFolder ? basename(videoFolder) || '…' : undefined
  }
  published: Record<string, string> = {}
  bounds: Partial<Record<'main' | 'mini' | 'desktop', import('../../core/layout').Rect>> &
    { island?: import('../../core/islandPlacement').IslandPlacementV1; pip?: import('../../core/videoPip').PipPlacement } = {}
  private timer?: NodeJS.Timeout
  private writer = new SnapshotWriter()
  readonly resumeDir:string
  queueSave?: import('../../core/queueEdits').QueueSave
  private file: string
  constructor(dir: string, loaded?: (songs: Local[]) => void) {
    this.resumeDir=join(dir,'transfer-resume')
    this.file = join(dir, 'library.json')
    for (const file of [this.file, this.file + '.bak']) {
      if (!fs.existsSync(file)) continue
      try {
        const read = costs?.start('library.read')
        const raw = fs.readFileSync(file, 'utf8')
        read?.()
        const parse = costs?.start('library.parse')
        const save = JSON.parse(raw)
        parse?.()
        if (save.version !== 1 || !save.data || !Array.isArray(save.lists)) throw Error()
        setCatalogs(this,save.catalogs)
        if (Array.isArray(save.excludedMusic)) for (const pair of save.excludedMusic) {
          if (Array.isArray(pair) && typeof pair[0]==='string' && pair[0].length<=512 && typeof pair[1]==='string')
            this.excludedMusic.set(pair[0],basename(pair[1]).slice(0,512))
        }
        this.folderSettings = Object.fromEntries(
          [...this.catalogs.keys()].map(id => [id, folderOptions(save.folderSettings?.[id])])
        )
        this.data = save.data
        // 旧喜马拉雅搜索结果保存了推导的目录限制，仅媒体接口可区分完整节目与预告。
        const songs = Object.values(this.data)
        costs?.gauge('library.loaded', songs.length)
        for (const song of songs) {
          if (song) {
            cleanSongSections(song)
            if (song.displayFields!==undefined) song.displayFields=song.path&&!song.source&&!song.video&&!song.remote
              ? readDisplayFields(song.displayFields):undefined
            if(song.displayRevision!==undefined && (typeof song.displayRevision!=='string'||
              !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(song.displayRevision)))delete song.displayRevision
            repairTags(song)
          }
          if (song?.source === 'XM' && !song.video && !song.path && song.restricted && song.remote)
            delete song.restricted
        }
        this.extra = save.extra || {}
        this.s.readingDictionary = parseReadings(save.readingDictionary) ? save.readingDictionary : ''
        this.readings.clear()
        for (const [id, rules] of Object.entries<SongReadings>(save.readings || {})) {
          if (
            id.length <= 512 &&
            rules &&
            ['auto', 'japanese', 'provided'].includes(rules.mode) &&
            parseReadings(rules.corrections)
          )
            this.readings.set(id, rules)
        }
        const path = (v: unknown) => (typeof v === 'string' && isAbsolute(v) && !v.includes('\0') ? v : '')
        this.setDownloadFolders(path(save.folder), path(save.videoFolder))
        if (save.published && typeof save.published === 'object') this.published = save.published
        if (save.bounds && typeof save.bounds === 'object' && !Array.isArray(save.bounds))
          this.bounds = save.bounds
        const s = this.s
        for (const k of [
          'lists',
          'current',
          'time',
          'history',
          'queue',
          'searches',
          'jobs',
          'scenes',
          'designs',
          'wallpaper',
          'presets',
          'themes',
          'themeStars',
          'themeRecent',
          'themeArchive',
          'favorites'
        ] as const)
          if (save[k] !== undefined) Object.assign(s, { [k]: save[k] })
        for (const list of s.lists) {
          if (!list?.origin) continue
          const origin = playlistOrigin(list.origin)
          if (origin && list.kind === 'local' && !['local','liked','scratchpad','later','history'].includes(list.id))
            list.origin = origin
          else delete list.origin
        }
        s.styleStars = styleIds(save.styleStars)
        s.styleRecent = styleIds(save.styleRecent).slice(0, 4)
        this.queueSave = save.queueSave
        // 引入页面记忆前的资料默认打开本地曲库。
        if (typeof save.prefs?.rememberSources !== 'boolean') s.prefs.rememberSources = false
        if (typeof save.prefs?.rememberLibraryPage !== 'boolean') s.prefs.rememberLibraryPage = false
        restorePreferences(s.prefs, save.prefs)
        this.deviceEffects.load(save.deviceEffects)
        s.deviceEffects = this.deviceEffects.view()
        if(s.prefs.rememberLibraryPage)s.navigation=libraryPage(save.navigation,s.lists)
        for (const key of ['music', 'discover', ...sections]) {
          const id = save.sourceMemory?.[key]
          if (typeof id === 'string' && (id === 'ALL' || sourceManifest(id)))
            s.sourceMemory[key] = id
          const words = save.catalogSearches?.[key]
          if (sections.includes(key) && Array.isArray(words))
            s.catalogSearches[key] = words
              .filter((v) => typeof v === 'string' && !!v.trim() && v.length <= 200)
              .slice(0, s.prefs.searchLimit)
        }
        if (!save.multiSourceFavorites || s.favorites.some((t) => !t.image)) {
          // 补全缺失的 Java 封面，不恢复用户已移除的收藏。
          const saved = new Map(s.favorites.map((t) => [entityKey(t), t]))
          for (const t of resourceFavorites(this.extra)) {
            const item = saved.get(entityKey(t))
            if (item) item.image ||= t.image
            else if (!save.multiSourceFavorites && t.source !== 'NC') {
              saved.set(entityKey(t), t)
              s.favorites.push(t)
            }
          }
        }
        for (const j of s.jobs) {
          delete j.speed
          delete j.busy
          delete j.phase
          if(j.state==='下载中' && j.fileName && this.published[j.id])j.state='已完成'
          if (j.state==='下载中'||(j.state==='等待中'&&!j.startAt)) j.state = '中断'
        }
        s.wallpaperEnabled = save.wallpaperEnabled === true
        s.desktop = save.desktop === true
        s.mini = save.mini === true
        const liked=s.lists.find(l=>l.id==='liked')
        if(liked)liked.ids=[...new Set(liked.ids.filter(id=>Object.hasOwn(this.data,id)))]
        const known=new Set<string>()
        s.favorites=s.favorites.filter(item=>{
          const key=entityKey(item)
          if(known.has(key))return false
          known.add(key)
          return true
        })
        s.favoriteMeta = readMeta(save.favoriteMeta, favoriteKeys(s))
        s.favoriteViews = readViews(save.favoriteViews)
        this.listening.load(save.listening)
        this.historyBook.load(save.historyLog,save.historyLegacy,Array.isArray(save.historyLog)
          ? save.historyProgress
          : songs.filter(t => t.playbackNotes?.position).map(t => t.id), save.historyRecent)
        this.limitHistory()
        if (this.bounds.mini && save.prefs?.miniWidth === undefined)
          update(s.prefs, { miniWidth: this.bounds.mini.width })
        const projected = costs?.start('library.public')
        for (const t of songs) s.tracks[t.id] = publicInfo(t)
        projected?.()
        if (file !== this.file) fs.copyFileSync(file, this.file)
        loaded?.(songs)
        return
      } catch {
        this.s.error = '曲库文件损坏，正在尝试恢复备份'
      }
    }
  }
  limitHistory() {
    const s = this.s
    if (s.prefs.historyLimit > 0) s.history = s.history.slice(0, s.prefs.historyLimit)
    s.searches = s.searches.slice(0, s.prefs.searchLimit)
    for (const key of sections)
      if (s.catalogSearches[key])
        s.catalogSearches[key] = s.catalogSearches[key].slice(0, s.prefs.searchLimit)
  }
  tracksRevision = 0
  add(tracks: Local[], edit?: { originals: ReadonlyMap<string, Local>; patch: TagPatch }) {
    this.tracksRevision++
    for (const t of tracks) {
      cleanSongSections(t)
      const old = this.data[t.id]
      // 核验后的标签编辑会替换文件，大小和采样指纹也会改变，仅沿用本条曲库记录的选择。
      const edited = edit && t.path && old?.path === t.path && edit.originals.get(t.id) === old &&
        !t.missing && !old.missing && !old.video && !t.video && t.format === old.format &&
        old.duration > 0 && Math.abs(old.duration - t.duration) < 0.1
      if (t.path) {
        if(old?.path===t.path){
          // 用户分组独立于文件元数据，同路径文件被无关录音替换后不可沿用。
          if (edited || (old.fingerprint?.sample && t.fingerprint?.sample
            ? old.fingerprint.sample === t.fingerprint.sample
            : old.bytes === t.bytes && old.modified === t.modified)) {
            if (old.libraryGroup) t.libraryGroup ??= old.libraryGroup
            if (old.displayFields) t.displayFields=old.displayFields
            if (old.displayRevision) t.displayRevision=old.displayRevision
            if (old.localLyricChoice && !t.localLyricChoice) {
              t.localLyricChoice = old.localLyricChoice
              if (old.localLyricChoice === 'online') t.localLyricMatchId = old.localLyricMatchId
            }
          }
          t.addedAt=old.addedAt
          if(old.folderId===t.folderId && old.folder && !t.folder?.includes('/')){
            t.folder=old.folder
            t.folderRoot=old.folderRoot
          }
        } else if (!('addedAt' in t)) t.addedAt=Date.now()
      }
      if (t.source === 'BI') retainBiliMetadata(t, old)
      t.playbackNotes ??= old?.playbackNotes
      if (edited && old.localMatch) {
        const retained = { ...old.localMatch }
        for (const key of ['title', 'artist', 'album', 'cover'] as const) {
          if (Object.hasOwn(edit.patch, key) || (key === 'title' ? t.tagTitle : t[key])) delete retained[key]
        }
        if (Object.keys(retained).length) t.localMatch = retained
      } else if (t.path && old?.localMatch && old.path === t.path && t.modified === old.modified &&
          t.bytes === old.bytes && t.title === old.title && t.artist === old.artist && t.album === old.album)
        t.localMatch ??= old.localMatch
      t.chapters ??= old?.chapters
      // 歌单曲目列表可能缺少搜索结果提供的计数。
      if (
        t.remote?.id != null &&
        t.source &&
        t.source === old?.source &&
        t.remote.id === old.remote?.id &&
        !!t.video === !!old.video &&
        providerPlays(t.remote, t.video) == null
      ) {
        const previous = providerPlays(old.remote, old.video)
        if (previous != null) t.remote.playCount = previous
      }
      if (old && t.remote && t.source && !t.video) {
        // 精简歌单响应不得清除同一录音、同一发行版已知的专辑信息。
        if (
          old.remote?.id != null &&
          old.source === t.source &&
          old.remote.id === t.remote.id &&
          !old.video &&
          (!t.remote.releaseId ||
            !old.remote.releaseId ||
            String(t.remote.releaseId) === String(old.remote.releaseId))
        ) {
          if (t.source === 'NC' && String(t.remote.programId || '') === String(old.remote.programId || '')) {
            t.artist ||= old.artist
            t.duration ||= old.duration
            t.remote.artist ||= t.artist
            t.remote.duration ||= t.duration
            if (!Array.isArray(t.remote.credits) || !t.remote.credits.length) t.remote.credits = old.remote.credits
            t.remote.listenerCount ??= old.remote.listenerCount
          }
          t.album ||= old.album
          t.remote.albumName ||= t.album
          t.remote.releaseId ||= old.remote.releaseId
          if (!t.remote.albumThumbUrl && old.remote.albumThumbUrl) {
            t.remote.albumThumbUrl = old.remote.albumThumbUrl
            t.cover ||= old.cover
          }
          if (
            old.remote.songSections &&
            t.remote.hash === old.remote.hash &&
            (!t.duration || !old.duration || Math.abs(t.duration - old.duration) <= 1)
          )
            t.remote.songSections ??= old.remote.songSections
        }
        t.lastQuality ??= old.lastQuality
        if (t.source === old.source && old.remote?.id === t.remote.id && !boundMv(t)) {
          const mvId = boundMv(old)
          if (mvId) t.remote.mvId = mvId
        }
        if (catalogueQuality(t.source, t.remote) === undefined && old.remote) {
          const known = catalogueQuality(t.source, old.remote)
          if (known !== undefined) t.remote.qualityType = known
        }
      }
      this.data[t.id] = t
      this.s.tracks[t.id] = publicInfo(t)
      trackChanged(this.s, t.id)
    }
  }
  private snapshot() {
    const { lists, history, current, queue, prefs, time, jobs, searches } = this.s
    const historyIds = this.historyBook.trackIds()
    const slots = Object.values(this.queueSave?.slots ?? {})
    function* retained() {
      yield* history
      yield* historyIds
      for (const job of jobs) yield job.trackId || job.id
      for (const list of lists) yield* list.ids
      for (const e of queue) yield e.id
      for (const slot of slots) for (const e of slot.queue) yield e.id
    }
    const fields = {
      version: 1,
      catalogs: [...this.catalogs.values()],
      folderSettings: this.folderSettings,
      excludedMusic: [...this.excludedMusic],
      navigation:this.s.prefs.rememberLibraryPage?this.s.navigation:undefined,
      readings: Object.fromEntries(this.readings),
      readingDictionary: this.s.readingDictionary,
      bounds: this.bounds,
      published: Object.fromEntries(
        jobs.filter((j) => j.fileName).map((j) => [j.id, this.published[j.id]])
      ),
      favorites: this.s.favorites,
      favoriteMeta: readMeta(this.s.favoriteMeta, favoriteKeys(this.s)),
      favoriteViews: this.s.favoriteViews,
      multiSourceFavorites: true,
      wallpaperEnabled: this.s.wallpaperEnabled,
      desktop: this.s.desktop,
      mini: this.s.mini,
      scenes: this.s.scenes,
      designs: this.s.designs,
      wallpaper: this.s.wallpaper,
      presets: this.s.presets,
      deviceEffects: this.deviceEffects.save(),
      themes: this.s.themes,
      themeStars: this.s.themeStars,
      catalogSearches: this.s.catalogSearches,
      sourceMemory: this.s.sourceMemory,
      styleStars: this.s.styleStars,
      styleRecent: this.s.styleRecent,
      themeRecent: this.s.themeRecent,
      themeArchive: this.s.themeArchive,
      lists,
      history,
      historyLog: this.historyBook.snapshot(),
      historyRecent: this.historyBook.recentSnapshot,
      historyLegacy: this.historyBook.legacy,
      historyProgress: this.historyBook.legacyPositions,
      listening: this.listening.snapshot(),
      current,
      queue,
      queueSave: this.queueSave && {
        plan:this.queueSave.plan,
        slots:Object.fromEntries(Object.entries(this.queueSave.slots).map(([name,v])=>[name,{...v,time:prefs.savePosition?v.time:0}]))
      },
      prefs,
      time: prefs.savePosition && !this.s.privateTrack && !privateMode(this.s) ? time : 0,
      jobs: jobs.map(job => job.state === '下载中' ? { ...job } : job),
      searches,
      folder: this.folder,
      videoFolder: this.videoFolder,
      extra: this.extra
    }
    return { fields, retained: retained() }
  }
  save = () => {
    this.invalidate()
    costs?.count('save.sync')
    const file = this.file
    const { fields, retained } = this.snapshot()
    const data = Object.create(null)
    for (const id of retained) if (Object.hasOwn(this.data, id)) data[id] = this.data[id]
    const raw = JSON.stringify({ ...fields, data })
    fs.writeFileSync(file + '.new', raw, { flush: true })
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak')
    fs.renameSync(file + '.new', file)
  }
  onSaveResult?: (ok: boolean) => void
  private dirtySince?: number
  private revision = 0
  private closing = false
  private invalidate() {
    clearTimeout(this.timer)
    this.dirtySince = undefined
    this.revision++
    this.writer.cancel()
  }
  private async commit() {
    const revision = this.revision
    costs?.count('save.start')
    const finish = costs?.start('save.total')
    try {
      const committed = await this.writer.save(this.file, () => {
        const end = costs?.start('save.snapshot')
        const { fields, retained } = this.snapshot()
        end?.()
        return libraryChunks(fields, this.data, retained)
      })
      costs?.count(committed ? 'save.commit' : 'save.cancel')
      if (committed && revision === this.revision) {
        this.dirtySince = undefined
        this.onSaveResult?.(true)
        return true
      }
    } catch {
      if (revision === this.revision) {
        costs?.count('save.error')
        this.s.error = '无法写入曲库，请检查可用空间'
        this.onSaveResult?.(false)
      }
    } finally {
      finish?.()
    }
    return false
  }
  later(reason: 'refresh' | 'bounds' | 'edit' = 'edit') {
    costs?.count('save.schedule')
    costs?.count('save.reason.' + reason)
    clearTimeout(this.timer)
    this.revision++
    costs?.gauge('save.revision', this.revision)
    this.writer.cancel()
    if (this.closing) return
    const now = performance.now()
    this.dirtySince ??= now
    const wait = Math.max(0, Math.min(400, this.dirtySince + 5000 - now))
    this.timer = setTimeout(() => void this.commit(), wait)
  }

  // 播放与下载生产端关闭后调用。迟到的变更使异步版本失效，强制最后同步保存一次。
  async finish(timeout = 3000) {
    this.closing = true
    this.invalidate()
    let timer: NodeJS.Timeout | undefined
    try {
      const done = await Promise.race([
        this.commit(),
        new Promise<false>(resolve => {
          timer = setTimeout(() => resolve(false), timeout)
        })
      ])
      if (!done) this.save()
    } finally {
      clearTimeout(timer)
    }
  }
  async export() {
    const save = await dialog.showSaveDialog({
      defaultPath: 'LightMusic.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (save.canceled || !save.filePath) return false
    await writeFile(
      save.filePath,
      backup(this.s.lists, this.data, this.extra, this.s.favorites, this.s.prefs,
        readMeta(this.s.favoriteMeta, favoriteKeys(this.s)))
    )
    return true
  }
  private migrating = false
  async import(directory = false) {
    if (this.migrating) return ''
    this.migrating = true
    try {
      return await this.readLegacy(directory)
    } finally {
      this.migrating = false
    }
  }
  private async readLegacy(directory: boolean) {
    const en = this.s.prefs.language === 'en'
    const tr = (zh: string, english: string) => (en ? english : zh)
    const { filePaths } = await dialog.showOpenDialog({
      title: directory
        ? tr('选择包含 config.lmd 的 Java 版目录', 'Choose a Java folder containing config.lmd')
        : tr('选择 LightMusic 曲库或列表备份', 'Choose a LightMusic library or playlist backup'),
      properties: [directory ? 'openDirectory' : 'openFile'],
      filters: [{ name: 'LightMusic', extensions: ['json', 'lmd', 'bak'] }]
    })
    if (!filePaths[0]) return ''
    const file = directory ? join(filePaths[0], 'config.lmd') : filePaths[0]
    if (directory && !fs.existsSync(file))
      return fs.existsSync(file + '.bak')
        ? tr(
            '未找到 config.lmd，请用「导入 LMD / JSON」选择 config.lmd.bak',
            'No config.lmd found. Choose config.lmd.bak via Import LMD / JSON.'
          )
        : tr(
            '所选目录缺少 config.lmd，未导入任何数据',
            'No config.lmd found in this folder. Nothing was imported.'
          )
    let packed = !file.toLowerCase().endsWith('.json')
    async function load(f: string) {
      if ((await stat(f)).size > 33554432) throw Error('文件过大')
      return decode(await readFile(f), packed)
    }
    let value
    let source = file
    try {
      value = await load(file)
    } catch (e) {
      if (!packed || !fs.existsSync(file) || !fs.existsSync(file + '.bak')) throw e
      source = file + '.bak'
      value = await load(source)
    }
    const tracks = Object.values(value.tracks)
    const missing = (await audit(tracks)).length
    const conflicts = value.lists.filter((x) => this.s.lists.some((y) => x.id === y.id)).length
    const listed = new Set(value.lists.flatMap((l) => l.ids))
    const added = tracks.filter((t) => listed.has(t.id) && !this.data[t.id]).length
    const favorites = new Map(this.s.favorites.map(item => [entityKey(item), item]))
    const newFavorites = new Set(value.favorites.map(entityKey).filter((key) => !favorites.has(key))).size
    const details = [
      source === file
        ? basename(source)
        : tr('主文件无法读取，改用 ', 'Could not read the main file. Using ') + basename(source),
      tr(
        `${tracks.length} 首曲目，${value.lists.length} 个列表 · 合并 ${conflicts} 个 · 缺失 ${missing} 个文件 · 跳过 ${value.skipped} 项`,
        `Tracks ${tracks.length} · Playlists ${value.lists.length} · To merge ${conflicts} · Missing files ${missing} · Skipped ${value.skipped}`
      ),
      tr(
        `列表新增曲目 ${added} 首、歌单 ${value.lists.length - conflicts} 个、实体收藏 ${newFavorites} 项。`,
        `New in lists · ${added} tracks, ${value.lists.length - conflicts} playlists, ${newFavorites} favorites.`
      ),
      packed
        ? tr(
            `完整导入替换队列（${this.s.queue.length} → ${value.queue.length}）和最近播放（${this.s.history.length} → ${value.history.length}），保留已有时间轴与报告，并应用设置。\n仅合并列表与收藏会保留当前播放和设置。`,
            `Full import replaces the current queue (${this.s.queue.length} → ${value.queue.length}) and recent tracks (${this.s.history.length} → ${value.history.length}). The timeline and reports are kept. Compatible settings are applied. Choose lists only to keep playback and settings.`
          )
        : tr(
            '将合并歌单和收藏，保留当前队列、历史和设置。',
            'Playlists and favorites will merge. Your queue, history and settings will stay the same.'
          )
    ]
    if (packed && value.navigation)
      details.push(
        tr(
          '将恢复旧页面并开启页面记忆。在线栏目打开时会联网。',
          'Restore and remember the previous page. Opening online sections will contact the provider.'
        )
      )
    if (packed && (value.designs.presets.length || value.designs.themes.length))
      details.push(
        tr('检测到均衡器预设 ', 'EQ presets ') +
          value.designs.presets.length +
          tr(' 个，自定义主题 ', ' · custom themes ') +
          value.designs.themes.length +
          tr(
            ' 个。同名项目保留本机版本，副本改名。图片需重新选择。',
            ' · Conflicting copies are renamed. Choose images again.'
          )
      )
    if (packed && value.catalogs.length) {
      const roots = catalogs(value.catalogs)
      details.push(
        tr('登记本机目录（仅在手动确认时扫描）', 'Folders (scan only after confirmation)') +
          ' · ' +
          roots.size +
          ' / ' +
          value.catalogs.length
      )
    }
    if (packed && value.queue.length && !value.current)
      details.push(
        tr(
          '无法定位旧版当前曲目，完整导入后将暂停并清零进度。',
          'Current track unavailable. Full import clears the position and pauses playback.'
        )
      )
    if (packed && value.jobs.length)
      details.push(
        tr(
          `将导入 ${value.jobs.length} 条下载记录。未完成任务保持中断，已下载文件可在下载管理中重新关联。`,
          `Download records to import · ${value.jobs.length}. Unfinished jobs remain interrupted. Relink existing files in Downloads.`
        )
      )
    if (packed && (Object.keys(value.backgrounds.scenes).length || value.backgrounds.designs.length))
      details.push(
        tr(
          '将迁移背景参数，保留本地同名预设。自选图片需重新选择。',
          'Backgrounds will transfer. Local presets with matching names are kept. Choose custom images again.'
        )
      )
    details.push(
      tr(
        '请仅导入可信文件。保留最近两次导入前快照，原文件保持不变。',
        'Only import trusted files. The last two pre-import snapshots are retained. The source file stays unchanged.'
      )
    )
    const answer = await ask({
      kind: 'backup',
      title: packed
        ? tr('导入旧版曲库？', 'Import a previous library?')
        : tr('合并列表备份？', 'Merge playlist backup?'),
      includeDesigns: packed && !!(value.designs.presets.length || value.designs.themes.length),
      description: details.join('\n'),
      alternate:
        packed && (value.lists.length || value.favorites.length)
          ? tr('仅合并列表与收藏', 'Lists and favorites only')
          : undefined,
      confirm: packed ? tr('完整导入', 'Full import') : tr('备份并导入', 'Back up and import')
    })
    if (answer === 'alternate') packed = false
    else if (answer !== 'confirm' && answer !== 'skipDesigns') return ''
    const incoming = packed ? tracks : tracks.filter((t) => listed.has(t.id))
    this.save()
    // 仅轮换完整快照，取快照至提交之间不得异步等待。
    const snapshot = this.file + '.before-import'
    if (fs.existsSync(snapshot)) {
      fs.copyFileSync(snapshot, snapshot + '.previous.new')
      fs.renameSync(snapshot + '.previous.new', snapshot + '.previous')
    }
    fs.copyFileSync(this.file, snapshot + '.new')
    fs.renameSync(snapshot + '.new', snapshot)
    const old = structuredClone({
      catalogs: this.catalogs,
      s: this.s,
      data: this.data,
      extra: this.extra,
      bounds: this.bounds
    })
    try {
      this.add(incoming.filter((t) => !this.data[t.id]))
      for (const list of value.lists) {
        const existing = this.s.lists.find((l) => l.id === list.id)
        if (list.id === 'liked') list.ids = [...new Set(list.ids)]
        if (!existing) this.s.lists.push(list)
        else {
          const counts = new Map<string, number>()
          for (const id of existing.ids) counts.set(id, (counts.get(id) || 0) + 1)
          for (const id of list.ids) {
            const n = counts.get(id) || 0
            if (n) counts.set(id, n - 1)
            else existing.ids.push(id)
          }
        }
      }
      for (const [k, rows] of Object.entries(value.other)) {
        const existing = Array.isArray(this.extra[k]) ? this.extra[k] : []
        if (Array.isArray(rows))
          this.extra[k] = Array.from(
            new Map([...existing, ...rows].map((v) => [JSON.stringify(v), v])).values()
          )
      }
      for (const item of value.favorites) {
        const key = entityKey(item)
        const existing = favorites.get(key)
        if (existing) {
          existing.image ||= item.image
        } else {
          this.s.favorites.push(item)
          favorites.set(key, item)
        }
      }
      const incomingKeys=favoriteKeys({lists:value.lists,tracks:this.s.tracks,favorites:value.favorites})
      const merged=readMeta(value.favoriteMeta, incomingKeys)
      for (const [key,local] of Object.entries(this.s.favoriteMeta??{})) {
        merged[key]={...merged[key],...local}
      }
      this.s.favoriteMeta = readMeta(merged, favoriteKeys(this.s))
      if (packed) {
        setCatalogs(this, [...this.catalogs.values(), ...value.catalogs])
        Object.assign(this.bounds, value.bounds)
        restorePreferences(this.s.prefs, value.prefs)
        if (answer !== 'skipDesigns') mergeJavaDesigns(this.s, value.designs)
        if (value.navigation) {
          this.s.prefs.rememberLibraryPage = true
          this.s.navigation = value.navigation
          this.s.libraryRevision = (this.s.libraryRevision || 0) + 1
        }
        Object.assign(this.s.scenes, value.backgrounds.scenes)
        for (const design of value.backgrounds.designs) {
          if (this.s.designs.length >= 48) break
          if (!this.s.designs.some((item) => item.name === design.name)) this.s.designs.push(design)
        }
        const merge = (a: string[], b: string[], n = this.s.prefs.searchLimit) =>
          [...new Set([...a, ...b])].slice(0, n)
        this.s.searches = merge(this.s.searches, value.searches)
        for (const [section, words] of Object.entries(value.catalogSearches))
          this.s.catalogSearches[section] = merge(this.s.catalogSearches[section] || [], words)
        Object.assign(this.s.sourceMemory, value.sourceMemory)
        this.s.styleStars = styleIds([...this.s.styleStars, ...value.styleStars])
        this.s.styleRecent = merge(this.s.styleRecent, value.styleRecent, 4)
        if (typeof value.desktop === 'boolean') this.s.desktop = value.desktop
        for (const j of value.jobs) if (!this.s.jobs.some((x) => x.id === j.id)) this.s.jobs.push(j)
        const { history, queue, current, time } = value
        Object.assign(this.s, { history, queue, current, time, playing: false, lines: [] })
        this.historyBook.importRecent(history)
        this.limitHistory()
      }
      this.save()
      return {
        packed,
        importedLists: value.lists,
        message: tr('已导入 ' + incoming.length + ' 首曲目', 'Tracks imported · ' + incoming.length)
      }
    } catch (e) {
      this.s.navigation=old.s.navigation
      this.s.libraryRevision=old.s.libraryRevision
      Object.assign(this.s, old.s)
      this.catalogs=old.catalogs
      this.data = old.data
      this.extra = old.extra
      this.bounds = old.bounds
      throw e
    }
  }
  async restore() {
    if (this.migrating) return ''
    this.migrating = true
    try {
      return await this.restoreSnapshot()
    } finally {
      this.migrating = false
    }
  }
  private async restoreSnapshot() {
    const en = this.s.prefs.language === 'en'
    if (!fs.existsSync(this.file + '.before-import'))
      return en ? 'No pre-import backup yet.' : '尚无导入前备份'
    const answer = await ask({
      kind: 'backup',
      danger: true,
      title: en ? 'Restore a pre-import snapshot and restart?' : '恢复导入前的曲库和设置并重启？',
      description: en
        ? 'This replaces the current library and settings. Changes made since the last import will be lost. Back up new playlists first. Music files on disk are kept.'
        : '回滚会替换当前曲库和设置，导入后所做的改动会丢失。请先备份需要保留的列表。磁盘上的音乐文件会保留。',
      alternate: fs.existsSync(this.file + '.before-import.previous')
        ? en
          ? 'Two imports back'
          : '恢复到上上次导入前'
        : undefined,
      confirm: en ? 'Restore most recent' : '恢复到上次导入前'
    })
    if (answer !== 'confirm' && answer !== 'alternate') return ''
    const snapshot = this.file + '.before-import' + (answer === 'alternate' ? '.previous' : '')
    const check = JSON.parse(await readFile(snapshot, 'utf8'))
    if (check.version !== 1 || !check.data || !Array.isArray(check.lists))
      throw Error(en ? 'Invalid snapshot' : '快照损坏')
    await copyFile(snapshot, this.file + '.rollback')
    this.invalidate()
    fs.renameSync(this.file + '.rollback', this.file)
    return 'restart'
  }
}
