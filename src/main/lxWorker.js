// This bootstrap and the imported file execute only in a sandboxed Chromium
// worker. Network callbacks are relayed through the bounded HTTP(S) client.
let handler
let counter = 0
const pending = new Map()
const EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' }
const sendMessage = globalThis.postMessage.bind(globalThis)
function from(data, encoding = 'utf8') {
  if (typeof data !== 'string') return new Uint8Array(data)
  if (encoding === 'base64') return Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  if (encoding === 'hex') return Uint8Array.from(data.match(/../g) || [], (v) => parseInt(v, 16))
  return new TextEncoder().encode(data)
}
function bufToString(input, encoding = 'utf8') {
  const bytes = new Uint8Array(input)
  if (encoding === 'hex') return Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')
  if (encoding === 'base64') return btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(''))
  return new TextDecoder().decode(bytes)
}
globalThis.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init') {
      globalThis.lx = {
        version: '2.0.0',
        env: 'desktop',
        EVENT_NAMES,
        currentScriptInfo: data.meta,
        utils: { buffer: { from, bufToString }, crypto: { md5: globalThis.md5 } },
        on(event, callback) {
          if (event === EVENT_NAMES.request) handler = callback
        },
        async send(event, info) {
          if (event === EVENT_NAMES.inited)
            queueMicrotask(() =>
              sendMessage({
                kind: 'ready',
                sources: info.sources,
                registered: typeof handler === 'function'
              })
            )
        },
        request(url, options, callback) {
          if (typeof options === 'function') {
            callback = options
            options = {}
          }
          const id = ++counter
          pending.set(id, callback)
          sendMessage({ kind: 'http', id, url, options: options || {} })
          return () => pending.delete(id)
        }
      }
      // Function scope keeps declarations in the script separate from the bridge.
      await new Function(data.meta.rawScript)()
    } else if (data.kind === 'reply') {
      const cb = pending.get(data.id)
      pending.delete(data.id)
      cb?.(data.error ? new Error('LX request failed') : null, data.response, data.response?.body)
    } else if (data.kind === 'resolve') {
      const url = await handler(data.query)
      sendMessage({ kind: 'url', url })
    }
  } catch {
    sendMessage({ kind: 'error' })
  }
}
globalThis.onunhandledrejection = () => sendMessage({ kind: 'error' })
