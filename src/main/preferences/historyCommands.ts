import { browsePaused } from '../../core/browseMemory'
import { ask } from '../decision'
import type { Command } from '../../shared/model'
import { sections } from '../../core/behavior'
import type { Library } from '../library/library'
import { sourceManifest } from '../../shared/sources'
import { isLookup } from '../../shared/lookup'

export async function historyCommand(
  c: Command,
  lib: Library,
  refresh: () => void,
  finishCommand: () => string
): Promise<string> {
  const s = lib.s
  async function confirmClear(label: string, count: number, listening = false, scoped = false) {
    if (!count && !listening) return false
    const en = s.prefs.language === 'en'
    return (
      (await ask({
        kind: 'remove',
        danger: true,
        title: en ? 'Clear ' + label + '?' : '清空' + label + '？',
        description: scoped
          ? en
            ? 'Clear visible history and its report contributions, including older device records. Other accounts and media files are kept.'
            : '清空当前可见的历史记录及对应的报告统计，包含本机旧记录。其他账号的记录和磁盘文件会保留。'
          : listening
            ? en
              ? 'All playback history and reports for every year will be deleted. Files, bookmarks and separate long media positions are kept.'
              : '将清空播放历史和所有年份的听歌报告，无法撤销。文件、书签及独立保存的长音频进度会保留。'
            : en
              ? 'This will permanently remove ' + count + ' history entries. Your files are kept.'
              : '将移除 ' + count + ' 条记录，无法撤销。磁盘上的文件会保留。',
        confirm: en ? 'Clear history' : '清空记录'
      })) === 'confirm'
    )
  }
  switch (c.type) {
    case 'clearHistory': {
      const old = new Set(s.history)
      const revision = s.historyAccountRevision
      if (
        !(await confirmClear(
          s.prefs.language === 'en' ? 'play history' : '播放历史',
          old.size,
          lib.listening.hasData || lib.historyBook.hasData,
          lib.historyBook.hasOtherAccounts
        ))
      )
        return ''
      if (revision !== s.historyAccountRevision)
        return s.prefs.language === 'en'
          ? 'Account changed. Review history again.'
          : '账号已切换，请重新核对播放历史。'
      lib.historyBook.clear()
      break
    }
    case 'forgetSearch':
      if (!isLookup(c.kind)) return ''
      if (c.kind === 'music') s.searches = s.searches.filter((x) => x !== c.term)
      else s.catalogSearches[c.kind] = (s.catalogSearches[c.kind] || []).filter((x) => x !== c.term)
      break
    case 'clearSection': {
      if (!sections.includes(c.id)) return ''
      const old = new Set(s.catalogSearches[c.id])
      const labels: Record<string, [string, string]> = {
        playlist: ['歌单', 'playlist'],
        artist: ['歌手', 'artist'],
        album: ['专辑', 'album'],
        radio: ['电台', 'radio'],
        user: ['用户', 'user'],
        mv: ['MV', 'MV'],
        lyricSearch: ['歌词', 'lyric'],
        programSearch: ['节目', 'show']
      }
      const name = labels[c.id]
      if (
        !name ||
        !(await confirmClear(
          s.prefs.language === 'en' ? name[1] + ' search history' : name[0] + '搜索历史',
          old.size
        ))
      )
        return ''
      s.catalogSearches[c.id] = (s.catalogSearches[c.id] || []).filter((q) => !old.has(q))
      break
    }
    case 'rememberSource':
      if (!s.prefs.rememberSources || browsePaused(s)) return ''
      if (
        ['music', 'discover', ...sections].includes(c.id) &&
        c.name &&
        (c.name === 'ALL' || sourceManifest(c.name))
      )
        s.sourceMemory[c.id] = c.name
      break
    case 'clearSearch': {
      const old = new Set(s.searches)
      if (
        !(await confirmClear(s.prefs.language === 'en' ? 'song search history' : '歌曲搜索历史', old.size))
      )
        return ''
      s.searches = s.searches.filter((q) => !old.has(q))
      break
    }
    case 'clearBrowsing':
      if (c.scope === 'all' || c.scope === 'navigation') delete s.navigation
      if (c.scope === 'all' || c.scope === 'sources') {
        s.sourceMemory = {}
        if (s.navigation) delete s.navigation.section
      }
      if (c.scope === 'favorites' && s.navigation) s.navigation.favorite = 'song'
      lib.later()
      refresh()
      return ''
    default:
      throw Error('不支持的命令')
  }
  return finishCommand()
}

// 普通设置同步生效。只有确实会收紧历史策略的改动才进入异步确认。
export function confirmHistoryPolicy(lib: Library, patch: Partial<Library['s']['prefs']>) {
  const s = lib.s
  const days = patch.historyDays
  const shorten = days && (!s.prefs.historyDays || days < s.prefs.historyDays) && lib.historyBook.hasData
  const pause = patch.historyLimit === 0 && s.prefs.historyLimit && lib.listening.hasData
  if (!shorten && !pause) return
  return confirm()
  async function confirm() {
    if (shorten) {
      const en = s.prefs.language === 'en'
      const answer = await ask({
        kind: 'remove',
        danger: true,
        title: en ? 'Shorten history retention?' : '缩短明细保留时间？',
        description: en
          ? 'Details older than ' +
            days +
            ' days will be permanently removed. Reports and undated records are kept.'
          : '将永久移除最近 ' + days + ' 天以前的播放明细，保留听歌报告与无日期的旧记录。',
        confirm: en ? 'Apply' : '确认调整'
      })
      if (answer !== 'confirm') return false
    }
    if (pause) {
      const en = s.prefs.language === 'en'
      const answer = await ask({
        kind: 'remove',
        title: en ? 'Pause listening history?' : '暂停记录播放历史？',
        description: en
          ? 'A limit of zero pauses recording. Existing history and reports are kept.'
          : '上限设为 0 将暂停记录。已有历史和听歌报告会保留。',
        confirm: en ? 'Pause recording' : '暂停记录'
      })
      if (answer !== 'confirm') return false
    }

    return true
  }
}
