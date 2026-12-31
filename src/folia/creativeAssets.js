import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'fflate'

// 减少动效时一行只画一帧，句首可能仍是上一句的离场画面。仅调整预览取帧，
// 选在本句前四成内，最多前移半秒。短句、重叠句和停顿不越过有效边界。
export function previewFrameTime(ctx, time) {
  if (!ctx.staticMode || !Number.isFinite(time)) return time
  const index = ctx.getLineIndex()
  const line = ctx.lines[index]
  if (!line || time < line.startTime) return time
  const end = Math.min(line.endTime, ctx.lines[index + 1]?.startTime ?? Infinity)
  const span = end - line.startTime
  if (!Number.isFinite(span) || span <= 0 || time >= end) return time
  return Math.max(time, line.startTime + Math.min(0.5, span * 0.4))
}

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

// 整个模组共用 1 MiB。仅压缩编辑器工程，保留旧操作台的明文数据，空间不足时不淘汰其他歌曲。
const maxProject = 8 * 1024 * 1024
export function storeProject(value) {
  if (value?.jizura !== 1) return value
  const bytes = strToU8(JSON.stringify(value))
  if (bytes.length > maxProject) throw Error('project-size')
  const data = gzipSync(bytes, { level: 2 }).toBase64()
  return data.length + 64 < bytes.length ? { pvGzip: data, size: bytes.length } : value
}

export function loadProject(value) {
  if (!value || value.jizura === 1 || !Object.hasOwn(value, 'pvGzip')) return value
  if (!Number.isSafeInteger(value.size) || value.size < 1 || value.size > maxProject) throw Error('project-size')
  const raw = Uint8Array.fromBase64(value.pvGzip)
  const bytes = gunzipSync(raw, { out: new Uint8Array(value.size + 1) })
  if (bytes.length !== value.size) throw Error('project-size')
  const project = JSON.parse(strFromU8(bytes))
  if (project?.jizura !== 1 || typeof project.lyrics !== 'string') throw Error('project-format')
  return project
}

// 播放质量始终跨曲。全局特效和全局导出分别控制自己的字段，歌词、锁定镜头与导出范围不参与。
const globalVisuals = ['extra', 'wa', 'typo', 'kinetic', 'horror', 'extra2', 'unify', 'typeset', 'themeId']
const globalOutput = ['aspect', 'res', 'fps', 'keyBg', 'centerFree', 'centerDir']

export function sharedChoices(project, lock) {
  const globalFx = project.globalFx !== false
  const prefs = { globalFx, lock }
  const keys = ['playRes', 'playFps', ...(lock ? globalOutput : []), ...(globalFx ? globalVisuals : [])]
  for (const key of keys) if (Object.hasOwn(project, key)) prefs[key] = project[key]
  return prefs
}

export function withChoices(project, prefs) {
  if (!prefs) return project
  const values = sharedChoices(prefs, prefs.lock !== false)
  delete values.lock
  return { ...project, ...values }
}

export function watchProject(storage, seed, update) {
  let revision = 0
  async function read() {
    const request = ++revision
    try {
      const [prefs, value] = await Promise.all([storage.get('pv:export'), storage.get(projectKey(seed))])
      if (request === revision) update(withChoices(loadProject(value), prefs))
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
  // 播放画质由视口读取。旧操作台记录里的歌词、时间轴和导出选项不能覆盖舞台提供的内容。
  const options = {}
  if (edits.jizura === 1) {
    // 整页工程允许独立修订文字和节拍，但不改曲库原词。导出范围、画幅和编码参数只用于编辑器。
    for (const k of ['title', 'artist', 'lang', 'mood', 'enabled', 'locks', 'themeId', 'fonts', 'timing',
      'timingOrder', 'wordColors', 'userFonts', 'lyrics']) {
      if (Object.hasOwn(edits, k)) options[k] = edits[k]
    }
  }
  for (const key of ['style', 'seed', 'unify', 'typeset', 'typo', 'kinetic', 'wa', 'horror', 'extra', 'extra2']) {
    if (Object.hasOwn(edits, key)) options[key] = edits[key]
  }
  return {
    ...project,
    ...options,
    fx: { ...project.fx, ...fx },
    // 完整编辑器分别控制文字底色和强调色。旧操作台只有一个开关，仍按原约定同时应用。
    colors: edits.jizura === 1 && colors ? colors
      : colors?.enabled ? { ...project.colors, ...colors, accentOn: true } : project.colors,
    overrides: { ...project.overrides, ...overrides }
  }
}
