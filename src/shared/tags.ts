export const tagFields = [
  ['title', '标题', 'Title', 0],
  ['artist', '歌手', 'Artist', 0],
  ['album', '专辑', 'Album', 0],
  ['albumArtist', '专辑歌手', 'Album artist', 0],
  ['track', '音轨编号', 'Track number', 0],
  ['trackCount', '总音轨数', 'Track count', 0],
  ['disc', '碟号', 'Disc number', 0],
  ['discCount', '总碟数', 'Disc count', 0],
  ['composer', '作曲', 'Composer', 1],
  ['conductor', '指挥', 'Conductor', 1],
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
export const numericTags: Partial<Record<TagField, number>> = { rating: 255, bpm: 65535, year: 9999, track:65535, trackCount:65535, disc:65535, discCount:65535 }
export type DisplayFields = Partial<Record<'title'|'artist'|'album'|'cover',string>>
export function readDisplayFields(value:unknown):DisplayFields|undefined {
  if(!value || typeof value!=='object')return
  const fields:DisplayFields={}
  for(const key of ['title','artist','album','cover'] as const) {
    const text=(value as DisplayFields)[key]
    if(typeof text!=='string'||!text.trim()||text.includes('\0')||text.length>512)continue
    if(key==='cover'&&!/^light:\/\/cover\/[a-f0-9]{64}\.(jpeg|png)$/.test(text))continue
    fields[key]=text.trim()
  }
  return Object.keys(fields).length?fields:undefined
}
export const maxArt = 5 * 1024 * 1024
export const tagLength = (key: TagField) => (key === 'lyrics' ? 1000000 : key === 'comment' ? 65536 : 512)
export function validNumber(key: TagField, value: string) {
  const max = numericTags[key]
  return (
    !max || !value || (/^(0|[1-9]\d*)$/.test(value) && +value <= max && (+value > 0 || key === 'rating'))
  )
}
export type TagDetails = { values: Partial<Record<TagField, string>>; read: number; total: number }
