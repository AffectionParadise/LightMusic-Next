import { companionRoles as keys, roleTag, languageTag, type CompanionRole as Role } from './vocalTrack'
import { sidecarExtensions } from '../../shared/lyricFiles'
import { parseLyric } from '../../core/lyrics'
import type { LyricsData } from './lyricFormats'

const formats = new Set([...sidecarExtensions, 'lrc2', 'lrcn', 'elyr', 'lrcwy', 'sxf', 'jams', 'svl'])
const compound = ['amll.ttml', 'amll.json', 'lyricsfile.yaml', 'lyricsfile.yml']
function classify(tag: string): [Role, number] | undefined {
  const named = roleTag(tag)
  if (named) return named
  if (languageTag.test(tag)) {
    const index = ['zh-hans', 'zh-cn', 'zh-hant', 'zh-tw', 'zh', 'en'].indexOf(tag)
    return ['translation', index < 0 ? 30 : 20 + index]
  }
}

// 目录只枚举一次。角色与扩展名必须同时命中，避免把同目录脚本、配置或主文件本身当成副轨。
export function companionFiles(names: Iterable<string>, qq: boolean) {
  const groups: Record<Role, { name: string; rank: number }[]> = { translation: [], roman: [], kana: [] }
  for (const name of names) {
    if (qq && (name === '_qmts.qrc' || name === '_qmroma.qrc')) {
      groups[name === '_qmts.qrc' ? 'translation' : 'roman'].push({ name, rank: -1 })
      continue
    }
    if (name.startsWith('_')) continue
    const suffix = compound.find((ext) => name.endsWith('.' + ext))
    const dot = suffix ? name.length - suffix.length - 1 : name.lastIndexOf('.')
    if (dot < 1 || dot > 48 || (!suffix && !formats.has(name.slice(dot + 1)))) continue
    const target = classify(name.slice(0, dot))
    if (target) groups[target[0]].push({ name, rank: target[1] })
  }
  const sorted = (role: Role) =>
    groups[role]
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en'))
      .slice(0, 16)
      .map((x) => x.name)
  return { translation: sorted('translation'), roman: sorted('roman'), kana: sorted('kana') }
}

export function joinTracks(data: LyricsData, extra: Pick<LyricsData, Role>): LyricsData {
  if (!keys.some((k) => extra[k])) return data
  const result = { ...data }
  for (const k of keys) result[k] ||= extra[k]
  // 旧的扁平字段可能只覆盖部分主唱。先恢复文件内各轨，再借助同一匹配器填补空行。
  if (keys.some((k) => data[k] && extra[k])) {
    const embedded = parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana)
    result.voices = parseLyric(
      data.lyric,
      extra.translation,
      extra.roman,
      embedded.filter((l) => !l.kind),
      extra.kana
    ).filter((l) => !l.kind)
  }
  return result
}
