import { createHash } from 'node:crypto'
import { Unzip, UnzipInflate } from 'fflate'
import { z } from 'zod'
import { downloadLxScript, LxImportError, lxScriptUrl, lxMaxBytes } from './lx'

export const scriptLimit = 5 * lxMaxBytes
export const libraryLimit = 64 * lxMaxBytes
const archiveLimit = 16 * lxMaxBytes
const site = 'https://hebijunge.github.io/musicfree-plugins/'
const mygo = 'hebijunge/mygo-music-plugin'
const repository = 'https://raw.githubusercontent.com/' + mygo + '/master/'
const mygoLinks = new Set([
  mygo, 'https://github.com/' + mygo, 'mygo-music://install-plugin?repo=' + mygo
])
export type SourceFile = { name: string; bytes: Buffer; version?: string }
export type SourceJob = { label: string; load: () => Promise<SourceFile[]> }
const manifest = z.object({
  plugins: z.array(z.object({
    name: z.string().max(100).optional(),
    url: z.string().max(8192).optional(),
    file: z.string().max(200).optional(),
    id: z.string().max(150).optional(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    manifestVersion: z.number().optional()
  })).min(1).max(256)
})
const mygoManifest = z.object({
  id: z.literal('hebijunge-sources'), main: z.literal('index.js'),
  name: z.string().min(1).max(100), version: z.string().min(1).max(40),
  repository: z.literal('https://github.com/' + mygo)
})

// 仅将声库仓库的明确脚本路径还原到发布站点，其他订阅沿用原来的 HTTPS 地址。
export function sourceLocation(input: string) {
  const raw = input.trim().replace(/\\([:.])/g, '$1')
  if (mygoLinks.has(raw)) return repository + 'plugin.json'
  const url = lxScriptUrl(raw)
  const match = url.href.match(/^https:\/\/(?:[\w.-]+\/https:\/\/)?raw\.githubusercontent\.com\/hebijunge\/musicfree-plugins\/master\/((?:plugins|ceru-plugins|baka-plugins)\/(?:v3\/)?[\w.-]+\.js)$/i)
  return match ? site + match[1] : url.href
}

// 清单和脚本均为幂等的 GET。断线或临时网关故障只重试一次，取消和校验失败立即结束。
async function download(url: string, signal: AbortSignal, archive = false) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(archive ? 90000 : 30000)])
  const file = url.startsWith(repository) ? url.slice(repository.length) : ''
  const mirror = ['plugin.json', 'index.js'].includes(file)
    ? 'https://api.github.com/repos/' + mygo + '/contents/' + file + '?ref=master'
    : undefined
  for (let attempt = 0; ; attempt++) {
    deadline.throwIfAborted()
    const timer = AbortSignal.timeout(archive ? 45000 : mirror && !attempt ? 6000 : 15000)
    try {
      const link = attempt && mirror ? mirror : url
      return await downloadLxScript(link, AbortSignal.any([deadline, timer]), archive ? archiveLimit : scriptLimit)
    } catch (error) {
      const retry = timer.aborted || (error instanceof LxImportError
        ? error.code === 'download' && [502, 503, 504].includes(error.status || 0)
        : ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ERR_STREAM_PREMATURE_CLOSE'].includes((error as NodeJS.ErrnoException)?.code || ''))
      if (attempt || !retry || deadline.aborted) throw error
    }
  }
}

export function sourceJobs(value: unknown, signal: AbortSignal): SourceJob[] {
  const my = mygoManifest.safeParse(value)
  if (my.success) return [{
    label: my.data.name,
    load: async () => {
      const source = await download(repository + 'index.js', signal)
      return [{ ...source, name: 'MyGo · ' + my.data.name, version: my.data.version }]
    }
  }]
  const parsed = manifest.safeParse(value)
  if (!parsed.success) throw new LxImportError('subscription')
  return parsed.data.plugins.map((p, i) => ({
    label: p.name?.replace(/[\r\n]/g, '') || '#' + (i + 1),
    load: async () => {
      let raw = p.url
      if (!raw && p.file && /^ceru\.[\w.-]+$/.test(p.id || '') && /^(?:v3\/)?[\w-]+\.ceru\.js$/.test(p.file))
        raw = site + 'ceru-plugins/' + (p.manifestVersion === 3 && !p.file.startsWith('v3/') ? 'v3/' : '') + p.file
      if (!raw) throw new LxImportError('subscription')
      const url = sourceLocation(raw)
      const input = await download(url, signal)
      if (p.sha256 && createHash('sha256').update(input.bytes).digest('hex') !== p.sha256.toLowerCase())
        throw new LxImportError('checksum')
      if (!input.bytes.length || /\.json$/i.test(input.name) || /^\s*\{\s*"/.test(input.bytes.subarray(0, 64).toString()))
        throw new LxImportError('subscription')
      return [input]
    }
  }))
}

export async function sourceLink(raw: string, signal: AbortSignal) {
  const url = sourceLocation(raw)
  const zip = /\.zip$/i.test(new URL(url).pathname)
  return download(url, signal, zip)
}

// 离线包只读取内存中的脚本。不使用压缩包内的路径写盘，也不信任标注的展开大小。
export function sourceArchive(bytes: Buffer): SourceFile[] {
  if (bytes.length > archiveLimit) throw new LxImportError('size')
  const result: SourceFile[] = []
  let total = 0, count = 0
  const zip = new Unzip(file => {
    if (++count > 512) throw new LxImportError('size')
    if (!/\.js$/i.test(file.name)) return
    const parts = file.name.split('/')
    const name = parts.at(-1)!
    if (!name || file.name.length > 300 || parts.some(p => !p || p === '..' || /[\\:\0]/.test(p)))
      throw new LxImportError('format')
    if (result.length >= 256 || (file.originalSize ?? 0) > scriptLimit) throw new LxImportError('size')
    const chunks: Uint8Array[] = []
    let size = 0
    file.ondata = (error, chunk, final) => {
      if (error) throw new LxImportError('format')
      total += chunk.length
      size += chunk.length
      if (total > libraryLimit || size > scriptLimit) throw new LxImportError('size')
      chunks.push(chunk)
      if (final) result.push({ name, bytes: Buffer.concat(chunks) })
    }
    file.start()
  })
  zip.register(UnzipInflate)
  try {
    for (let i = 0; i < bytes.length; i += 4096)
      zip.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length)
  } catch (error) {
    if (error instanceof LxImportError) throw error
    throw new LxImportError('format')
  }
  if (!result.length || bytes.lastIndexOf(Buffer.from('504b0506', 'hex')) < 0)
    throw new LxImportError('format')
  return result
}
