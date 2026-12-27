import catalog from '../../../../shared/catalog.json'
import { themeCommand, visualizerCommand } from '../../../../shared/commandKeys'
import { active, timestamp } from '../../../../shared/model'
import { canAttemptPlayback } from '../../../../shared/sources'
import { englishCommand, parameterName, type Parameter, type parseQuery } from './commandQuery'
import type { Action, PaletteContext } from './playerCommands'

const playlistActions = [
  ['openPlaylist', 'playlistFolder', '打开歌单', 'Open playlist'],
  ['playPlaylist', 'playList', '播放歌单', 'Play playlist'],
  ['enqueuePlaylist', 'playlistEnd', '追加歌单到队尾', 'Enqueue playlist'],
  ['insertPlaylist', 'playlistNext', '下一首播放歌单', 'Play playlist next']
] as const

// Exact matches sort first, but the user can still choose between same-name playlists.
function matching(rows: Action[], text: string) {
  const query = text.normalize('NFKC').trim().toLowerCase()
  if (!query) return rows
  if (/^#\d+$/.test(query)) return rows.filter((_, i) => i + 1 === Number(query.slice(1)))
  const ranked = rows.map((row) => {
    const names = [row.zh, row.en, row.aliases || ''].map((x) => x.normalize('NFKC').toLowerCase())
    return {
      row,
      rank: Math.min(
        ...names.map((name) =>
          name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3
        )
      )
    }
  })
  return ranked
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.row)
}

export function scratchpadCommands(ctx: PaletteContext) {
  const { s, en, send, visit } = ctx
  const tr = (zh: string, english: string) => (en ? english : zh)
  const t = active(s)
  const first = !t ? tr('请先播放曲目', 'Play a track first') : undefined
  const later = s.lists.find((l) => l.id === 'scratchpad')
  const saved = later?.ids.includes(t?.id)
  const selected = ctx.selection?.()?.selected ?? 0
  const count = later?.ids.length ?? 0
  const playable = (ids: string[]) => ids.filter((id) => s.tracks[id] && canAttemptPlayback(s.tracks[id]))
  const empty = tr('没有可播放的曲目', 'No playable tracks')
  const jotFirst = tr('请先暂存一首曲目', 'Save a track first')
  const actions = {
    jot: {
      id: 'jot',
      icon: 'saveLater',
      zh: '加入稍后再听',
      en: 'Save for later',
      aliases: '速记簿 暂存',
      disabled: first || (saved ? tr('已添加', 'Already saved') : undefined),
      run: () => send({ type: 'jot', ids: [t.id], origin: tr('正在播放', 'Now playing') })
    },
    unjot: {
      id: 'unjot',
      icon: 'deleteLater',
      zh: '从稍后再听移除当前曲目',
      en: 'Remove from listen later',
      disabled: !saved ? tr('未添加', 'Not saved') : undefined,
      run: () => send({ type: 'remove', list: 'scratchpad', ids: [t.id] })
    },
    jotSelected: {
      id: 'jotSelected',
      icon: 'selectionLater',
      zh: '选中曲目加入稍后再听',
      en: 'Save selection for later',
      disabled: !selected ? tr('先选择曲目', 'Select tracks first') : undefined,
      run: () => ctx.selection?.()?.jot()
    },
    scratchpad: {
      id: 'scratchpad',
      icon: 'scratchpad',
      zh: '打开稍后再听',
      en: 'Open scratchpad',
      aliases: '速记簿 暂存',
      detail: String(count),
      disabled: !later ? jotFirst : undefined,
      run: () => visit('scratchpad')
    },
    playLater: {
      id: 'playLater',
      icon: 'playLater',
      zh: '播放稍后再听',
      en: 'Play listen later',
      disabled: !later?.ids.length
        ? jotFirst
        : !later.ids.some((id) => s.tracks[id] && canAttemptPlayback(s.tracks[id]))
          ? empty
          : undefined,
      run: () => send({ type: 'play', ids: playable(later?.ids ?? []) })
    }
  } satisfies Record<string, Action>
  return { actions, track: t, saved, count, selected }
}

