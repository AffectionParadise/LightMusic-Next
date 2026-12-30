// 字体文件可能大于模组键值桶。仅保存经过浏览器解码的单份字体，不保存原始路径或文件权限。
export function promptFont(change) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lightmusic-prompt-font', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('fonts')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('fonts', change === undefined ? 'readonly' : 'readwrite')
        const fonts = tx.objectStore('fonts')
        const request = change === undefined ? fonts.get('display')
          : change === null ? fonts.delete('display') : fonts.put(change, 'display')
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function decodePromptFont(file) {
  if (!file.size || file.size > 24 * 1024 * 1024 || !/\.(?:[ot]tf|woff2?)$/i.test(file.name))
    throw new Error('font-input')
  const buffer = await file.arrayBuffer()
  const family = 'PromptFont_' + crypto.randomUUID().replaceAll('-', '')
  await new FontFace(family, buffer).load()
  return { name: file.name, family, buffer }
}

// 通知只带范围。每个舞台按自己的曲目重新读取，不把歌词、字体或用户数据发给其他窗口。
export function notifyAsset(scope) {
  const channel = new BroadcastChannel('lightmusic-creative-assets')
  channel.postMessage(scope)
  channel.close()
}

export function watchAsset(scope, refresh) {
  const channel = new BroadcastChannel('lightmusic-creative-assets')
  channel.onmessage = ({ data }) => { if (data === scope) refresh() }
  return () => channel.close()
}

export function projectKey(seed) {
  return seed == null ? 'pv:demo' : 'pv:song:' + seed
}

export function watchProject(storage, seed, update) {
  let revision = 0
  async function read() {
    const request = ++revision
    try {
      const value = await storage.get(projectKey(seed))
      if (request === revision) update(value)
    } catch {
      // 读盘失败时仍可按上一次的编排播放。
    }
  }
  const stop = watchAsset('kinetic', read)
  void read()
  return () => { revision++; stop() }
}

export function composeProject(project, edits) {
  if (!edits) return project
  const { colors, overrides, fx } = edits
  // 播放画质由视口读取。即使旧存储里有歌词、时间轴或导出选项，也不能覆盖这次舞台提供的内容。
  const options = {}
  for (const key of ['style', 'seed', 'unify', 'typeset', 'typo', 'kinetic', 'wa', 'horror', 'extra', 'extra2']) {
    if (Object.hasOwn(edits, key)) options[key] = edits[key]
  }
  return {
    ...project,
    ...options,
    fx: { ...project.fx, ...fx },
    colors: colors?.enabled ? { ...project.colors, ...colors, accentOn: true } : project.colors,
    overrides: { ...project.overrides, ...overrides }
  }
}
