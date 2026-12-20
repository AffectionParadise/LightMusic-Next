// Run the same public catalogue requests outside Electron on each OS.
// Never print media URLs, request headers, cookies or provider message text.
import { createHash } from 'node:crypto'
const numeric = (n) => (typeof n === 'number' || /^-?\d{1,8}$/.test(n) ? Number(n) : '-')
const code = (v) => (v == null ? '-' : v ? 1 : 0)
const output = []
async function probe(name, url, payload, inspect) {
  const body = payload && JSON.stringify(payload)
  const digest = createHash('sha256')
    .update(url + (body || ''))
    .digest('hex')
    .slice(0, 10)
  let label = name + '.' + digest
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(14000),
      redirect: 'manual',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body } : {})
    })
    label += '.http' + r.status
    if (r.ok) {
      const data = await r.json()
      label += '.' + inspect(data)
    } else await r.body?.cancel()
  } catch (error) {
    label +=
      '.' +
      (error instanceof SyntaxError ? 'format' : error.name === 'TimeoutError' ? 'timeout' : 'network')
  }
  output.push(label)
}
const qq = 'https://u.y.qq.com/cgi-bin/musicu.fcg'
const id = '000GSBcE07UOuk' // Baptism, Primary Worship, 220 seconds
for (const tier of ['M500', 'default']) {
  await probe(
    'QQ-' + tier,
    qq,
    {
      req: {
        module: 'vkey.GetVkeyServer',
        method: 'CgiGetVkey',
        param: {
          ...(tier !== 'default' ? { filename: [tier + id + '.mp3'] } : {}),
          guid: '0',
          songmid: [id],
          songtype: [0],
          uin: '0',
          loginflag: 0,
          platform: '20'
        }
      },
      comm: { ct: '26', cv: '2010101', v: '2010101' }
    },
    (d) => {
      const data = d.req?.data,
        t = data?.midurlinfo?.[0]
      return [
        'api',
        numeric(d.code),
        numeric(d.req?.code),
        numeric(data?.retcode),
        'match',
        code(t?.songmid === id),
        'result',
        numeric(t?.result),
        'error',
        numeric(t?.errtype),
        'url',
        code(t?.purl),
        'hosts',
        numeric(data?.sip?.length)
      ].join('.')
    }
  )
}
const vid = '010tcQNj1HsQJ9'
await probe(
  'QQ-MV',
  qq,
  {
    getMvUrl: {
      module: 'gosrf.Stream.MvUrlProxy',
      method: 'GetMvUrls',
      param: { vids: [vid], request_typet: 10001 }
    }
  },
  (d) => {
    const item = d.getMvUrl?.data?.[vid]
    return [
      'api',
      numeric(d.code),
      numeric(d.getMvUrl?.code),
      'mv',
      numeric(item?.code),
      'mp4',
      numeric(item?.mp4?.length),
      'links',
      code(item?.mp4?.some((t) => t.url?.length || t.freeflow_url?.length))
    ].join('.')
  }
)
await probe(
  'KW',
  'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.0.0.0_B_jiakong_vh.apk&user=0&type=convert_url_with_sign&br=128kmp3&rid=1496071',
  null,
  (r) => {
    const item = r.data
    const message = String(r.msg || r.message || '')
    const region = /海外|地区|区域|国外|境外|地域|region|country|overseas/i.test(message)
    return [
      'api',
      numeric(r.code),
      'region',
      code(region),
      'match',
      code(String(item?.rid).replace(/^MUSIC_/, '') === '1496071'),
      'url',
      code(item?.url),
      'placeholder',
      code(item?.url?.includes('/n2/73/84/3759149332.mp3')),
      'seconds',
      numeric(item?.duration),
      'rate',
      numeric(item?.bitrate)
    ].join('.')
  }
)
await probe('XM', 'https://www.ximalaya.com/revision/track/simple?trackId=886263989', null, (r) => {
  const t = r.data?.trackInfo
  return [
    'api',
    numeric(r.ret),
    'id',
    code(String(t?.trackId) === '886263989'),
    'free',
    code(t?.isPaid === false),
    'auth',
    code(t?.isAuthorized),
    'duration',
    numeric(t?.duration)
  ].join('.')
})
console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + process.platform + ' ' + output.join(' | '))
