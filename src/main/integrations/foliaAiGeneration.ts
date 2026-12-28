import { active, type Command, type State } from '../../shared/model'
import { recoverSegmentRows } from '../../core/foliaProject'
import { songColors, songPair, readablePair, readableSongTheme } from '../../shared/foliaColors'
import { normalizeFoliaAiEndpoint, type FoliaAiReply } from '../../shared/foliaAi'
import { privateMode } from '../../shared/playHistory'
import { validLyricSegmentStore, type LyricSegmentRow } from '../../shared/lyricSegmentation'
import { displayLines } from '../../core/lyricDisplay'
import { autoSegmentable, instrumentalThemeTitle, segmentBatches, themeExcerpt } from '../../core/foliaAiInput'
import {
  lyricSegmentEntries,
  partsFromCuts,
  segmentationRows,
  segmentRowKey
} from '../../core/lyricSegmentation'
import { checkFoliaQuota, FoliaAiError, foliaAiStatus, requestFoliaAi } from './foliaAi'

export function foliaAiJson(raw: string): unknown {
  try {
    return JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
    )
  } catch {
    throw new FoliaAiError('invalidShape', '模型返回的 JSON 无效')
  }
}

export function entries(s: State) {
  return lyricSegmentEntries(displayLines(s.lines, s.prefs).lines)
}

export function requireSong(s: State, track: string, session: number) {
  const song = active(s)
  if (
    !song ||
    song.id !== track ||
    track === '__proto__' ||
    s.session !== session ||
    song.video ||
    privateMode(s) ||
    s.privateTrack
  )
    throw new FoliaAiError('unavailable', '请在非隐私模式下重新打开当前歌曲')
  return song
}

export function saveSegments(s: State, track: string, session: number, rows: LyricSegmentRow[]) {
  requireSong(s, track, session)
  const next = { ...s.prefs.lyricSegments }
  if (!rows.length) delete next[track]
  else {
    const current = entries(s)
    if (
      rows.length !== current.length ||
      rows.some(
        (row, i) => segmentRowKey(row) !== current[i].key || !partsFromCuts(current[i].line.text, row.cuts)
      )
    )
      throw new FoliaAiError('stale', '歌词已改变，请重新打开分词编辑器')
    next[track] = rows
  }
  if (!validLyricSegmentStore(next))
    throw new FoliaAiError('capacity', '分词记录超出容量，请先清理已有记录')
  s.prefs.lyricSegments = next
}

type Generate = Extract<Command, { type: 'foliaAiGenerate' }>
let lastSession = -1
const attempted = new Set<string>()

export async function generateFoliaDraft(s: State, c: Generate, request = requestFoliaAi) {
  const started = Date.now()
  const song = requireSong(s, c.track, c.session)
  const title = song.title
  const original = entries(s)
  const status = () =>
    foliaAiStatus({
      endpoint: s.prefs.foliaAiEndpoint,
      model: s.prefs.foliaAiModel,
      enabled: s.prefs.foliaAiEnabled
    })
  const current = status()
  if (!current.hasKey || !current.enabled || !s.prefs.foliaAiEndpoint)
    throw new FoliaAiError('notConfigured', '当前服务需要重新配置')
  const segment = c.task === 'segmentation'
  const titleOnly = c.auto && !segment && !original.length ? instrumentalThemeTitle(song, s) : ''
  const check = () => {
    const track = requireSong(s, c.track, c.session)
    const now = status()
    const lines = entries(s)
    if (
      track.title !== title ||
      current.revision !== now.revision ||
      !now.enabled ||
      !now.hasKey ||
      now.endpoint !== normalizeFoliaAiEndpoint(s.prefs.foliaAiEndpoint) ||
      now.model !== s.prefs.foliaAiModel ||
      lines.length !== original.length ||
      lines.some((row, i) => row.key !== original[i].key)
    )
      throw new FoliaAiError('stale', '歌曲、歌词或配置已改变，请重新发起请求')
    if (
      c.auto &&
      (!s.playing ||
        s.loadingLyrics ||
        !now.dailyLimit ||
        (!original.length && (!titleOnly || instrumentalThemeTitle(track, s) !== titleOnly ||
          !(s.prefs.foliaAiDailyLimit > 0) || now.provider !== s.prefs.foliaAiProvider)) ||
        (segment
          ? !now.autoSegmentation ||
            !s.prefs.foliaAiAutoSegmentation ||
            !!s.prefs.lyricSegments[c.track]?.length ||
            !autoSegmentable(
              s.prefs.style,
              original.map((row) => row.line.text)
            )
          : !now.autoTheme ||
            !s.prefs.foliaAiAutoTheme ||
            !!s.prefs.songThemes[c.track] ||
            (!titleOnly && !themeExcerpt(original))))
    )
      throw new FoliaAiError('unavailable', '当前歌曲不适合自动处理')
  }
  check()
  if (c.auto) {
    if (lastSession !== c.session) {
      attempted.clear()
      lastSession = c.session
    }
    const key = c.task + ':' + current.revision
    if (attempted.has(key)) throw new FoliaAiError('busy', '本次播放已尝试此任务')
    attempted.add(key)
  }
  if (segment) {
    const batches = segmentBatches(original)
    if (!batches.length)
      throw new FoliaAiError(original.length ? 'tooLarge' : 'emptyInput', '没有可处理的同步歌词或歌词过长')
    checkFoliaQuota(batches.length)
    const lines: string[][] = []
    for (const batch of batches) {
      const raw = await request(c.task, { lines: batch }, fetch, c.jobId)
      check()
      try {
        const recovered = recoverSegmentRows(JSON.stringify(foliaAiJson(raw)), batch)
        if (recovered.some(row => !row)) {
          if (c.auto || (!lines.length && !recovered.some(Boolean))) throw Error('Invalid output')
          const partial = [...lines, ...recovered.map(row => row ?? null)]
          while (partial.length < original.length) partial.push(null)
          return { ok: true, task: c.task, partial, elapsedMs: Date.now() - started } satisfies FoliaAiReply
        }
        lines.push(...recovered as string[][])
      } catch {
        throw new FoliaAiError('invalidShape', '分词结果的行数、文字或切点不匹配，未采用任何一批')
      }
    }
    const rows = segmentationRows(original, lines, 'accepted-ai')
    if (!rows || !validLyricSegmentStore({ [c.track]: rows }))
      throw new FoliaAiError('tooLarge', '分词超出记录上限')
    if (c.auto) saveSegments(s, c.track, c.session, rows)
    return { ok: true, task: c.task, lines, elapsedMs: Date.now() - started } satisfies FoliaAiReply
  }
  if (/^(?:[a-z]:[\\/]|[\\/]|[a-z]+:\/\/)/i.test(title.trim()))
    throw new FoliaAiError('unavailable', '曲名包含路径或地址')
  const result = foliaAiJson(
    await request('theme', titleOnly ? { title: titleOnly } :
      { title: title.slice(0, 256), lyric: themeExcerpt(original) }, fetch, c.jobId)
  )
  check()
  const lyrics = original.map(({ line }) => line.text)
  const pair = songPair(result, lyrics)
  const theme = pair ? (s.dark ? pair.dark : pair.light) : songColors(result, lyrics)
  if (!theme) throw new FoliaAiError('invalidShape', '主题结果缺少有效颜色')
  if (c.auto && !(pair ? readablePair(pair) : readableSongTheme(theme))) throw new FoliaAiError('contrast', '主题文字对比度不足')
  return { ok: true, task: c.task, theme, pair, elapsedMs: Date.now() - started } satisfies FoliaAiReply
}
