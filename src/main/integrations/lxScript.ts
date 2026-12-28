import { z } from 'zod'
import { scriptLimit } from '../../services/integrations/sourcePackages'

export const extension = z.object({
  format: z.enum(['MusicFree', 'Ceru v2', 'Ceru v3', 'Baka V2', 'MyGo']),
  identity: z.string().min(1).max(150), name: z.string().min(1).max(100),
  version: z.string().max(40), author: z.string().max(100), description: z.string().max(512),
  search: z.boolean(), resolver: z.boolean(), qualities: z.array(z.string().max(32)).max(20)
}).refine(v => v.search || v.resolver)

export function mappedProviders(v: z.infer<typeof extension>) {
  // 仅用注册的平台键映射，标题和文件名都不参与播放路由。
  const ids: Record<string, string> = {
    netease: 'wy', qq: 'tx', kugou: 'kg', kuwo: 'kw', migu: 'mg', qishui: 'qs'
  }
  const key = v.identity.toLowerCase().replace(/^ceru\./, '').replace(/\.v\d+$/, '')
  // MyGo 等聚合插件使用自己的曲目编号，不能从内置平台编号推断。
  const names = Object.hasOwn(ids, key) ? [ids[key]] : []
  if (!v.resolver || !names.length) return {}
  const aliases: Record<string, string> = {
    standard: '128k', high: '320k', lossless: 'flac', super: 'flac24bit', hires: 'flac24bit'
  }
  const tiers = new Set(v.qualities.map(q => aliases[q] || q))
  const levels = ['128k', '320k', 'flac', 'flac24bit'].filter(q => tiers.has(q))
  return Object.fromEntries(names.map(n => [n, levels.length ? levels : ['128k']]))
}

export const metadata = z.object({
  name: z.string().min(1).max(100),
  version: z.string().max(40),
  author: z.string().max(100),
  description: z.string().max(512),
  homepage: z.string().max(512),
  rawScript: z.string().min(1).max(scriptLimit),
  extension: extension.optional()
})
export const stored = z.object({
  meta: metadata,
  bom: z.boolean().optional(),
  sources: z.record(z.string(), z.array(z.string())),
  enabled: z.boolean()
})
export type Script = z.infer<typeof stored>
