import { AsyncLocalStorage } from 'node:async_hooks'
import { channel } from 'node:diagnostics_channel'

// 开发首屏会产生上千条本机调试消息。逐条异步解压会排在页面和时钟回执前面。
// 只在启动当前测试应用时协商无压缩的回环连接，保留所有网络、控制台和调试事件。
export async function launchDebugApplication(launch, onRequestStart) {
  const scope = new AsyncLocalStorage()
  const created = channel('http.client.request.created')
  const started = channel('http.client.request.start')
  const connect = ({ request }) => {
    if (!scope.getStore() || request.method !== 'GET' || request.headersSent ||
        request.host !== '127.0.0.1' || !/^\/devtools\/browser\/[a-f\d-]+$/i.test(request.path) ||
        String(request.getHeader('upgrade')).toLowerCase() !== 'websocket') return
    const offered = request.getHeader('sec-websocket-extensions')
    if (typeof offered === 'string' && /^permessage-deflate(?:;[^,]*)?$/i.test(offered))
      request.removeHeader('sec-websocket-extensions')
  }
  // 改协商头必须早于发送，观察升级则须等驱动已安装自己的处理器。两步都只属于本次启动。
  const observe = ({ request }) => {
    if (scope.getStore()) onRequestStart(request)
  }
  created.subscribe(connect)
  if (onRequestStart) started.subscribe(observe)
  try {
    return await scope.run(true, launch)
  } finally {
    if (onRequestStart) started.unsubscribe(observe)
    created.unsubscribe(connect)
    scope.disable()
  }
}
