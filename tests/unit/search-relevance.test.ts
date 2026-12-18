import { expect, it } from 'vitest'
import { orderResults, type Hit } from '../../src/core/searchOrder'
import { albumInput, albumLink } from '../../src/shared/album'
import { artistInput, artistLink } from '../../src/shared/artist'

const samples = [
  [
    '同名',
    '晴天|周杰伦',
    '小熊|金志文',
    '橘子酸|那艺娜',
    '十年|陈奕迅',
    '红豆|王菲',
    '童话|光良',
    '夜曲|周杰伦',
    '后来|刘若英',
    '遇见|孙燕姿',
    '如愿|王菲'
  ],
  [
    '外文或合唱',
    'Yellow|Coldplay',
    'Hello|Adele',
    'Style|Taylor Swift',
    'Bad Guy|Billie Eilish',
    'Stay|The Kid LAROI / Justin Bieber',
    'Perfect|Ed Sheeran',
    'Shallow|Lady Gaga / Bradley Cooper',
    'Fix You|Coldplay',
    '珊瑚海|周杰伦 / 梁心颐',
    '小酒窝|林俊杰 / 蔡卓妍'
  ],
  [
    '版本',
    '夏天 现场',
    '星星 伴奏',
    '故乡 翻唱',
    '晴天 Live',
    'Moon Remix',
    '夏夜 纯音乐',
    '花火 钢琴版',
    '月光 加速',
    '雨天 慢速',
    '无名 演唱会'
  ],
  [
    '歌词',
    '故事的小黄花',
    '天青色等烟雨',
    '风吹过山谷',
    '灯塔以北',
    '夜色落在窗边',
    '星光和微风',
    '雨水里的倒影',
    '晚风捎来一封信',
    '等一场初雪',
    '在海边醒来'
  ],
  [
    '节目',
    '夜读',
    '爵士访谈',
    '故事电台',
    '经济观察',
    '新闻早班车',
    '周末书房',
    '每日英语',
    '声音日记',
    '城市导览',
    '音乐现场'
  ]
]
for (const [group, ...cases] of samples)
  it.each(cases)(group + ' %s 优先保留标注目标', (value) => {
    const [title, artist = ''] = value.split('|')
    const query = title + ' ' + artist
    const exact: Hit = { id: 'target', source: 'NC', title, artist }
    if (group === '歌词') {
      exact.title = '录音'
      exact.lyricHit = { text: title }
    }
    const wrong = Array.from({ length: 6 }, (_, i): Hit => ({
      source: 'KG',
      id: String(i),
      title: group === '版本' ? title.split(' ')[0] : group === '同名' ? title : '不匹配',
      artist: '其他人'
    }))
    const groups = [[...wrong, exact], [{ ...exact, id: 'other', suggestion: true }]]
    const ranked = orderResults(groups, query, true)
    expect(ranked.slice(0, 5).map((row) => row.id)).toContain('target')
    expect(ranked[0].id).toBe('target')
    expect(ranked.at(-1)?.id).toBe('other')
    expect(ranked).toHaveLength(8)
  })
it.each(
  ['NC', 'KG', 'QQ', 'KW', 'MG'].flatMap((source, i) =>
    ['artist', 'album'].map((kind) => [kind, source, source === 'QQ' ? '00abc' : String(120 + i)])
  )
)('%s %s 链接只能识别原对象', (kind, source, id) => {
  const [link, input, other] =
    kind === 'artist' ? [artistLink, artistInput, albumInput] : [albumLink, albumInput, artistInput]
  const url = link(source, id)!
  expect(input(url, 'ALL')).toEqual({ source, id })
  expect(other(url, 'ALL')).toBeUndefined()
})
