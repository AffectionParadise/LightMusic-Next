// Public category codes from the Java catalog/tags tables. Only expose combinations supported by each endpoint.
import codes from './recommendationCodes.json'
const groups: Record<string, Record<string, Record<string, string>>> = {
  singers: {
    NC: {
      男: '1 -1 -1',
      女: '2 -1 -1',
      组合: '3 -1 -1',
      华语: '-1 7 -1',
      华语男: '1 7 -1',
      华语女: '2 7 -1',
      华语组合: '3 7 -1',
      欧美: '-1 96 -1',
      欧美男: '1 96 -1',
      欧美女: '2 96 -1',
      欧美组合: '3 96 -1',
      韩国: '-1 16 -1',
      韩国男: '1 16 -1',
      韩国女: '2 16 -1',
      韩国组合: '3 16 -1',
      日本: '-1 8 -1',
      日本男: '1 8 -1',
      日本女: '2 8 -1',
      日本组合: '3 8 -1',
      其他: '-1 0 -1',
      其他男: '1 0 -1',
      其他女: '2 0 -1',
      其他组合: '3 0 -1',
      '': '-1 -1 -1'
    },
    QQ: {
      '': '-100 -100 -100 -100',
      男: '0 -100 -100 -100',
      女: '1 -100 -100 -100',
      组合: '2 -100 -100 -100',
      内地: '-100 -100 -100 200',
      内地男: '0 -100 -100 200',
      内地女: '1 -100 -100 200',
      内地组合: '2 -100 -100 200',
      港台: '-100 -100 -100 2',
      港台男: '0 -100 -100 2',
      港台女: '1 -100 -100 2',
      港台组合: '2 -100 -100 2',
      欧美: '-100 -100 -100 5',
      欧美男: '0 -100 -100 5',
      欧美女: '1 -100 -100 5',
      欧美组合: '2 -100 -100 5',
      韩国: '-100 -100 -100 3',
      韩国男: '0 -100 -100 3',
      韩国女: '1 -100 -100 3',
      韩国组合: '2 -100 -100 3',
      日本: '-100 -100 -100 4',
      日本男: '0 -100 -100 4',
      日本女: '1 -100 -100 4',
      日本组合: '2 -100 -100 4',
      其他: '-100 -100 -100 6',
      其他男: '0 -100 -100 6',
      其他女: '1 -100 -100 6',
      其他组合: '2 -100 -100 6'
    },
    KG: {
      '': '0 0',
      男: '1 0',
      女: '2 0',
      组合: '3 0',
      华语: '0 1',
      华语男: '1 1',
      华语女: '2 1',
      华语组合: '3 1',
      欧美: '0 2',
      欧美男: '1 2',
      欧美女: '2 2',
      欧美组合: '3 2',
      韩国: '0 6',
      韩国男: '1 6',
      韩国女: '2 6',
      韩国组合: '3 6',
      日本: '0 5',
      日本男: '1 5',
      日本女: '2 5',
      日本组合: '3 5',
      日韩: '0 3',
      日韩男: '1 3',
      日韩女: '2 3',
      日韩组合: '3 3',
      其他: '0 4',
      其他男: '1 4',
      其他女: '2 4',
      其他组合: '3 4'
    },
    MG: {
      '': 'huayu-nan',
      华语男: 'huayu-nan',
      华语女: 'huayu-nv',
      华语组合: 'huayu-group',
      欧美男: 'oumei-nan',
      欧美女: 'oumei-nv',
      欧美组合: 'oumei-group',
      日韩男: 'rihan-nan',
      日韩女: 'rihan-nv',
      日韩组合: 'rihan-group'
    }
  },
  new: {
    NC: {
      '': '0',
      华语: '7',
      欧美: '96',
      韩国: '16',
      日本: '8'
    },
    KG: {
      '': '1',
      华语: '1',
      欧美: '2',
      韩国: '4',
      日本: '5',
      日韩: '3'
    },
    QQ: {
      '': '5',
      华语: '5',
      内地: '1',
      港台: '6',
      欧美: '2',
      韩国: '4',
      日本: '3'
    }
  },
  newAlbum: {
    NC: {
      '': 'ALL',
      华语: 'ZH',
      欧美: 'EA',
      韩国: 'KR',
      日本: 'JP'
    },
    QQ: {
      '': '1',
      内地: '1',
      港台: '2',
      欧美: '3',
      韩国: '4',
      日本: '5',
      其他: '6'
    }
  },
  mvTop: {
    KW: {
      '': '236682871',
      欧美: '236682735',
      华语: '236682731',
      日韩: '236742444',
      网络: '236682773',
      现场: '236742576',
      热舞: '236682777',
      伤感: '236742508',
      剧情: '236742578'
    }
  }
}
for (const [kind, sites] of Object.entries(codes)) groups[kind] = { ...groups[kind], ...sites }
export function recommendationTags(source: string, kind: string) {
  const sites = Object.hasOwn(groups, kind) ? groups[kind] : undefined
  if (!sites) return []
  const entries = source === 'ALL' ? Object.values(sites) : [sites[source] || {}]
  return [...new Set(entries.flatMap((t) => Object.keys(t)))].filter(Boolean)
}
export function recommendationParam(source: string, kind: string, term: string) {
  const tags =
    Object.hasOwn(groups, kind) && Object.hasOwn(groups[kind], source) ? groups[kind][source] : undefined
  return tags && Object.hasOwn(tags, term) ? tags[term] : tags?.[''] || ''
}
