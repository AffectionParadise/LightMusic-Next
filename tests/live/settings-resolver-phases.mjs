// Opt-in transport diagnosis, separate from playback. Never follow media URLs,
// use a real recording ID, or print a response, token, address or DNS record.
import { request } from 'node:https'
import * as dns from 'node:dns/promises'
const hosts = [
  ['ncm.kangqiovo.com', '/Song_V1'],
  ['dm.jfjt.cc', '/Song_V1'],
  ['music.znnu.com', '/api/key'],
  ['api.chksz.com', '/api/kugou_music?id=' + '0'.repeat(32) + '&size=128k'],
  ['api.vkeys.cn', '/music/tencent/song/link?mid=MissingTest000&quality=4']
]
for (const [hostname, path] of hosts) {
  if (hostname === 'api.chksz.com' && !process.argv.includes('--include-retired')) continue
  const names = await Promise.all(
    [dns.lookup(hostname, { all: true }), dns.resolve4(hostname), dns.resolve6(hostname)].map((p) =>
      p.then(
        (arr) => arr.length,
        (e) => e.code
      )
    )
  )
  const start = performance.now(),
    log = { names },
    elapsed = () => Math.round(performance.now() - start)
  const post = path === '/Song_V1'
  const headers = post
    ? { Referer: 'https://' + hostname + '/', 'Content-Type': 'application/json' }
    : hostname === 'api.chksz.com'
      ? { Referer: 'https://cp.chksz.top/' }
      : {}
  await new Promise((resolve) => {
    const req = request(
      {
        hostname,
        path,
        headers,
        agent: false,
        method: post ? 'POST' : 'GET',
        signal: AbortSignal.timeout(9000)
      },
      (res) => {
        log.http = res.statusCode
        log.headers = elapsed()
        log.auth = !!res.headers['www-authenticate']
        log.mime = res.headers['content-type']?.split(';')[0]
        if (!log.mime?.includes('json') || hostname === 'music.znnu.com') {
          res.destroy()
          resolve()
          return
        }
        res.setEncoding('utf8')
        let buf = ''
        res.on('data', (v) => {
          if (buf.length + v.length > 16384) {
            res.destroy()
            resolve()
            return
          }
          buf += v
        })
        res.on('error', () => resolve())
        res.on('end', () => {
          try {
            const obj = JSON.parse(buf)
            log.code = Number(obj.code ?? obj.status)
            const message = String(obj.msg ?? obj.message ?? obj.error ?? '')
            log.hint = /token|api.?key|密钥|授权|api.?密钥|鉴权|认证|登录|凭证|权限|appkey|秘钥/i.test(
              message
            )
              ? 'authorization'
              : /参数|invalid|不存在|没有找到|无效/i.test(message)
                ? 'argument'
                : 'other'
            if (log.http === 401)
              log.reason = (
                message.match(
                  /缺少|无效|token|api.?key|密钥|授权|认证|登录|凭证|权限|appkey|秘钥|未提供|访问|限流|次数|过期/gi
                ) || []
              ).slice(0, 8)
          } catch {
            log.hint = 'non-JSON'
          }
          resolve()
        })
      }
    )
    req.on('socket', (s) => {
      s.on('lookup', () => (log.dns = elapsed()))
      s.on('connect', () => (log.tcp = elapsed()))
      s.on('secureConnect', () => (log.tls = elapsed()))
    })
    req.on('error', (e) => {
      log.failure = e.code
      resolve()
    })
    req.end(post ? JSON.stringify({ url: '0', level: 'standard', type: 'json' }) : undefined)
  })
  console.log(hostname, JSON.stringify({ ...log, total: elapsed() }))
}
