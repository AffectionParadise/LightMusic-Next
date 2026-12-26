import { dialog, type BrowserWindow } from 'electron'
import { writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { active, type State, type Local, type Command } from '../../shared/model'
import catalog from '../../shared/catalog.json'
import { ask } from '../decision'
import { readPreferenceBytes } from '../preferences/displayTransfer'
import { update } from '../preferences/preferences'
import {
  exportFolia,
  foliaFingerprint,
  foliaRecord,
  foliaVisual,
  mappedThemes,
  paletteTheme,
  readFolia
} from './foliaArchive'
import type { Connections } from './connections'
import type { Theme } from '../../core/theme'

let pending = false
export async function syncThemeLibrary(
  main: BrowserWindow,
  s: State,
  data: Record<string, Local>,
  action: Extract<Command, { type: 'foliaSync' }>['action'],
  connections: Pick<Connections, 'themeSession'>,
  refresh: () => void
) {
  const tr = (zh: string, en: string) => (s.prefs.language === 'en' ? en : zh)
  if (pending) return tr('另一项传输正在进行。', 'Another transfer is in progress.')
  pending = true
  const filters = [{ name: 'Folia', extensions: ['zip', 'json'] }]
  try {
    const themes: Theme[] = [...catalog.themes, ...s.themes]
    const current = active(s)
    const currentTrack = current && data[current.id]
    const old = structuredClone(s.prefs.songThemes)
    const visual = () => [s.dark, s.prefs.style, s.prefs.translation, s.prefs.foliaProfiles]
    const previous = structuredClone(visual())
    const associated = (t: Local) => {
      const id = old[t.id]
      if (id === '-') return
      const base = themes.find((v) => v.id === s.prefs.theme) ?? themes[0]
      const theme = themes.find((v) => v.id === id)
      return (
        theme ??
        (/^#[0-9a-f]{6}$/i.test(id)
          ? { ...base, folia: undefined, colors: { ...base.colors, accent: id } }
          : t === currentTrack
            ? base
            : undefined)
      )
    }
    const record = (t: Local) => {
      const id = foliaFingerprint(t),
        theme = associated(t)
      if (!id || !theme || s.themeArchive.includes(theme.id)) return []
      return [foliaRecord(id, theme)]
    }
    if (action === 'write') {
      const tracks = Object.keys(old).flatMap((k) => (data[k] ? [data[k]] : []))
      if (currentTrack && !tracks.includes(currentTrack)) tracks.push(currentTrack)
      const records = tracks.flatMap(record)
      if (!records.length && s.prefs.style === 'normal')
        return tr('暂无兼容主题或 Folia 样式。', 'No supported themes or Folia style available.')
      if (
        (await ask({
          kind: 'settings',
          title: tr('导出 Folia 同步库？', 'Export Folia library?'),
          description: tr(
            '包含当前样式及 ' +
              records.length +
              ' 条配色记录，可能含歌名、歌手、时长和平台歌曲编号。无音频、图片、歌词和账号。',
            'Includes the current style and ' +
              records.length +
              ' color records, potentially with titles, artists, durations and track IDs. No audio, images, lyrics or accounts.'
          ),
          confirm: tr('选择位置', 'Choose location')
        })) !== 'confirm'
      )
        return ''
      const target = await dialog.showSaveDialog(main, {
        defaultPath: 'Folia-sync.zip',
        filters: [{ name: 'Folia', extensions: ['zip'] }]
      })
      if (target.canceled || !target.filePath) return ''
      await writeFile(target.filePath, exportFolia(s.prefs, records), { mode: 0o600 })
      return tr('已导出同步库。', 'Library exported.')
    }
    let items: unknown[] = []
    let patch: Partial<State['prefs']> = {}
    if (action === 'read') {
      const picked = await dialog.showOpenDialog(main, { filters, properties: ['openFile'] })
      if (picked.canceled || !picked.filePaths[0]) return ''
      const bundle = readFolia(await readPreferenceBytes(picked.filePaths[0]))
      items = bundle.themes
      patch = foliaVisual(s.prefs, bundle.settings)
    } else {
      const key = currentTrack && foliaFingerprint(currentTrack)
      if (!currentTrack || !key)
        return tr(
          '请先播放有完整信息的本地歌曲或网易云单曲。',
          'Play a local track with complete credits or a NetEase track first.'
        )
      const session = connections.themeSession()
      if (
        (await ask({
          kind: 'settings',
          title: tr('查询当前歌曲的主题？', 'Check the current song theme?'),
          description: tr('将下列歌曲标识发送到 ', 'Send this song identifier to ') + session.host,
          items: [{ title: currentTrack.title, detail: key }],
          confirm: tr('查询', 'Check')
        })) !== 'confirm'
      )
        return ''
      items = await session.post('themes/get', { fingerprints: [key] })
      if (action === 'upload') {
        const upload = record(currentTrack)
        if (!upload.length) return tr('当前主题不可用。', 'Theme unavailable.')
        if (
          (await ask({
            kind: 'settings',
            title: items.length
              ? tr('替换服务器上的配色？', 'Replace the server palette?')
              : tr('上传单曲配色？', 'Upload this song palette?'),
            description: tr(
              '仅上传歌曲标识、主题名称和明暗配色。不含歌词关键词、图标或音频。',
              'Only the song identifier, theme names and light/dark colors are sent. No lyric keywords, icons or audio.'
            ),
            items: [
              { title: currentTrack.title, detail: [session.host, upload[0].theme.light.name, upload[0].theme.dark.name].join(' · ') }
            ],
            confirm: tr('上传', 'Upload')
          })) !== 'confirm'
        )
          return ''
        if (active(s)?.id !== currentTrack.id || !isDeepStrictEqual(s.prefs.songThemes, old) ||
            !isDeepStrictEqual(record(currentTrack)[0]?.theme, upload[0].theme))
          return tr('歌曲或主题已变化，请重新预览。', 'Track or theme changed. Preview again.')
        await session.post('themes/put', { themes: upload })
        return tr('已上传单曲配色。', 'Song palette uploaded.')
      }
    }
    const tracks = action === 'read' ? Object.values(data) : currentTrack ? [currentTrack] : []
    const matched = mappedThemes(items, tracks)
    let capacity = 256 - Object.keys(old).length
    const accepted = matched.filter(({ track }) => {
      if (old[track.id]) return true
      if (capacity <= 0) return false
      capacity--
      return true
    })
    const overflow = matched.length - accepted.length
    const changes = accepted.map(({ track, record }) => ({
      track,
      fingerprint: record.fingerprint,
      theme: paletteTheme(record, s.dark)
    }))
    const conflicts = changes.filter(({ track }) => old[track.id]).length
    if (!changes.length && !patch.style)
      return overflow
        ? tr('已关联 256 首，请先解除部分绑定。', 'All 256 slots are in use. Remove a binding first.')
        : tr('未找到可匹配的曲目或兼容样式。', 'No matching tracks or supported style.')
    const answer = await ask({
      kind: 'settings',
      title: tr('导入 Folia 配色与样式？', 'Import Folia colors and style?'),
      description: [
        tr('匹配 ', 'Matched ') + changes.length,
        tr('已有绑定 ', 'Conflicts ') + conflicts,
        tr('未匹配、重复或不支持 ', 'Unmatched, duplicate or unsupported ') +
          (items.length - matched.length),
        overflow ? tr('超出上限，将跳过 ', 'Over capacity, skipping ') + overflow : '',
        patch.style || '',
        tr(
          '保留原主题，按当前明暗导入。最多绑定 256 首。',
          'Keep original themes. Import the current color scheme, up to 256 bindings.'
        )
      ]
        .filter(Boolean)
        .join(' · '),
      items: changes.slice(0, 40).map(({ track, theme }) => ({
        title: track.title,
        detail:
          (old[track.id] ? tr('替换绑定 · ', 'Replace · ') : '') + theme.zh + ' · ' + theme.colors.accent
      })),
      confirm: conflicts ? tr('包含冲突项', 'Include conflicts') : tr('导入', 'Import'),
      alternate: conflicts ? tr('跳过冲突', 'Skip conflicts') : undefined
    })
    if (answer !== 'confirm' && answer !== 'alternate') return ''
    if (
      !isDeepStrictEqual(s.prefs.songThemes, old) ||
      (patch.style && !isDeepStrictEqual(visual(), previous)) ||
      changes.some(
        ({ track, fingerprint }) => !data[track.id] || foliaFingerprint(data[track.id]) !== fingerprint
      )
    )
      return tr('歌曲或设置已变化，请重新预览。', 'Song or settings changed. Please preview again.')
    const added: Theme[] = []
    let bound = 0
    for (const { track, theme } of changes) {
      if (old[track.id] && answer === 'alternate') continue
      const same = [...s.themes, ...added].find(
        (v) =>
          !s.themeArchive.includes(v.id) &&
          v.zh === theme.zh &&
          v.mode === theme.mode &&
          v.background === theme.background &&
          isDeepStrictEqual(v.colors, theme.colors) && isDeepStrictEqual(v.folia, theme.folia)
      )
      if (!same) added.push(theme)
      old[track.id] = (same ?? theme).id
      bound++
    }
    if (bound) patch.songThemes = old
    const candidate = { ...s.prefs }
    update(candidate, patch)
    for (const [key, value] of Object.entries(patch))
      if (!isDeepStrictEqual(candidate[key as keyof typeof candidate], value)) throw Error('invalid')
    s.themes.push(...added)
    Object.assign(s.prefs, patch)
    refresh()
    return (
      tr('已绑定 ' + bound + ' 首。', 'Bound ' + bound + ' tracks.') +
      (patch.style ? ' · ' + patch.style : '') +
      (bound && s.prefs.songThemeMode === 'off'
        ? tr(' 启用「切歌自动配色」后生效。', ' Enable “Theme on track change” to use these colors.')
        : '')
    )
  } catch {
    return tr(
      '传输未完成，请检查同步库格式、连接和权限。',
      'Transfer failed. Check the archive, connection and permissions.'
    )
  } finally {
    pending = false
  }
}
