import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { files } from '../../services/mixCatalog'

const host = 'https://github.com/chthollyphile/folia-major/releases/download/models-v1/'
const assets = { 4: '650988943', 5: '650988936' }
const block = 2 * 1024 * 1024

// Folia's fixed export is a binary weight bundle, not an ONNX graph. The
// public HF mirrors don't consistently carry it. Keep custom mirrors explicit.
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
  // Reuse the temporary GitHub release redirect in memory for this job
  // only. Avoid making dozens of release lookups on slow connections.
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
      // A slow connection can still be making steady progress. Limit idle
      // time, not the time needed for an entire file or range.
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
        // A host which ignores Range must restart the whole stream. For
        // 206 responses retain verified bounds and resume at the next byte.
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
    // Only start parallel readers when the server actually honors Range.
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
