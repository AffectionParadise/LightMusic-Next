// 与 LX 共用不透明源的工作线程。只暴露消息桥，不转交宿主 require、文件、账号或 Cookie。
globalThis.registerSource = async function registerSource(raw, lx) {
  const module = { exports: {} }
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
        resolve({ data, body: data, status: res.statusCode, statusCode: res.statusCode, headers: res.headers || {} })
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
  const libs = new Map([
    ['axios', client()], ['qs', { stringify: value => new URLSearchParams(value).toString() }],
    ['he', { decode: text => String(text).replaceAll('&amp;', '&').replaceAll('&quot;', '"') }],
    ['@ceru/crypto', { md5: lx.utils.crypto.md5 }],
    ['crypto-js', { MD5: lx.utils.crypto.md5 }], ['cheerio', {}], ['big-integer', BigInt]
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
  const entry = await new Function('module', 'exports', 'require', body +
    '\n;return typeof stream === "function" && typeof search === "function" ? {stream,search} : undefined')(
    module, module.exports, dependency
  )
  const p = module.exports?.default || module.exports
  const m = p?.manifest
  let format, identity, resolve, search, meta, qualities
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
    search = tracks.search
    if (typeof tracks.resolve === 'function') resolve = (song, q) => tracks.resolve(song, q, {})
  } else if (m?.apiVersion === 2 && m.kind === 'provider' && p.handlers) {
    meta = m
    format = 'Baka V2'
    identity = m.sourceId
    qualities = m.supportedQualities
    search = p.handlers.search
    if (typeof p.handlers.media?.resolve === 'function')
      resolve = (song, quality) => p.handlers.media.resolve({ track: song, resource: song, quality }, { http: client() })
  } else if (p?.platform && (typeof p.search === 'function' || typeof p.getMediaSource === 'function')) {
    meta = p
    format = 'MusicFree'
    identity = p.platform
    qualities = p.supportedQualities
    search = p.search
    if (typeof p.getMediaSource === 'function') resolve = (song, q) => p.getMediaSource(song, q)
  } else if (typeof entry?.stream === 'function' && typeof entry.search === 'function') {
    meta = { name: 'MyGo Music', author: '', description: '' }
    format = 'MyGo'
    identity = 'mygo'
    search = entry.search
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
  if (resolve) handler = async ({ info: { musicInfo: r, type } }) => {
    const id = r.source === 'tx' ? r.songmid : r.songId
    const song = { ...r, id, title: r.name, artist: r.singer, album: r.albumName, platform: identity }
    const q = { '128k': 'standard', '320k': 'high', flac: 'lossless', flac24bit: 'super' }[type]
    const v = await resolve(song, details.qualities.includes(q) ? q : type)
    return typeof v === 'string' ? v : v?.url || v?.data?.url || v?.sources?.[0]?.url
  }
  sendMessage({ kind: 'extension', details })
  return true
}
