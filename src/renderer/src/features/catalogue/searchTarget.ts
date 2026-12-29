import { albumInput } from '../../../../shared/album'
import { artistInput } from '../../../../shared/artist'
import { userInput } from '../../../../shared/user'
import { playlistInput } from '../../../../shared/playlist'
import { radioInput, programInput } from '../../../../shared/radio'
import { haokanVideoId } from '../../../../shared/haokan'
import { supports } from '../../../../shared/catalogue'
import { yinyuetaiVideoId } from '../../../../shared/yinyuetai'
import { biliInput } from '../../../../shared/bili'

// 仅在本地提取公开榜单编号。对同一参数出现多次的链接不猜测用户的目标。
function rankInput(input: string, source: string) {
  const raw = input.trim()
  const url = URL.parse(raw)
  let id = raw
  if (url) {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
    const route = url.hash.startsWith('#/') ? URL.parse(url.hash.slice(1), url.origin) : url
    if (!route || route.origin !== url.origin) return
    const path = route.pathname.replace(/\/$/, '')
    const single = (key: string) => {
      const values = route.searchParams.getAll(key)
      return values.length === 1 ? values[0] : ''
    }
    if (url.hostname === 'music.163.com' && /^\/(?:discover\/|m\/)?toplist$/.test(path)) {
      source = 'NC'
      id = single('id')
    } else if (url.hostname === 'y.qq.com') {
      source = 'QQ'
      id = path.match(/^\/n\/(?:ryqq|yqq)\/toplist\/(\d+)(?:\.html)?$/)?.[1] ?? ''
    } else if (url.hostname === 'www.kuwo.cn' && path === '/rankList') {
      source = 'KW'
      id = single('bangId')
    } else if (url.hostname === 'www.kugou.com') {
      source = 'KG'
      id = path.match(/^\/yy\/rank\/home\/\d+-(\d+)\.html$/)?.[1] ?? ''
    } else return
  }
  if (source === 'ALL') return
  if (source === 'BI') return /^(?:[12]_)?[1-9]\d{0,20}$/.test(id) ? { source, id } : undefined
  if (!/^[1-9]\d{0,23}$/.test(id)) return
  if (source === 'QQ' && !Number.isSafeInteger(Number(id))) return
  if ((source === 'KW' && id.length > 23) || (source === 'QI' && id.length > 19)) return
  return { source, id }
}

const openers: Record<string, typeof albumInput> = {
  rankId: rankInput,
  artistId: artistInput,
  albumId: albumInput,
  userId: userInput,
  playlistId: playlistInput,
  radioId: radioInput,
  programSearch: programInput
}

export function identifyLink(raw: string) {
  const hk = haokanVideoId(raw)
  if (hk && supports('HK', 'mv')) return { kind: 'mv', source: 'HK', id: 'vid:' + hk }
  const yy = yinyuetaiVideoId(raw)
  if (yy && supports('YY', 'mv')) return { kind: 'mv', source: 'YY', id: 'https://www.yinyuetai.com/watch/' + yy }
  const bili = biliInput(raw)
  if (bili && supports('BI', 'biliInfoId')) return { kind: 'biliInfoId', ...bili }
  for (const kind of Object.keys(openers)) {
    const match = validTarget(kind, raw, 'ALL')
    if (match) return { kind, ...match }
  }
}

export function validTarget(kind: string, text: string, source: string) {
  if (!Object.hasOwn(openers, kind)) return
  // 与作者搜索等入口的 id: 写法兼容，节目搜索自行处理链接和单期前缀。
  const input = kind.endsWith('Id') ? text.trim().replace(/^id[:：]\s*/i, '') : text
  const match = openers[kind](input, source)
  if (!match || match.source === 'ALL' || !supports(match.source, kind)) return
  if (match.source === 'QQ' && (kind === 'artistId' || kind === 'albumId') &&
      /^\d+$/.test(match.id) && (!Number.isSafeInteger(Number(match.id)) || match.id.startsWith('0'))) return
  return match
}
