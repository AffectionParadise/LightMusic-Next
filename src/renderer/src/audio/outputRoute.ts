import type { Bridge } from '../../../shared/model'
import { sampleRates } from '../../../shared/output'
import { deviceRoute } from './deviceRoute'
import { onProcessorFailure } from './mixing'

// 输出路由独占采集节点和设备切换序号，媒体会话只提供正在播放的 PCM 标识。
export function outputRoute(
  api: Bridge,
  ctx: AudioContext,
  fade: AudioNode,
  ready: Promise<unknown>,
  activeToken: () => number | undefined
) {
  let route = 0
  let device = ''
  let tap: AudioWorkletNode | undefined
  const outputs = deviceRoute(api)
  function disconnectTap() {
    const current = tap
    if (!current) return
    tap = undefined
    current.port.onmessage = null
    // 关闭接收端不会让持续返回 true 的处理器退出。用独立消息结束它，暂停令牌仍可恢复。
    current.port.postMessage(null)
    current.port.close()
    current.disconnect()
    fade.disconnect(current)
  }
  const routeTo = async (target: string) => {
    const key = ++route
    device = target
    outputs.changing()
    // 返回浏览器后不再让无声采集节点占用渲染线程，下一次原生输出使用新端口。
    if (target !== 'native') disconnectTap()
    try {
      const output = ctx as AudioContext & { setSinkId: (s: string | { type: 'none' }) => Promise<void> }
      if (target === 'native') {
        if (!sampleRates.includes(ctx.sampleRate)) throw Error()
        await ready
        if (key !== route) return
        if (!tap) {
          const node = new AudioWorkletNode(ctx, 'light-tap', {
            channelCount: 2,
            channelCountMode: 'explicit',
            outputChannelCount: [2]
          })
          tap = node
          fade.connect(tap)
          tap.connect(ctx.destination)
          tap.port.onmessage = ({ data }) => {
            const token = activeToken()
            if (node === tap && device === 'native' && token !== undefined && data.token === token)
              api.pcm(token, ctx.sampleRate, data.bytes)
          }
          onProcessorFailure(tap, () => {
            if (tap !== node) return
            console.error('PCM processing failed')
            disconnectTap()
            if (device === 'native') outputs.failed(true)
          })
        }
        fade.disconnect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId({ type: 'none' }).catch(() => {})

        if (route === key) tap?.port.postMessage(activeToken() ?? -1)
      } else {
        fade.connect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId(target)
        else if (target) throw Error('Output routing unavailable')
        if (key === route) outputs.connected(target)
      }
    } catch (e) {
      if (key !== route) return
      console.error('Output failed', e instanceof Error ? e.name : 'invalid')
      if (target) outputs.failed(target === 'native')
    }
  }

  async function recover() {
    if (device === 'native' || !('setSinkId' in ctx)) return
    const output = ctx as AudioContext & { setSinkId: (s: string | { type: 'none' }) => Promise<void> }
    const key = route
    // Chromium 跳过已选设备的请求。将两次操作一起入队，确保后续路由优先。
    try {
      await Promise.all([output.setSinkId({ type: 'none' }), output.setSinkId(device)])
    } catch (error) {
      if (key !== route) return
      if (device) outputs.failed(false)
      throw error
    }
  }
  return {
    get version() { return route },
    update: outputs.update,
    recover,
    select(target: string, refresh: boolean) {
      if (target !== device) void routeTo(target)
      else if (target === 'native' && refresh) tap?.port.postMessage(activeToken() ?? -1)
    },
    dispose() {
      route++
      outputs.dispose()
      disconnectTap()
    }
  }
}
