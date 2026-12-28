import { type State, type Local, entityKey } from '../../shared/model'
import { basename, join } from 'node:path'
import fs from 'node:fs'
import { catalogs } from './catalogs'
import { decode } from '../../core/legacy'
import { dialog } from 'electron'
import { stat, readFile } from 'node:fs/promises'
import { audit } from '../audit'
import { ask } from '../decision'

export async function previewLegacyImport(directory: boolean, library: { s: State; data: Record<string, Local> }) {
  const en = library.s.prefs.language === 'en'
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
  const conflicts = value.lists.filter((x) => library.s.lists.some((y) => x.id === y.id)).length
  const listed = new Set(value.lists.flatMap((l) => l.ids))
  const added = tracks.filter((t) => listed.has(t.id) && !library.data[t.id]).length
  const favorites = new Map(library.s.favorites.map(item => [entityKey(item), item]))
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
          `完整导入替换队列（${library.s.queue.length} → ${value.queue.length}）和最近播放（${library.s.history.length} → ${value.history.length}），保留已有时间轴与报告，并应用设置。\n仅合并列表与收藏会保留当前播放和设置。`,
          `Full import replaces the current queue (${library.s.queue.length} → ${value.queue.length}) and recent tracks (${library.s.history.length} → ${value.history.length}). The timeline and reports are kept. Compatible settings are applied. Choose lists only to keep playback and settings.`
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
  return {
    packed, value, answer, incoming,
    message: tr('已导入 ' + incoming.length + ' 首曲目', 'Tracks imported · ' + incoming.length)
  }
}
