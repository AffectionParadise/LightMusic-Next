import { BrowserWindow, dialog } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { z } from 'zod'
import { LxImportError } from '../../services/integrations/lx'
import {
  libraryLimit as limit,
  scriptLimit,
  sourceArchive,
  sourceJobs,
  type SourceFile as Input,
  type SourceJob as Job
} from '../../services/integrations/sourcePackages'
import { metadata, type Script } from './lxScript'

export function parseScript(bytes: Buffer, name: string) {
  if (bytes.length > scriptLimit) throw new LxImportError('size')
  const rawScript = new TextDecoder('utf8', { fatal: true }).decode(bytes)
  if (/^\s*</.test(rawScript)) throw new LxImportError('html')
  if (!rawScript.trim() || rawScript.includes('\0')) throw new LxImportError('format')
  const tag = (key: string) =>
    rawScript
      .slice(0, 4096)
      .match(new RegExp('@' + key + '[ \\t]+([^\\r\\n*]*)'))?.[1]
      .trim() || ''
  return metadata.parse({
    rawScript,
    name: (tag('name') || name).slice(0, 100),
    version: tag('version').slice(0, 40),
    author: tag('author')
      .replace(/^https?:\/\/(.+?)[/?#].*$/i, '$1')
      .slice(0, 100),
    description: tag('description').slice(0, 512),
    homepage: tag('homepage').slice(0, 512)
  })
}

// 备份仅含脚本文本与显示名，不信任其他用户提供文件中的能力声明和激活状态。
const backup = z.object({
  format: z.literal('LightMusic-LX-1'),
  scripts: z
    .array(
      z.object({
        name: z.string().max(100),
        text: z
          .string()
          .min(1)
          .max(scriptLimit + 1)
      })
    )
    .min(1)
    .max(256)
})
export const original = (x: Script) => (x.bom ? '\uFEFF' : '') + x.meta.rawScript

export async function pickScript(main: BrowserWindow): Promise<Job[]> {
  const { filePaths, canceled } = await dialog.showOpenDialog(main, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'LightMusic', extensions: ['js', 'json', 'zip'] }]
  })
  if (canceled) return []
  return filePaths.map((path) => ({
    label: basename(path),
    load: async () => {
      const info = await stat(path)
      if (!info.isFile() || !/\.(?:js|json|zip)$/i.test(path)) throw new LxImportError('format')
      if (info.size > (/\.js$/i.test(path) ? scriptLimit : limit)) throw new LxImportError('size')
      return [{ bytes: await readFile(path), name: basename(path) }]
    }
  }))
}

type Batch = { label: string; inputs?: Input[]; error?: unknown }
export async function* batches(jobs: Job[], signal: AbortSignal): AsyncGenerator<Batch> {
  let count = 0
  for (const job of jobs) {
    signal.throwIfAborted()
    try {
      const [file] = await job.load()
      if (/\.zip$/i.test(file.name) || file.bytes.subarray(0, 4).toString('hex') === '504b0304') {
        const inputs = sourceArchive(file.bytes)
        count += inputs.length
        if (count > 256) throw new LxImportError('size')
        yield { label: job.label, inputs }
      } else if (/\.json$/i.test(file.name) || /^\s*\{\s*"/.test(file.bytes.subarray(0, 100).toString())) {
        let doc: unknown
        try {
          doc = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(file.bytes))
        } catch {
          throw new LxImportError('format')
        }
        const copy = backup.safeParse(doc)
        if (copy.success) {
          count += copy.data.scripts.length
          if (count > 256) throw new LxImportError('size')
          yield { label: job.label, inputs: copy.data.scripts.map(x => ({ name: x.name, bytes: Buffer.from(x.text) })) }
          continue
        }
        const items = sourceJobs(doc, signal)
        count += items.length
        if (count > 256) throw new LxImportError('size')
        // 网络并发有界，校验和激活严格遵循清单顺序。
        for (let i = 0; i < items.length; i += 4) {
          signal.throwIfAborted()
          const chunk = items.slice(i, i + 4)
          const results = await Promise.allSettled(chunk.map(item => item.load()))
          for (const [j, item] of results.entries()) {
            const label = chunk[j].label
            yield item.status === 'fulfilled' ? { label, inputs: item.value } : { label, error: item.reason }
          }
        }
      } else {
        if (++count > 256) throw new LxImportError('size')
        yield { label: job.label, inputs: [file] }
      }
    } catch (error) {
      yield { label: job.label, error }
    }
  }
}
