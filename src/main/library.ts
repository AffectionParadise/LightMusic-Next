import { catalogueQuality } from '../services/catalogueQuality'
import { canVerifyPlayback, playbackRestricted } from '../shared/access'
import { audit } from './audit'
import { entityKey } from '../shared/model'
import fs from 'node:fs'
import { join, basename, isAbsolute } from 'node:path'
import { stat, readFile, writeFile, copyFile } from 'node:fs/promises'
import { dialog } from 'electron'
import { type Local, type Track, empty } from '../shared/model'
import { backup, decode, resourceFavorites } from '../core/legacy'
import { update } from './preferences'
import { sections, styleIds } from '../core/behavior'
import { channels } from '../shared/sources'
function linkId(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return
  const id = String(value)
  if (/^[a-zA-Z0-9_][\w-]{0,119}$/.test(id) && id !== '0') return id
}
import { videoPart } from '../shared/related'
import { boundMv } from '../services/mvBinding'
export function publicInfo(t: Local): Track {
  const { id, title, artist, album, duration, format, cover, missing, video, source } = t
  const restricted = playbackRestricted(t)
  return {
    id,
    title,
    filename: t.filename,
    tagTitle: t.tagTitle,
    bytes: t.bytes,
    created: t.created,
    modified: t.modified,
    accessed: t.accessed,
    artist,
    album,
    duration,
    format: source === 'QI' && video && !t.path ? 'M3U8' : format,
    cover,
    missing,
    video,
    source,
    suggestion: !!t.remote?.suggestion,
    catalogueMatch: !!t.remote?.catalogueMatch,
    restricted: restricted && !canVerifyPlayback(t),
    noDownload:
      restricted ||
      t.source === 'LZ' ||
      ((t.source === 'NC' || t.source === 'XM') && Number(t.remote?.canDownload) === 0) ||
      (['QI', 'YY', 'MG'].includes(t.source || '') &&
        (Number(t.remote?.isVip) > 0 || Number(t.remote?.canDownload) === 0)) ||
      (t.source === 'BI' && !t.video) ||
      (t.source === 'QS' && (t.remote?.onlyVipDownload === true || t.remote?.onlyVipPlay === true))
        ? true
        : t.source === 'KW'
          ? !!Number(t.remote?.payDown) || Number(t.remote?.download) === 0
          : t.source === 'QQ'
            ? !!Number(t.remote?.payDown) || !!t.remote?.suggestion
            : t.source === 'ME'
              ? !!Number(t.remote?.needPay) ||
                !!Number(t.remote?.payType) ||
                Number(t.remote?.download) === 0
              : undefined,
    releaseId: t.album ? linkId(t.remote?.releaseId) : undefined,
    credits: Array.isArray(t.remote?.credits)
      ? t.remote.credits
          .slice(0, 30)
          .flatMap((c) =>
            typeof c?.name === 'string' && c.name ? [{ id: linkId(c.id), name: c.name.slice(0, 512) }] : []
          )
      : undefined,
    programId:
      source === 'NC' && /^\d+$/.test(String(t.remote?.programId))
        ? String(t.remote?.programId)
        : undefined,
    commentId:
      source === 'NC' && video && (t.remote?.mlogId || Number(t.remote?.videoType ?? t.remote?.type) === 2)
        ? 'mlog_' + (t.remote?.mlogId || t.remote?.id)
        : source === 'NC' && video && Number(t.remote?.videoType ?? t.remote?.type) === 1
          ? 'clip_' + t.remote?.id
          : source === 'BI' && video
            ? videoPart(String(t.remote?.id))?.bvid
            : source === 'KG' && /^[a-f0-9]{32}$/i.test(String(t.remote?.hash))
              ? String(t.remote?.id) + '~' + t.remote?.hash
              : source === 'QQ' && /^\d+$/.test(String(t.remote?.songId))
                ? String(t.remote?.songId)
                : undefined,
    mvId: boundMv(t),
    videoPublished:
      video && typeof t.remote?.pubTime === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.remote.pubTime)
        ? t.remote.pubTime
        : undefined,
    videoPlays:
      video &&
      typeof t.remote?.playCount === 'number' &&
      Number.isSafeInteger(t.remote.playCount) &&
      t.remote.playCount >= 0
        ? t.remote.playCount
        : undefined,
    resourceId: t.remote ? String(t.remote.id ?? '').slice(0, 120) : undefined,
    albumGain: t.albumGain,
    replayGain: t.replayGain,
    sampleRate: t.sampleRate,
    bitrate: t.bitrate,
    lossless: t.lossless,
    qualityType: t.source && t.remote && !video ? catalogueQuality(t.source, t.remote) : undefined,
    lastQuality: t.lastQuality,
    bitDepth: t.bitDepth,
    channels: t.channels
  }
}
export class Library {
  s = empty()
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
  bounds: Partial<Record<'main' | 'mini' | 'desktop', import('../core/layout').Rect>> = {}
  private timer?: NodeJS.Timeout
  private file: string
  constructor(dir: string) {
    this.file = join(dir, 'library.json')
    for (const file of [this.file, this.file + '.bak']) {
      if (!fs.existsSync(file)) continue
      try {
        const save = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (save.version !== 1 || !save.data || !Array.isArray(save.lists)) throw Error()
        this.data = save.data
        this.extra = save.extra || {}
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
        s.styleStars = styleIds(save.styleStars)
        s.styleRecent = styleIds(save.styleRecent).slice(0, 4)
        for (const key of ['music', 'discover', ...sections]) {
          const id = save.sourceMemory?.[key]
          if (typeof id === 'string' && (id === 'ALL' || Object.hasOwn(channels, id)))
            s.sourceMemory[key] = id
          const words = save.catalogSearches?.[key]
          if (sections.includes(key) && Array.isArray(words))
            s.catalogSearches[key] = words
              .filter((v) => typeof v === 'string' && !!v.trim() && v.length <= 200)
              .slice(0, 100)
        }
        if (!save.multiSourceFavorites || s.favorites.some((t) => !t.image)) {
          // Fill missing Java artwork without restoring favorites the user removed.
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
          if (['下载中', '等待中'].includes(j.state)) j.state = '中断'
        }
        s.desktop = save.desktop === true
        s.mini = save.mini === true
        update(s.prefs, save.prefs)
        if (this.bounds.mini && save.prefs?.miniWidth === undefined)
          update(s.prefs, { miniWidth: this.bounds.mini.width })
        for (const t of Object.values(this.data)) s.tracks[t.id] = publicInfo(t)
        if (file !== this.file) fs.copyFileSync(file, this.file)
        return
      } catch {
        this.s.error = '曲库文件损坏，正在尝试恢复备份'
      }
    }
  }
  add(tracks: Local[]) {
    for (const t of tracks) {
      const old = this.data[t.id]
      if (old && t.remote && t.source && !t.video) {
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
    }
  }
  save = () => {
    clearTimeout(this.timer)
    const { lists, history, current, queue, prefs, time, jobs, searches } = this.s
    const file = this.file
    const retained = new Set([
      ...lists.flatMap((l) => l.ids),
      ...history,
      ...queue.map((e) => e.id),
      ...jobs.map((j) => j.trackId || j.id)
    ])
    const data = Object.fromEntries(Object.entries(this.data).filter(([id]) => retained.has(id)))
    const raw = JSON.stringify({
      version: 1,
      bounds: this.bounds,
      published: Object.fromEntries(
        jobs.filter((j) => j.fileName).map((j) => [j.id, this.published[j.id]])
      ),
      favorites: this.s.favorites,
      multiSourceFavorites: true,
      desktop: this.s.desktop,
      mini: this.s.mini,
      scenes: this.s.scenes,
      designs: this.s.designs,
      wallpaper: this.s.wallpaper,
      presets: this.s.presets,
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
      current,
      queue,
      prefs,
      time: prefs.savePosition ? time : 0,
      jobs,
      searches,
      folder: this.folder,
      videoFolder: this.videoFolder,
      data,
      extra: this.extra
    })
    fs.writeFileSync(file + '.new', raw, { flush: true })
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak')
    fs.renameSync(file + '.new', file)
  }
  later() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      try {
        this.save()
      } catch {
        this.s.error = '无法写入曲库，请检查可用空间'
      }
    }, 400)
  }
  async export() {
    const save = await dialog.showSaveDialog({
      defaultPath: 'LightMusic.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (save.filePath)
      await writeFile(
        save.filePath,
        backup(this.s.lists, this.data, this.extra, this.s.favorites, this.s.prefs)
      )
  }
  async import(directory = false) {
    const { filePaths } = await dialog.showOpenDialog({
      properties: [directory ? 'openDirectory' : 'openFile'],
      filters: [{ name: 'LightMusic', extensions: ['json', 'lmd', 'bak'] }]
    })
    if (!filePaths[0]) return ''
    const file = directory ? join(filePaths[0], 'config.lmd') : filePaths[0]
    if (directory && !fs.existsSync(file))
      return fs.existsSync(file + '.bak')
        ? '缺少主文件，可使用“导入旧版”单独选择 config.lmd.bak'
        : '所选目录缺少 config.lmd，未导入任何数据'
    const packed = !file.toLowerCase().endsWith('.json')
    async function load(f: string) {
      if ((await stat(f)).size > 33554432) throw Error('文件过大')
      return decode(await readFile(f), packed)
    }
    let value
    try {
      value = await load(file)
    } catch (e) {
      if (!packed || !fs.existsSync(file) || !fs.existsSync(file + '.bak')) throw e
      value = await load(file + '.bak')
    }
    const tracks = Object.values(value.tracks)
    const missing = (await audit(tracks)).length
    const conflicts = value.lists.filter((x) => this.s.lists.some((y) => x.id === y.id)).length
    const r = await dialog.showMessageBox({
      type: 'question',
      message: '导入旧版曲库？',
      detail:
        tracks.length +
        ' 首曲目，' +
        value.lists.length +
        ' 个列表，' +
        conflicts +
        ' 个同 ID 列表将合并。缺失 ' +
        missing +
        '，跳过 ' +
        value.skipped +
        ' 项。' +
        (packed
          ? '将恢复队列、兼容偏好和 ' +
            value.jobs.length +
            ' 条下载记录，未完成任务将保持中断。旧下载路径只保留文件名，可在下载页重新关联。'
          : '') +
        '仅导入可信文件。原文件保持不变。',
      buttons: ['取消', '备份并导入'],
      cancelId: 0,
      defaultId: 0
    })
    if (r.response !== 1) return ''
    this.save()
    await copyFile(this.file, this.file + '.before-import')
    const old = structuredClone({ s: this.s, data: this.data, extra: this.extra, bounds: this.bounds })
    try {
      this.add(tracks.filter((t) => !this.data[t.id]))
      for (const list of value.lists) {
        const existing = this.s.lists.find((l) => l.id === list.id)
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
      for (const item of value.favorites)
        if (!this.s.favorites.some((f) => entityKey(f) === entityKey(item))) this.s.favorites.push(item)
      if (packed) {
        Object.assign(this.bounds, value.bounds)
        update(this.s.prefs, value.prefs)
        const merge = (a: string[], b: string[], n = this.s.prefs.searchLimit) =>
          [...new Set([...a, ...b])].slice(0, n)
        this.s.searches = merge(this.s.searches, value.searches)
        for (const [section, words] of Object.entries(value.catalogSearches))
          this.s.catalogSearches[section] = merge(this.s.catalogSearches[section] || [], words)
        Object.assign(this.s.sourceMemory, value.sourceMemory)
        this.s.styleStars = merge(this.s.styleStars, value.styleStars, 57)
        this.s.styleRecent = merge(this.s.styleRecent, value.styleRecent, 4)
        if (typeof value.desktop === 'boolean') this.s.desktop = value.desktop
        for (const j of value.jobs) if (!this.s.jobs.some((x) => x.id === j.id)) this.s.jobs.push(j)
        const { history, queue, current, time } = value
        Object.assign(this.s, { history, queue, current, time, playing: false, lines: [] })
      }
      this.save()
      return { packed, message: '已导入 ' + tracks.length + ' 首曲目' }
    } catch (e) {
      Object.assign(this.s, old.s)
      this.data = old.data
      this.extra = old.extra
      this.bounds = old.bounds
      throw e
    }
  }
  async restore() {
    if (!fs.existsSync(this.file + '.before-import')) return '尚无导入前备份'
    const r = await dialog.showMessageBox({
      message: '恢复导入前的曲库和设置并重启？',
      buttons: ['取消', '恢复'],
      cancelId: 0
    })
    if (!r.response) return ''
    clearTimeout(this.timer)
    await copyFile(this.file + '.before-import', this.file + '.rollback')
    fs.renameSync(this.file + '.rollback', this.file)
    return 'restart'
  }
}
