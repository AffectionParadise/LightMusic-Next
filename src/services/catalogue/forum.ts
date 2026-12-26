import type { Local } from '../../shared/model'
import { body, obj, remoteTrack } from '../media/remote'
import { load } from 'cheerio'
import JSON5 from 'json5'

// HiFiTi sometimes serves a maintenance card with HTTP 200 on every route.
// Check the empty-page template, not arbitrary post or lyric text.
export function checkForumMaintenance(site: string, $: ReturnType<typeof load>) {
  if (site === 'HF' && $('.card-body.text-center > h4.card-title').toArray().some((el) =>
    /^(?:大版本|系统|网站)?维护升级中/.test($(el).text().trim())
  )) throw Error('HF maintenance')
}

interface Player {
  source: 'KW' | 'NC'
  id: string
}
interface ForumInfo {
  player?: Player
  musicTag?: string | number
  direct?: string
  forbidDownload: boolean
  lyrics?: string
}

function embedded(type: unknown, id: unknown): Player | undefined {
  if (
    typeof type !== 'string' ||
    (typeof id !== 'string' && !Number.isSafeInteger(id)) ||
    !/^[1-9]\d{0,19}$/.test(String(id))
  )
    return
  const source = type.toLowerCase() === 'kuwo' ? 'KW' : type.toLowerCase() === 'netease' ? 'NC' : undefined
  if (source) return { source, id: String(id) }
}

// Only the forum's explicit player attributes or data literals may select another provider.
// In particular, the post's tid, links in comments and executable expressions are not song IDs.
export function parseForum(html: string, source: string): ForumInfo {
  const $ = load(html)
  const base = source === 'HF' ? 'https://www.hifiti.net/' : 'https://www.gggmusic.com/'
  const info: ForumInfo = {
    forbidDownload: /\bnodownload\b/i.test($('audio[controlslist]').first().attr('controlslist') || '')
  }
  const url = (s: unknown) => {
    if (typeof s !== 'string' || !s.trim() || s.length > 4096) return
    const u = URL.parse(s, base)
    if (
      u &&
      ['http:', 'https:'].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.port &&
      (u.hostname === new URL(base).hostname ||
        u.hostname.endsWith(source === 'HF' ? '.hifiti.net' : '.gggmusic.com'))
    )
      return u.href
  }
  info.direct = url(
    $(
      '.abc-splayer-player audio[src], .abc-splayer-player audio source[src], audio[src], audio source[src]'
    )
      .first()
      .attr('src')
  )
  for (const el of $('.abc-splayer-player[data-type][data-href]').toArray()) {
    info.player = embedded($(el).attr('data-type'), $(el).attr('data-href'))
    if (info.player) break
  }
  for (const script of $('script:not([src])').toArray()) {
    const text = $(script).html() || ''
    if (!info.player)
      for (const match of text.matchAll(
        /\b(?:abc_splayer_music_info|musicTags)\s*=\s*(\{[^{}]{1,1024}\}|\[[^\]]{1,8192}\])\s*(?:;|$)/g
      )) {
        try {
          const raw = JSON5.parse(
            match[1].replace(/((?:^|[,{])\s*["']?(?:id|href)["']?\s*:\s*)(\d{16,20})(?=\s*[,}])/g, '$1"$2"')
          )
          for (const v of Array.isArray(raw) ? raw : [raw]) {
            const item = obj(v)
            info.player = embedded(item.type, item.href ?? item.id)
            if (info.player) {
              if (
                source === 'GG' &&
                match[0].startsWith('musicTags') &&
                Array.isArray(raw) &&
                raw.length === 1 &&
                info.player.source === 'KW' &&
                String(item.id) === info.player.id
              )
                info.musicTag = typeof item.id === 'number' ? item.id : info.player.id
              break
            }
          }
        } catch {
          continue
        }
        if (info.player) break
      }
    if (!info.direct)
      for (const m of text.matchAll(/\b(?:audio|music)\s*:\s*\[\s*(\{[^{}]{1,8192}\})/g)) {
        try {
          info.direct = url(obj(JSON5.parse(m[1])).url)
        } catch {
          continue
        }
        if (info.direct) break
      }
  }
  if (source === 'HF') {
    const section = $('.abc-thread-content, .message[isfirst="1"]').first()
    const header = section
      .find('h5')
      .filter((_, el) => $(el).text().trim() === '歌词')
      .first()
    const lines: string[] = []
    if (header.length) {
      let line = header.next()
      while (line.is('p,br') && lines.length < 3000) {
        const value = line.clone()
        value.find('br').replaceWith('\n')
        value.find('a,script,style,button').remove()
        const text = value.text().trim()
        if (text) lines.push(text)
        line = line.next()
      }
    }
    if (lines.length) info.lyrics = lines.join('\n').slice(0, 400000)
  }
  if (!info.direct && !info.player) checkForumMaintenance(source, $)
  if (!info.direct && !info.player && /captcha|access denied|请完成验证/i.test(html))
    throw Error('restricted')
  return info
}
const cache = new WeakMap<Local, { until: number; value: ForumInfo }>()
export async function forum(t: Local, signal: AbortSignal, refresh = false) {
  const id = String(t.remote?.id)
  if (!['HF', 'GG'].includes(t.source || '') || !/^\d{1,20}$/.test(id) || t.video) throw Error('source')
  signal.throwIfAborted()
  const memo = cache.get(t)
  if (!refresh && memo && Date.now() < memo.until) return memo.value
  const page =
    t.source === 'HF'
      ? 'https://www.hifiti.net/music/' + id
      : 'https://www.gggmusic.com/thread-' + id + '.htm'
  const value = parseForum(await body(page, signal), t.source!)
  signal.throwIfAborted()
  cache.set(t, { until: Date.now() + 60000, value })
  return value
}
export function playerTrack(t: Local, info: ForumInfo) {
  const p = info.player
  if (p) return remoteTrack(p.source, p.id, t.title, t.artist, t.album, t.duration)[0]
}
