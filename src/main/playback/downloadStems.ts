import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { files } from '../../services/analysis/mixCatalog'

const host = 'https://github.com/chthollyphile/folia-major/releases/download/models-v1/'
const assets = { 4: '650988943', 5: '650988936' }
const block = 2 * 1024 * 1024

// Folia 固定导出的是二进制权重包，不能当作 ONNX 图。公开 HF 镜像不一定提供该包，自定义镜像须明确指定。
export async function downloadStems(
  tmp: string,
  mirror: string | boolean,
  request: typeof fetch,
  cancel: AbortSignal,
  progress: (received: number) => void,
  index: 4 | 5 = 4
) {
  const [name, size, sha] = files[index]
  const releaseAsset = 'https://api.github.com/repos/chthollyphile/folia-major/releases/assets/' + assets[index]
  const url =
    typeof mirror === 'string' && !['https://hf-mirror.com', 'https://huggingface.co'].includes(mirror)
      ? mirror + '/HUAI4236/folia-models/resolve/main/' + name
      : host + name
  const official = url === host + name
  // 仅在当前任务内存中复用 GitHub 发行临时重定向，避免慢连接反复查询数十次。
  let location = url
  const stop = new AbortController()
  const signal = AbortSignal.any([stop.signal, cancel])
  const fd = await open(tmp, 'wx+')
  let written = 0
  const part = async (start: number) => {
    const end = Math.min(start + block, size) - 1
    let offset = start
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted()
      // 慢连接也可能稳定推进，仅限制空闲时长，不限制整文件或完整范围的传输用时。
      const idle = new AbortController()
      const timer = setTimeout(() => idle.abort(), 60000)
      let complete = false
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
      try {
        const endpoint = location
        const res = await request(endpoint, {
          signal: AbortSignal.any([idle.signal, signal]),
          credentials: 'omit',
          headers: { Range: 'bytes=' + offset + '-' + end, Accept: 'application/octet-stream' }
        })
        if (!res.body) throw Error('Model response')
        reader = res.body.getReader()
        if (res.url && new URL(res.url).protocol !== 'https:') throw Error('Model response')
        complete = offset === 0 && res.status === 200
        const last = complete ? size - 1 : end
        if (
          !complete &&
          (res.status !== 206 ||
            res.headers.get('content-range') !== 'bytes ' + offset + '-' + end + '/' + size)
        )
          throw Error('Model range')
        if (
          official &&
          res.url &&
          new URL(res.url).origin === 'https://release-assets.githubusercontent.com'
        )
          location = res.url
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          signal.throwIfAborted()
          timer.refresh()
          if (offset + value.length > last + 1) throw Error('Model length')
          let pos = 0
          while (pos < value.length) {
            const { bytesWritten } = await fd.write(value, pos, value.length - pos, offset)
            if (!bytesWritten) throw Error('Model write')
            pos += bytesWritten
            offset += bytesWritten
            written += bytesWritten
          }
          progress(written)
        }
        if (offset !== last + 1) throw Error('Model incomplete')
        return complete
      } catch (error) {
        await reader?.cancel().catch(() => {})
        if (signal.aborted || attempt >= 2 || offset > end) throw error
        if (official) location = attempt === 0 ? releaseAsset : url
        // 主机忽略 Range 时须从头重传。收到 206 时保留已验证边界，从下一字节续传。
        if (complete) {
          written -= offset - start
          offset = start
        }
      } finally {
        clearTimeout(timer)
      }
    }
  }
  try {
    // 仅当服务端确实支持 Range 时才并行读取。
    if (!(await part(0))) {
      let next = block
      const run = async () => {
        try {
          while (next < size) {
            const start = next
            next += block
            await part(start)
          }
        } catch (error) {
          stop.abort()
          throw error
        }
      }
      const results = await Promise.allSettled(Array.from({ length: 5 }, run))
      if (results.some((r) => r.status === 'rejected')) throw Error('Model transfer')
    }
    signal.throwIfAborted()
    const hash = createHash('sha256')
    for await (const chunk of fd.createReadStream({ start: 0, autoClose: false, signal }))
      hash.update(chunk)
    if (written !== size || hash.digest('hex') !== sha) throw Error('Model identity')
  } finally {
    await fd.close()
  }
}
