import { cleanMusicText, type MusicRow } from './localMusic'

// Comparable titles are suggestions only. Never choose a file to keep here.
export function relatedVersions(rows: MusicRow[]) {
  const groups = new Map<string, Set<string>>()
  for (const { t } of rows) {
    if (t.video || !t.artist.trim()) continue
    const title = cleanMusicText(
      t.title.replace(
        /\s*[(（\[][^)）\]]*(?:live|remix|remaster|instrumental|伴奏|现场|翻唱|版)[^)）\]]*[）)\]]\s*$/i,
        ''
      )
    )
    if (!title) continue
    const key = title + '\n' + cleanMusicText(t.artist)
    const group = groups.get(key) ?? new Set<string>()
    group.add(t.id)
    groups.set(key, group)
  }
  return [...groups.values()].filter((v) => v.size > 1).map((v) => [...v])
}
