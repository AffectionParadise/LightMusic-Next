// 仅限 light://folia。每个存储桶独占一行，确保预览、
// 播放器和桌面窗口跨窗口检查容量和更新的原子性，不授权读取宿主文件。
type Bucket = 'data' | 'cache'
type Items = Map<string, unknown>
const encoder = new TextEncoder()
const limit = 1024 * 1024
const bytes = (value?: string) => value ? encoder.encode(value).length : 0

function key(name: string) {
  if (typeof name !== 'string' || !name || name.length > 256) throw new TypeError('storage-key')
  return name
}

function access<T>(scope: string, edit: boolean, action: (items: Items, size: number) => T) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('folium-local', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('mods')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('mods', edit ? 'readwrite' : 'readonly')
        const group = tx.objectStore('mods')
        const read = group.get(scope)
        let value: T
        tx.oncomplete = () => resolve(value)
        tx.onabort = () => reject(tx.error ?? new Error('storage-aborted'))
        read.onsuccess = () => {
          try {
            const items: Items = new Map(read.result ? JSON.parse(read.result) : [])
            value = action(items, bytes(read.result))
            if (!edit) return
            if (!items.size) return void group.delete(scope)
            const json = JSON.stringify([...items])
            if (bytes(json) > limit) throw new RangeError('storage-quota')
            group.put(json, scope)
          } catch (error) {
            tx.abort()
            reject(error)
          }
        }
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export function modStorage(id: string, allowed: boolean) {
  function bucket(name: Bucket) {
    const apply = <T>(edit: boolean, action: (items: Items, size: number) => T) => allowed
      ? access(id + ':' + name, edit, action)
      : Promise.reject(new Error('filesystem.data denied'))
    const api = Object.freeze({
      get: (k: string) => apply(false, items => items.get(key(k))),
      has: (k: string) => apply(false, items => items.has(key(k))),
      keys: () => apply(false, items => [...items.keys()]),
      async set(k: string, value: unknown) {
        const json = JSON.stringify(value)
        if (json === undefined) throw new TypeError('storage-value')
        if (bytes(json) > limit) throw new RangeError('storage-quota')
        return apply(true, items => { items.set(key(k), JSON.parse(json)) })
      },
      delete: (k: string) => apply(true, items => { items.delete(key(k)) })
    })
    // 编辑器的工程与共用偏好必须同时通过容量检查。批量更新仅供本机检查器调用，不扩展模组的公开接口。
    async function setBatch(entries: [string, unknown][]) {
      const changes = entries.map(([name, value]) => [key(name), JSON.stringify(value)] as const)
      if (changes.some(([, json]) => json === undefined || bytes(json) > limit)) throw new RangeError('storage-quota')
      await apply(true, items => {
        for (const [name, json] of changes) items.set(name, JSON.parse(json))
      })
    }
    return { api, setBatch, size: () => apply(false, (_, size) => size), clear: () => apply(true, items => items.clear()) }
  }
  return { data: bucket('data'), cache: bucket('cache') }
}
