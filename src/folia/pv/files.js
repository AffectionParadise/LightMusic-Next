import { pvChunk } from '../../shared/pvEditor'
import { movieSampleRate } from '../../shared/lyricMovie'

export function trackFile(samples, name) {
  const raw = new ArrayBuffer(44)
  const head = new DataView(raw)
  const channels = 2
  const stride = channels * 2
  head.setUint32(0, 0x52494646)
  head.setUint32(4, samples.byteLength + 36, true)
  head.setUint32(8, 0x57415645)
  head.setUint32(12, 0x666d7420)
  head.setUint32(16, 16, true)
  head.setUint16(20, 1, true)
  head.setUint16(22, channels, true)
  head.setUint32(24, movieSampleRate, true)
  head.setUint32(28, movieSampleRate * stride, true)
  head.setUint16(32, stride, true)
  head.setUint16(34, 16, true)
  head.setUint32(36, 0x64617461)
  head.setUint32(40, samples.byteLength, true)
  return new File([raw, samples], name + '.wav', { type: 'audio/wav' })
}

// 文件里只接受工程数据。拒绝误选的 AE 计划和异常时长，在替换当前编辑内容前完成校验。
export async function readProject(file) {
  if (file.size > 8 * 1024 * 1024) throw Error('project-size')
  const project = JSON.parse((await file.text()).replace(/^\uFEFF/, ''), (key, value) => {
    if (['__proto__', 'prototype', 'constructor'].includes(key) ||
      (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 0xffffffff)))
      throw Error('project-value')
    return value
  })
  if (typeof project?.lyrics !== 'string' || project.lyrics.length > 500000 ||
    project.lyrics.split('\n').length > 10000 || project.version > 1 ||
    (project.res != null && ![720, 1080, 1440, 2160].includes(project.res)) ||
    (project.fps != null && ![24, 30, 60].includes(project.fps))) throw Error('project-format')
  for (const key of ['timing', 'enabled', 'overrides', 'fx', 'fonts', 'locks', 'colors'])
    if (project[key] != null && (typeof project[key] !== 'object' || Array.isArray(project[key]))) throw Error('project-format')
  for (const key of ['title', 'artist', 'style'])
    if (project[key] != null && typeof project[key] !== 'string') throw Error('project-field')
  return project
}

export function requests(port) {
  const waiting = new Map()
  let sequence = 0
  port.addEventListener('message', ({ data }) => {
    const resolve = waiting.get(data?.id)
    if (!resolve) return
    waiting.delete(data.id)
    resolve(data.result)
  })
  port.start()
  return request => new Promise(resolve => {
    const id = ++sequence
    waiting.set(id, resolve)
    port.postMessage({ id, request })
  })
}

export async function saveTarget(request, name, quick = false) {
  const token = crypto.randomUUID()
  const format = name.split('.').at(-1).toLowerCase()
  const choice = await request({ type: 'begin', token, name: name.slice(0, 180), format, quick })
  if (choice.status === 'cancel') return
  const check = result => {
    if (result.status !== 'ok') throw Error(document.documentElement.lang === 'en'
      ? 'Unable to write the file. Check the location and available space.' : '无法写入文件，请检查位置和可用空间')
    return result
  }
  check(choice)
  let pending = Promise.resolve()
  const writer = {
    name,
    async write(bytes, offset) {
      for (let n = 0; n < bytes.length; n += pvChunk)
        check(await request({ type: 'write', token, offset: offset + n, bytes: bytes.slice(n, n + pvChunk) }))
    },
    push(data, offset) {
      const copy = data.slice()
      pending = pending.then(() => writer.write(copy, offset))
      // 封装器的同步回调只能排队。错误在下一帧或最终关闭时交给编码器。
      pending.catch(() => {})
    },
    drain: () => pending,
    async seek() { await pending },
    async truncate() {
      await pending
      check(await request({ type: 'reset', token }))
    },
    async close(signal) {
      await pending
      signal?.throwIfAborted()
      writer.name = check(await request({ type: 'finish', token })).name
    },
    async abort() {
      await pending.catch(() => {})
      await request({ type: 'cancel', token })
    }
  }
  return writer
}

export async function saveFile(request, name, value, signal) {
  const file = await saveTarget(request, name)
  if (!file) return
  try {
    const blob = value instanceof Blob ? value : new Blob([value])
    for (let i = 0; i < blob.size; i += pvChunk) {
      signal?.throwIfAborted()
      await file.write(new Uint8Array(await blob.slice(i, i + pvChunk).arrayBuffer()), i)
    }
    await file.close(signal)
    return file.name
  } catch (error) {
    await file.abort()
    throw error
  }
}
