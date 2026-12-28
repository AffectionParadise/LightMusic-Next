import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { gpuChoices } from '../../shared/graphics'

// Chromium 在构造 Library 前选择适配器。仅在资料目录旁镜像此设置，避免两次解析整个曲库。
const switches = { 'high-performance': 'force_high_performance_gpu', 'low-power': 'force_low_power_gpu' }
// 诊断数据、驱动详情和非活动适配器留在主进程，已存功耗档位不能证明当前使用的显卡。
export function activeAdapter(info: unknown) {
  const devices = (info as { gpuDevice?: unknown })?.gpuDevice
  if (!Array.isArray(devices)) return ''
  const device = devices.find(entry => entry?.active === true)
  if (!device) return ''
  const name = device.deviceString
  if (typeof name === 'string' && name.trim() && name.length <= 160 && !/[\x00-\x1f\\/]/.test(name))
    return name.trim()
  const ids: unknown[] = [device.vendorId, device.deviceId]
  if (!ids.every((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffff))
    return ''
  return ids.map(v => '0x' + v.toString(16).padStart(4,'0')).join(' · ')
}

// Windows 完整查询可能阻塞渲染。按需查询，在 GPU 进程退出前复用进行中或已成功的读取。
export function adapterReader(read: () => Promise<unknown>) {
  let pending: Promise<string> | undefined
  return {
    invalidate() { pending = undefined },
    get() {
      if (pending) return pending
      const result = Promise.resolve().then(read).then(activeAdapter).catch(() => '')
      pending = result
      void result.then(name => {
        if (!name && pending === result) pending = undefined
      })
      return result
    }
  }
}

export function gpuStartup(
  dir: string,
  command: Pick<Electron.CommandLine, 'hasSwitch' | 'appendSwitch'>,
  platform = process.platform
) {
  const file = join(dir, 'render-gpu')
  let stored = 'auto'
  if (platform === 'win32') {
    try {
      const value = readFileSync(file, 'utf8').trim()
      if (gpuChoices.includes(value)) stored = value
    } catch {
      /* 新资料或启动缓存不可用。 */
    }
  }
  const explicit = Object.entries(switches).find(([, name]) => command.hasSwitch(name))
  const active = platform !== 'win32' ? 'auto' : (explicit?.[0] ?? stored)
  if (!explicit && (active === 'high-performance' || active === 'low-power'))
    command.appendSwitch(switches[active])
  return {
    active,
    override: platform === 'win32' && !!explicit,
    sync(value: string) {
      if (platform !== 'win32' || stored === value || !gpuChoices.includes(value) || !existsSync(dir))
        return
      try {
        writeFileSync(file + '.new', value)
        renameSync(file + '.new', file)
        stored = value
      } catch {
        return false
      }
    }
  }
}
