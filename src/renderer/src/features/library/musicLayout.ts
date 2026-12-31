import type { Track } from '../../../../shared/model'
import { musicBytes } from '../../../../core/localMusic'
const columns = {
  artist: ['歌手', 'Artist'],
  album: ['专辑', 'Album'],
  filename: ['文件名', 'File name'],
  folder: ['文件夹', 'Folder'],
  year: ['年份', 'Year'],
  genre: ['流派', 'Genre'],
  bpm: ['BPM', 'BPM'],
  musicalKey: ['调性', 'Key'],
  rating: ['评分', 'Rating'],
  format: ['格式', 'Format'],
  sampleRate: ['采样率', 'Sample rate'],
  bitDepth: ['位深', 'Bit depth'],
  channels: ['声道', 'Channels'],
  bitrate: ['码率', 'Bit rate'],
  bytes: ['大小', 'Size'],
  addedAt: ['入库时间', 'Date added'],
  modified: ['修改时间', 'Modified'],
  lyricKind: ['本地歌词', 'Local lyrics'],
  trackNo: ['音轨', 'Track no.'],
  composer: ['作曲', 'Composer'],
  hidden: ['隐藏', 'Hidden']
}
export type MusicColumn = keyof typeof columns
export const layoutOptions = Object.keys(columns) as MusicColumn[]
export const labelOf = (k: MusicColumn, en: boolean) => columns[k][en ? 1 : 0]
export function cell(t: Track, k: MusicColumn, en: boolean) {
  if (k === 'hidden') return ''
  const value = t[k]
  if (value == null || value === '') return '—'
  switch (k) {
    case 'bytes':
      return musicBytes(Number(value))
    case 'addedAt':
    case 'modified':
      return new Date(value).toLocaleDateString(en ? 'en-US' : 'zh-CN')
    case 'bitDepth':
      return value + ' bit'
    case 'sampleRate':
      return Number(value) / 1000 + ' kHz'
    case 'bitrate':
      return Math.round(Number(value) / 1000) + ' kbps'
    case 'rating':
      return Math.round(Number(value) * 100) + '%'
    case 'lyricKind':
      return en
        ? String(value)
        : { embedded: '内嵌', sidecar: '同名文件', both: '内嵌 + 同名', none: '未找到' }[t.lyricKind!] ||
            '—'
    default:
      return String(value)
  }
}
export type MusicLayout = {
  a: MusicColumn
  b: MusicColumn
  width: number
  density: 'auto' | 'roomy' | 'tight' | 'standard'
}
export const defaults: MusicLayout = { a: 'artist', b: 'album', width: 44, density: 'auto' }
export const layoutKey = 'lightmusic.music-layout.v1'
export function chooseColumn(layout: MusicLayout, key: 'a' | 'b', value: MusicColumn): MusicLayout {
  const other = key === 'a' ? 'b' : 'a'
  // 选择另一列已有的字段时交换位置，仍允许两列同时隐藏。
  return value !== 'hidden' && value === layout[other]
    ? { ...layout, [key]: value, [other]: layout[key] }
    : { ...layout, [key]: value }
}

export function loadLayout(): MusicLayout {
  try {
    const obj = JSON.parse(localStorage.getItem(layoutKey) || '{}')
    if (
      layoutOptions.includes(obj.a) &&
      layoutOptions.includes(obj.b) &&
      obj.width >= 32 &&
      obj.width <= 66 &&
      Number.isInteger(obj.width) &&
      ['auto', 'roomy', 'tight', 'standard'].includes(obj.density)
    )
      return obj.a === obj.b && obj.a !== 'hidden' ? { ...obj, b: 'hidden' } : obj
  } catch {
    /* 存储不可用时使用标准视图。 */
  }
  return defaults
}