export function collectionCommands(
  ctx: PaletteContext,
  parsed: ReturnType<typeof parseQuery>,
  edit: (q: string) => void
): Action[] {
  const { s, en, send, set, visit, total, time } = ctx
  const tr = (zh: string, english: string) => (en ? english : zh)
  const t = active(s)
  const first = !t ? tr('请先播放曲目', 'Play a track first') : undefined
  const noteUnavailable = first || (!s.tools || !total ? tr('时长未知', 'Duration unknown') : undefined)
  if (parsed.id === 'note') {
    const label = parsed.text
    return [
      {
        id: 'note',
        icon: 'songNote',
        zh: '记录笔记 · ' + label,
        en: 'Save note · ' + label,
        detail: timestamp(time),
        disabled:
          noteUnavailable ||
          (!label
            ? tr('请输入笔记', 'Enter a note')
            : label.length > 160
              ? tr('最多 160 字符', '160 characters maximum')
              : undefined),
        run: () =>
          send({
            type: 'playbackTools',
            action: 'note',
            session: s.session,
            value: ctx.position?.() ?? time,
            label
          })
      }
    ]
  }
  const playable = (ids: string[]) => ids.filter((id) => s.tracks[id] && canAttemptPlayback(s.tracks[id]))
  const empty = tr('没有可播放的曲目', 'No playable tracks')
  const playList = playlistActions.find(([id]) => id === parsed.id)
  if (playList) {
    const [id, icon] = playList
    const rows = s.lists.map((l, i): Action => {
      const ids = id === 'openPlaylist' ? [] : playable(l.ids)
      const type = id === 'playPlaylist' ? 'play' : id === 'enqueuePlaylist' ? 'append' : 'insert'
      return {
        id: 'list-' + i,
        icon,
        zh: l.title,
        en: l.title,
        detail: '#' + (i + 1) + ' · ' + l.ids.length + tr(' 首', ' tracks'),
        disabled: id !== 'openPlaylist' && !ids.length ? empty : undefined,
        run: () => (id === 'openPlaylist' ? visit(l.id) : send({ type, ids }))
      }
    })
    return matching(rows, parsed.text)
  }
  const themes = [...catalog.themes, ...s.themes].filter((x) => !s.themeArchive.includes(x.id))
  const variants = (style: boolean): Action[] => {
    const categories = style ? catalog.styles : parsed.id ? themes : catalog.themes
    return categories.map(({ id, zh, en }, i) => {
      const key = style ? visualizerCommand(id) : themeCommand(id)
      const current = (style ? s.prefs.style : s.prefs.theme) === id
      return {
        id: key,
        icon: style ? 'applyStyle' : 'applyTheme',
        zh: parsed.id ? zh : (style ? '歌词样式 · ' : '主题 · ') + zh,
        en: parsed.id ? en : (style ? 'Visualizer · ' : 'Theme · ') + en,
        aliases: englishCommand(id),
        detail: current ? tr('当前', 'Current') : parsed.id ? '#' + (i + 1) : undefined,
        disabled: !style && s.themeArchive.includes(id) ? tr('主题已归档', 'Archived theme') : undefined,
        run: () => set(style ? { style: id } : { theme: id })
      }
    })
  }
  if (parsed.id === 'visualizer' || parsed.id === 'colorTheme')
    return matching(variants(parsed.id === 'visualizer'), parsed.text)
  const list: Action[] = []
  const picker = (id: Parameter, icon: Action['icon'], zh: string, english: string, disabled?: string) => {
    const prefix = parameterName(id, en) + ' '
    list.push({
      id,
      icon,
      zh,
      en: english,
      disabled,
      editing: true,
      run: () => edit(prefix),
      detail: prefix + '…'
    })
  }
  for (const [id, icon, zh, english] of playlistActions) picker(id, icon, zh, english)
  picker('note', 'songNote', '添加歌曲笔记', 'Add song note', noteUnavailable)
  picker('visualizer', 'chooseStyle', '选择歌词可视化样式', 'Choose visualizer')
  picker('colorTheme', 'chooseTheme', '选择配色主题', 'Choose color theme')
  list.push(...Object.values(scratchpadCommands(ctx).actions))
  for (const style of [true, false]) {
    const rows = style ? catalog.styles : themes
    const at = rows.findIndex((x) => x.id === (style ? s.prefs.style : s.prefs.theme))
    for (const next of [false, true]) {
      const target =
        rows[(at < 0 ? (next ? 0 : rows.length - 1) : at + (next ? 1 : -1) + rows.length) % rows.length]
      list.push({
        id: (style ? 'visualizer' : 'theme') + (next ? 'Next' : 'Previous'),
        icon: style ? (next ? 'styleNext' : 'stylePrevious') : next ? 'themeNext' : 'themePrevious',
        zh: (next ? '下一个' : '上一个') + (style ? '歌词样式' : '主题'),
        en: (next ? 'Next ' : 'Previous ') + (style ? 'visualizer' : 'theme'),
        detail: target ? tr(target.zh, target.en) : undefined,
        disabled: !target ? tr('无可用选项', 'No options') : undefined,
        run: () => set(style ? { style: target.id } : { theme: target.id })
      })
    }
  }
  return [...list, ...variants(true), ...variants(false)]
}
