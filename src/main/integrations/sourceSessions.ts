import { requireVault } from '../vault'
import { safeStorage } from 'electron'
import { officialAccountSources } from '../../shared/sourceAccounts'
import { randomUUID } from 'node:crypto'
import { existsSync, renameSync, unlinkSync } from 'node:fs'
import { lstat, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { bindKugou, kugouSession } from '../../services/integrations/kgSession'
import { qqProfileKey } from '../../services/integrations/qqAccount'
import type { AccountSource } from '../../shared/sourceAccounts'
import type { PlatformWindow } from './platformWindow'

const limit = 512 * 1024
const cookie = z.object({
  name: z.string().max(4096),
  value: z.string().max(4096),
  domain: z
    .string()
    .regex(/^\.?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i)
    .max(254),
  hostOnly: z.boolean(),
  path: z.string().startsWith('/').max(4096),
  secure: z.boolean(),
  httpOnly: z.boolean(),
  sameSite: z.enum(['unspecified', 'no_restriction', 'lax', 'strict']),
  expirationDate: z.number().positive().optional()
})
const kugou = z.object({
  mid: z.string().regex(/^[a-f0-9]{32}$/),
  dfid: z
    .string()
    .regex(/^(?:-|[-_a-zA-Z0-9]{4,128})$/)
    .optional(),
  userid: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .refine((id) => Number.isSafeInteger(Number(id))),
  token: z.string().min(1).max(512),
  name: z.string().min(1).max(80)
})
const record = z.strictObject({
  version: z.literal(1),
  source: z.enum(['NC', 'QQ', 'QS', 'KG', 'BI', 'XM', ...officialAccountSources]),
  owner: z.string().max(165),
  cookies: z.array(cookie).max(256),
  refreshToken: z.string().min(1).max(4096).optional(),
  kugou: kugou.optional()
}).refine(({ source, owner }) =>
  /^[1-9]\d{0,23}$/.test(owner) ||
  (source === 'DB' && /^DB:[\w-]{1,100}$/.test(owner)) ||
  (source === 'QQ' && owner.startsWith('QQ:') && !!qqProfileKey(owner.slice(3)))
)
function hostFor(row: z.infer<typeof cookie>, hosts: string[]) {
  if (row.expirationDate != null && row.expirationDate <= Date.now() / 1000) return
  const domain = row.domain.replace(/^\./, '')
  return hosts.find((host) => host === domain || (!row.hostOnly && host.endsWith('.' + domain)))
}
// 资料目录为每个已验证来源保存一条系统加密记录，不含头像、播放权限、二维码验证、页面存储或个人列表。
export class SourceSessions {
  constructor(private readonly profile: string) {}
  async available() {
    try {
      await requireVault()
      return true
    } catch {
      return false
    }
  }
  private file(source: AccountSource) {
    return join(this.profile, 'source-session-' + source + '.bin')
  }
  has(source: AccountSource) {
    return existsSync(this.file(source))
  }
  forget(source: AccountSource) {
    try {
      unlinkSync(this.file(source))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw Error('vault')
    }
  }
  async save(source: AccountSource, window: PlatformWindow, owner: string) {
    const { client, jar } = window
    await requireVault()
    if (jar) jar.dirty = false
    const cookies: z.infer<typeof cookie>[] = []
    if (source !== 'KG' && jar) {
      for (const row of await jar.cookies.get({})) {
        const parsed = cookie.safeParse(row)
        if (parsed.success && hostFor(parsed.data, jar.hosts)) cookies.push(parsed.data)
      }
    }
    const data = record.parse({
      version: 1,
      source,
      owner,
      cookies,
      refreshToken: source === 'BI' ? await client.getRefreshToken?.() : undefined,
      kugou: source === 'KG' ? kugouSession(client) : undefined
    })
    if (data.kugou ? data.kugou.userid !== owner : !cookies.length) throw Error('vault')
    const json = JSON.stringify(data)
    if (Buffer.byteLength(json) > limit) throw Error('vault')
    const encrypted = await safeStorage.encryptStringAsync(json)
    if (encrypted.length > limit) throw Error('vault')
    const file = this.file(source)
    const tmp = file + '.' + randomUUID()
    try {
      await writeFile(tmp, encrypted, { flag: 'wx', mode: 0o600 })
      // 断开可打断加密或写入。最终检查和提交须在同一轮事件循环完成，避免恢复已断开的登录。
      client.signal.throwIfAborted()
      renameSync(tmp, file)
    } finally {
      await unlink(tmp).catch(() => {})
    }
  }
  async restore(source: AccountSource, window: PlatformWindow) {
    await requireVault()
    const file = this.file(source)
    const info = await lstat(file)
    if (!info.isFile() || !info.size || info.size > limit) throw Error('expired')
    const { result } = await safeStorage.decryptStringAsync(await readFile(file))
    let data: z.infer<typeof record>
    try {
      data = record.parse(JSON.parse(result))
    } catch {
      throw Error('expired')
    }
    const { client, jar } = window
    client.signal.throwIfAborted()
    if (data.source !== source) throw Error('expired')
    if (source === 'KG') {
      if (data.kugou?.userid !== data.owner) throw Error('expired')
      bindKugou(client, data.kugou)
    } else {
      if (!jar || data.kugou) throw Error('expired')
      let count = 0
      for (const row of data.cookies) {
        const host = hostFor(row, jar.hosts)
        if (!host) continue
        const { domain, hostOnly, ...attrs } = row
        client.signal.throwIfAborted()
        await jar.cookies.set({
          ...attrs,
          url: 'https://' + host + '/',
          domain: hostOnly ? undefined : domain
        })
        count++
      }
      if (!count) throw Error('expired')
    }
    if (source === 'BI') await client.setRefreshToken?.(data.refreshToken)
    return data.owner
  }
}
