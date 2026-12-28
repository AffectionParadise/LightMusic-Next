import type { Track } from './model'
// 本地谨慎分组，禁止仅凭同名标题合并不同艺人。
export function albumMembers(t: Track, library: Record<string, Track>) {
  if (!t.artist?.trim() || !t.album?.trim() || t.video || t.source || t.missing) return []
  const members = Object.values(library).filter(
    (p) => !p.video && !p.source && p.album === t.album && p.artist === t.artist
  )
  if (members.length < 2 || members.length > 100 || members.some((m) => m.missing)) return []
  return members.map((p) => p.id).sort()
}
