import { rasterMime } from '../../shared/picture'
import { responseBytes as boundedBytes } from '../../services/media/remote'
import { net, nativeImage, BrowserWindow, dialog } from 'electron'
import { extname } from 'node:path'
import fs from 'node:fs'
import type { State } from '../../shared/model'

export async function saveImage(
  main: BrowserWindow,
  s: State,
  src: string,
  registered: (key: string) => boolean
) {
  const url = new URL(src)
  const key = decodeURIComponent(url.pathname.slice(1))
  if (!key || /[\/\\\0]/.test(key) || key === '.' || key === '..') return ''
  if (url.host === 'art' && !registered(key))
    return s.prefs.language === 'en' ? 'Image expired' : '图片已失效'
  // 与查看器共用全分辨率查找及原始尺寸回退。
  if (url.host === 'art') url.search = '?large'
  const response = await net.fetch(url.href, { signal: AbortSignal.timeout(15000) })
  const bytes = await boundedBytes(response, 32 * 1024 * 1024)
  // Electron 的 nativeImage 无法解码全部浏览器图片格式。保留动态图源，禁止从网址推断扩展名。
  const ext =
    /^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6)) && bytes.length >= 14
      ? 'gif'
      : rasterMime(bytes) === 'image/webp'
        ? 'webp'
        : /^ftyp(avi[fs])$/.test(bytes.toString('latin1', 4, 12))
          ? 'avif'
          : 'png'
  let output: Uint8Array = bytes
  if (ext === 'png') {
    const img = nativeImage.createFromBuffer(bytes)
    if (img.isEmpty() || img.getSize().height * img.getSize().width > 35000000) throw Error('image')
    output = img.toPNG()
  }
  const name = ext.toUpperCase()
  const result = await dialog.showSaveDialog(main, {
    defaultPath: 'LightMusic.' + ext,
    filters: [{ name, extensions: [ext] }]
  })
  if (result.canceled || !result.filePath) return ''
  if (extname(result.filePath).toLowerCase() !== '.' + ext)
    return s.prefs.language === 'en' ? 'Choose a ' + name + ' file' : '请选择 ' + name + ' 文件'
  await fs.promises.writeFile(result.filePath, output)
  return s.prefs.language === 'en' ? 'Image saved' : '图片已保存'
}
