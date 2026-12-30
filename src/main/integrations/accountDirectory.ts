import { z } from 'zod'
import { accountItemLimit, type AccountSource } from '../../shared/sourceAccounts'
import type { Local } from '../../shared/model'
import { withAccountReads } from '../../services/integrations/accountReads'
import type { AccountClient, ProviderAccount, Self } from '../../services/integrations/sourceAccount'
import type { AccountRows } from './accountRows'

type DirectorySession = AccountRows & { user?: Self; window: { client: AccountClient } }

// 私有列表不进公共实体缓存。读取限量快照，不分发行句柄、不移动账号页面或替换当前选择。
export async function readAccountDirectory(
  key: string,
  signal: AbortSignal,
  sessions: ReadonlyMap<AccountSource, DirectorySession>,
  { provider, installed }: {
    provider: (source: AccountSource) => ProviderAccount | undefined
    installed: (source: AccountSource) => boolean
  }
) {
  if (!z.uuid().safeParse(key).success) return
  for (const [source, entry] of sessions) {
    const item = entry.items.get(key)
    if (!item || !('playlist' in item) || !item.playlist || !item.origin) continue
    const api = provider(source)
    const user = entry.user
    if (!api || !user || !installed(source)) return
    const session = entry.window.client
    const lifetime = AbortSignal.any([session.signal, signal])
    const client: typeof session = {
      // 酷狗等来源用 client.signal 标识已验证会话。仅取消本次读取的请求，不改变会话身份。
      ...session,
      fetch: (url, init) => session.fetch(url, {
        ...init, signal: init.signal ? AbortSignal.any([lifetime, init.signal]) : lifetime
      })
    }
    const validate = () => {
      signal.throwIfAborted()
      if (session.signal.aborted || sessions.get(source) !== entry || entry.user?.id !== user.id ||
          entry.items.get(key) !== item || !installed(source)) throw Error('changed')
    }
    validate()
    const owner = await api.self(client)
    validate()
    if (owner?.id !== user.id) throw Error('expired')
    const parent = { feed: item.origin.feed, directory: item.directory }
    const songs: Local[] = []
    const pages = new Set<string>()
    let missing = 0
    for (let page = 1; page <= 500; page++) {
      const result = await withAccountReads(source, () => api.feed(client, user, 'playlist', page, item.playlist, parent), client)
      validate()
      if (result.items.length > 500) throw Error('Directory limit')
      const part = result.items.flatMap(row => 'song' in row && row.song.source === source ? [row.song] : [])
      const signature = JSON.stringify(part.map(track => track.id))
      if (part.length && pages.has(signature) && result.more) throw Error('Repeated directory page')
      pages.add(signature)
      songs.push(...part)
      missing += (result.missing ?? 0) + result.items.length - part.length
      if (songs.length > accountItemLimit) throw Error('Directory limit')
      if (!result.more) return { songs, missing, source, name: item.title }
      if (!part.length && !result.missing) throw Error('Empty directory page')
    }
    throw Error('Directory limit')
  }
}
