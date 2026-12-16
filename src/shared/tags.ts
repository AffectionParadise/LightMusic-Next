export const tagFields = [
  ['title', '标题', 'Title', 0],
  ['artist', '歌手', 'Artist', 0],
  ['album', '专辑', 'Album', 0],
  ['version', '版本', 'Version', 0],
  ['genre', '流派', 'Genre', 0],
  ['year', '年份', 'Year', 0],
  ['rating', '评分', 'Rating', 0],
  ['bpm', '每分钟节拍', 'BPM', 0],
  ['key', '调性', 'Key', 0],
  ['lyricist', '作词', 'Lyricist', 1],
  ['recordLabel', '唱片公司', 'Record label', 1],
  ['copyright', '版权', 'Copyright', 1],
  ['language', '语言', 'Language', 1],
  ['country', '国家或地区', 'Country', 1],
  ['mood', '心情', 'Mood', 1],
  ['occasion', '场景', 'Occasion', 1],
  ['lyrics', '歌词', 'Lyrics', 2],
  ['comment', '注释', 'Comment', 2]
] as const
export type TagField = (typeof tagFields)[number][0]
export const numericTags: Partial<Record<TagField, number>> = { rating: 255, bpm: 65535, year: 9999 }
export const maxArt = 5 * 1024 * 1024
export const tagLength = (key: TagField) => (key === 'lyrics' ? 1000000 : key === 'comment' ? 65536 : 512)
export function validNumber(key: TagField, value: string) {
  const max = numericTags[key]
  return (
    !max || !value || (/^(0|[1-9]\d*)$/.test(value) && +value <= max && (+value > 0 || key === 'rating'))
  )
}
export type TagDetails = { values: Partial<Record<TagField, string>>; read: number; total: number }
