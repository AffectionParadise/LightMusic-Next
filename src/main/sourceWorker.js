// 与 LX 共用不透明源的工作线程。只暴露消息桥，不转交宿主 require、文件、账号或 Cookie。
globalThis.registerSource = async function registerSource(raw, lx) {
  const module = { exports: {} }
  let format
  function request(input, config = {}) {
    const opt = typeof input === 'string' ? { ...config, url: input } : input
    const u = new URL(opt.url, opt.baseURL || undefined)
    for (const [key, value] of Object.entries(opt.params || opt.query || {}))
      if (value != null) u.searchParams.set(key, String(value))
    return new Promise((resolve, reject) => {
      lx.request(u.href, {
        method: opt.method || 'GET', headers: opt.headers || {}, body: opt.data ?? opt.body
      }, (e, res, data) => {
        if (e) return reject(e)
        const status = res.statusCode
        // Ceru 的 http 直接返回正文，Baka 和 axios 保留状态与头部。
        if (format?.startsWith('Ceru')) return resolve(data)
        resolve({ data, body: data, status, statusCode: status, headers: res.headers || {} })
      })
    })
  }
  function client(base = {}) {
    const call = (url, opts) => request(typeof url === 'string' ? { ...base, ...opts, url } : { ...base, ...url })
    return Object.assign(call, {
      default: call, request: call, create: client,
      get: (url, opts) => call(url, { ...opts, method: 'GET' }),
      post: (url, data, opts) => call(url, { ...opts, data, method: 'POST' })
    })
  }
  async function fetchViaBridge(input, opts = {}) {
    const url = typeof input === 'string' ? input : input.url || String(input)
    // 独立曲库只展示文字，避免 MyGo 为每个结果补图耗尽同次搜索的请求额度。
    if (format === 'MyGo' && new URL(url).hostname === 'artistpicserver.kuwo.cn') throw Error('Artwork unavailable')
    const headers = Object.fromEntries(new Headers(opts.headers || input.headers))
    const { status, data } = await request(url, { method: opts.method || input.method, headers, body: opts.body })
    return new Response(status === 204 ? null : typeof data === 'string' ? data : JSON.stringify(data), { status })
  }
  const libs = new Map([
    ['axios', client()], ['qs', { stringify: value => new URLSearchParams(value).toString() }],
    ['he', { decode: text => String(text).replaceAll('&amp;', '&').replaceAll('&quot;', '"') }],
    ['@ceru/crypto', { md5: lx.utils.crypto.md5 }],
    ['crypto-js', { MD5: lx.utils.crypto.md5 }], ['cheerio', globalThis.cheerio], ['big-integer', BigInt]
  ])
  function dependency(id) {
    if (!libs.has(id)) throw Error('Unsupported source module')
    return libs.get(id)
  }

  // LX 仍可异步注册。MyGo 将宿主入口声明在文件作用域。
  const mygo = /\bexport\s+async\s+function\s+stream\s*\(/.test(raw)
  if (!mygo && !/\b(?:module|exports)\s*[.\[]/.test(raw)) {
    // 保持传统 LX 的全局环境，避免带有环境探测的脚本误用 CommonJS。
    await new Function(raw)()
    return true
  }
  const body = mygo ? raw.replace(/\bexport\s+(?=(?:async\s+)?function\s+\w+\s*\()/g, '') : raw
  const entry = await new Function('module', 'exports', 'require', 'fetch', body +
    '\n;return typeof stream === "function" && typeof search === "function" ? {stream,search} : undefined')(
    module, module.exports, dependency, fetchViaBridge
  )
  const p = module.exports?.default || module.exports
  const m = p?.manifest
  let identity, resolve, search, meta, qualities
  if (typeof p?.activate === 'function' && [2, 3].includes(m?.manifestVersion)) {
    format = m.manifestVersion === 3 ? 'Ceru v3' : 'Ceru v2'
    meta = m
    const spec = (m.provides || m.contributes)?.providers?.[0]
    const register = () => () => {}
    const registry = { register }
    let tracks
    await p.activate({
      plugin: { id: m.id, manifest: { ...m, contributes: m.contributes || m.provides } },
      http: client(), modules: { require: dependency }, actions: registry,
      playlistImporters: registry, lyricConverters: registry, effects: { add: register },
      lifecycle: { onConfigChange: register },
      providers: { register(id, api) { if (id === spec?.id) tracks = api?.tracks } }
    })
    if (!tracks) throw Error('Missing provider')
    identity = spec.id
    qualities = spec.qualities
    if (typeof tracks.search === 'function')
      search = query => tracks.search({ query, kind: 'track', limit: 20 })
    if (typeof tracks.resolve === 'function')
      resolve = (song, q) => tracks.resolve(song.ref || song, q, {})
  } else if (m?.apiVersion === 2 && m.kind === 'provider' && p.handlers) {
    meta = m
    format = 'Baka V2'
    identity = m.sourceId
    qualities = m.supportedQualities
    const context = { http: client() }
    if (typeof p.handlers.search === 'function')
      search = query => p.handlers.search({ query, kind: 'music', limit: 20 }, context)
    if (typeof p.handlers.media?.resolve === 'function')
      resolve = (song, quality) => p.handlers.media.resolve({ entity: song, quality }, context)
  } else if (p?.platform && (typeof p.search === 'function' || typeof p.getMediaSource === 'function')) {
    meta = p
    format = 'MusicFree'
    identity = p.platform
    qualities = p.supportedQualities
    if (typeof p.search === 'function') search = query => p.search(query, 1, 'music')
    if (typeof p.getMediaSource === 'function') resolve = (song, q) => p.getMediaSource(song, q)
  } else if (typeof entry?.stream === 'function' && typeof entry.search === 'function') {
    meta = { name: 'MyGo Music', author: '', description: '' }
    format = 'MyGo'
    identity = 'mygo'
    search = query => entry.search({ query, kind: 'tracks', offset: 0 })
    resolve = (song, quality) => entry.stream({ id: song.id, quality })
  } else return false

  const trim = (x, n) => typeof x === 'string' ? x.trim().slice(0, n) : ''
  const details = {
    format, identity: trim(identity, 150), name: trim(meta.name || meta.platform, 100),
    version: trim(meta.version, 40), author: trim(meta.author, 100), description: trim(meta.description, 512),
    search: typeof search === 'function', resolver: !!resolve,
    qualities: (Array.isArray(qualities) ? qualities : Object.keys(qualities || {}))
      .map(x => trim(typeof x === 'string' ? x : x?.id, 32)).filter(Boolean).slice(0, 20)
  }
  if (search) globalThis.searchCatalog = async query => {
    const res = await search(query)
    const rows = res?.items || res?.tracks || res?.track || res?.data || res
    if (!Array.isArray(rows)) throw Error('Invalid search result')
    return rows.slice(0, 20)
  }
  if (resolve) handler = async ({ info: { musicInfo: r, type, entity } }) => {
    // 优先保留插件自己声明的档名。平台映射传来的规范档名只转换为插件声明过的别名。
    const aliases = { '128k': ['standard'], '320k': ['high'], flac: ['lossless'], flac24bit: ['hires', 'super'] }
    const choice = details.qualities.includes(type) ? type : aliases[type]?.find(q => details.qualities.includes(q))
    const value = await resolve(entity || providerTrack(format, identity, r), choice || type)
    if (value?.ok === false) throw Error('Cannot resolve track')
    if ([value, value?.data].some(x => x && (x.isTrial || x.isPreview || x.previewOnly ||
      x.freeTrialInfo || x.trialInfo || x.needLogin || x.needPay || x.isEncrypted || x.isDrm))) throw Error('Restricted media')
    const v = value?.data || value
    return typeof v === 'string' ? v : v?.url || v?.sources?.[0]?.url
  }
  sendMessage({ kind: 'extension', details })
  return true
}

// 只给同一平台提供该平台的编号。歌词、签名地址、账号和整条曲库记录不传给脚本。
function providerTrack(format, identity, r) {
  const key = identity.toLowerCase().replace(/^ceru\./, '').replace(/\.v\d+$/, '')
  const base = { title: r.name, artist: r.singer, album: r.albumName, duration: r.duration }
  const fields = {
    netease: { id: r.songId },
    qq: { mid: r.songmid, mediaMid: r.mediaMid, songid: r.songId },
    kuwo: { rid: r.songId },
    kugou: { hash: r.baseHash || r.hash, hash320: r.hash320, hashSq: r.hashSq, mixsongid: r.mixsongid },
    migu: { contentId: r.contentId, copyrightId: r.copyrightId, songId: r.miguSongId },
    qishui: { trackId: r.songId }
  }[key]
  if (!fields) throw Error('Unsupported platform')
  const id = fields.mid || fields.hash || fields.contentId || r.songId
  const data = { ...fields, albumId: r.albumId }
  const song = { ...base, id, platform: identity }
  if (format === 'MusicFree')
    return { ...song, id: key + '_' + id, _src: { [key]: data }, _srcOrder: [key] }
  if (format === 'Baka V2') return { ...song, type: 'music', providerData: data }
  return { ...song, providerId: identity, scope: 'provider', kind: 'track', data: { ...base, ...data } }
}
