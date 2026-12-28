import type { Local } from '../../shared/model'

// 旧曲库和歌单导入可能含试听时间范围。仅清理显示元数据，保留媒体策略所需的访问标志。
export function cleanSongSections(t: Local) {
  const remote = t.remote
  if (!remote || t.video) return
  if (Array.isArray(remote.songSections) && remote.songSections.some((p) => p?.kind === 'preview')) {
    const retained = remote.songSections.filter((p) => p?.kind !== 'preview')
    if (retained.length) remote.songSections = retained
    else delete remote.songSections
  }
  delete remote.try_begin
  delete remote.try_end
  const file = remote.file
  if (file && typeof file === 'object' && !Array.isArray(file)) {
    const fields = file as Record<string, unknown>
    delete fields.try_begin
    delete fields.try_end
  }
}

// 哔哩哔哩合集行可能缺原视频的作者、封面和时长。禁止按标题或位置关联音频 AU、父级 BV 或其他 CID。
export function retainBiliMetadata(t: Local, old: Local | undefined) {
  if (
    !old || old.source !== 'BI' || old.path || t.path || !t.remote || !old.remote ||
    !!old.video !== !!t.video || !t.remote.id || String(old.remote.id) !== String(t.remote.id)
  ) return
  const prior = old.remote
  const edited = (value: string, original: unknown) =>
    value && typeof original === 'string' && original && value !== original
  if (edited(old.title, prior.name)) t.title = old.title
  if (edited(old.artist, prior.artist) || !t.artist) t.artist = old.artist
  if (edited(old.album, prior.albumName) || !t.album) t.album = old.album
  if (!t.duration && old.duration > 0) t.duration = old.duration
  t.remote.artist ||= prior.artist || t.artist
  t.remote.albumName ||= prior.albumName || t.album
  t.remote.duration ||= t.duration
  if (!t.remote.albumThumbUrl && !t.remote.coverImgUrl) {
    t.remote.albumThumbUrl = prior.albumThumbUrl || prior.coverImgUrl
    t.cover ||= old.cover
  }
  if (!t.remote.credits && t.artist === old.artist) t.remote.credits = prior.credits
  t.remote.pubTime ??= prior.pubTime
  t.lyric ||= old.lyric
  t.translation ||= old.translation
}
