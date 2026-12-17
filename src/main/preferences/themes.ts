import { dialog, nativeImage } from 'electron'
import { zipSync, unzipSync } from 'fflate'
import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { stat, readFile, writeFile, mkdir } from 'node:fs/promises'
import { readTheme, writeTheme, type Theme } from '../../core/theme'
import catalog from '../../shared/catalog.json'
export async function loadTheme(dir: string) {
  const { filePaths } = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'LightMusic', extensions: ['lmt'] }]
  })
  const file = filePaths[0]
  if (!file) return
  if ((await stat(file)).size > 34 * 1024 * 1024) throw Error()
  return storeTheme(dir, await readFile(file))
}
async function storeTheme(dir: string, bytes: Uint8Array) {
  const { theme, image } = readTheme(bytes, crypto.randomUUID())
  if (image) {
    const picture = nativeImage.createFromBuffer(Buffer.from(image))
    if (picture.isEmpty()) throw Error()
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, theme.image), picture.toPNG(), { flag: 'wx' })
  }
  return theme
}
export async function loadThemeFolders(dir: string) {
  const pick = await dialog.showOpenDialog({ properties: ['openDirectory'] })
  const root = pick.filePaths[0]
  if (!root || (await lstat(root)).isSymbolicLink()) return
  const files = await readdir(root, { withFileTypes: true })
  const dirs = files.some((x) => x.name === 'theme.json')
    ? [root]
    : files
        .filter((x) => x.isDirectory() && /^custom-[0-9a-f-]{36}$/.test(x.name))
        .map((x) => join(root, x.name))
  if (!dirs.length) return { themes: [], skipped: 0 }
  const themes: Theme[] = []
  let skipped = Math.max(0, dirs.length - 100)
  for (const folder of dirs.slice(0, 100)) {
    try {
      const data: Record<string, Uint8Array> = {}
      for (const name of ['theme.json', 'background.png']) {
        const path = join(folder, name)
        const info = await lstat(path).catch(() => null)
        if (!info && name === 'background.png') continue
        if (!info?.isFile() || info.size > (name === 'theme.json' ? 65536 : 32 * 1024 * 1024)) throw Error()
        data[name] = await readFile(path)
      }
      themes.push(await storeTheme(dir, zipSync(data, { level: 0 })))
    } catch {
      skipped++
    }
  }
  return { themes, skipped }
}
export async function saveTheme(root: string, dir: string, theme: Theme, folder = false) {
  const id = 'custom-' + crypto.randomUUID()
  let path = ''
  if (folder) {
    const pick = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    if (!pick.filePaths.length) return
    path = join(pick.filePaths[0], id)
  } else {
    const save = await dialog.showSaveDialog({
      defaultPath: 'LightMusic.lmt',
      filters: [{ name: 'LightMusic', extensions: ['lmt'] }]
    })
    if (!save.filePath) return
    path = save.filePath
  }
  const builtin = catalog.themes.some((x) => x.image === theme.image)
  if (theme.image && !builtin && !/^[a-f0-9-]{36}\.png$/.test(theme.image)) throw Error()
  const image = theme.image
    ? nativeImage.createFromPath(join(builtin ? join(root, 'theme/images') : dir, theme.image))
    : undefined
  if (image?.isEmpty()) throw Error()
  const bytes = writeTheme({ ...theme, id }, image?.toPNG())
  if (!folder) return writeFile(path, bytes)
  await mkdir(path)
  const files = unzipSync(bytes)
  for (const key of ['background.png', 'theme.json'])
    if (files[key]) await writeFile(join(path, key), files[key], { flag: 'wx' })
}
