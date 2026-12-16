export const channels = {
  NC: '网易云',
  KG: '酷狗',
  QQ: 'QQ 音乐',
  KW: '酷我',
  MG: '咪咕',
  XM: '喜马拉雅',
  QI: '千千音乐',
  ME: '猫耳',
  HK: '好看视频',
  DB: '豆瓣',
  DT: '堆糖',
  BI: '哔哩哔哩',
  HF: 'HiFiTi',
  GG: '咕咕音乐',
  FS: '5sing',
  YY: '音悦台',
  FA: '发姐',
  LZ: '李志',
  QS: '汽水音乐'
}
export const songChannels = ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'HF', 'GG', 'FS', 'QS'] as const
export const programOnly = ['XM', 'ME'] as const
export const otherChannels = ['HK', 'DB', 'DT', 'BI', 'YY', 'FA', 'LZ'] as const
export const sourceIndex = (id: string) => Object.keys(channels).indexOf(id)
export const videoHeights = [240, 480, 720, 1080, 1440]
export const firstParty = [
  'QI',
  'YY',
  'NC',
  'KG',
  'QQ',
  'KW',
  'MG',
  'XM',
  'ME',
  'FS',
  'FA',
  'HK',
  'BI',
  'HF',
  'GG',
  'LZ',
  'QS'
]
export const lyricSources = ['QI', 'BI', 'NC', 'KG', 'KW', 'QQ', 'MG', 'LZ', 'QS', 'HF', 'GG']
