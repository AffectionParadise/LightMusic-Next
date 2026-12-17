import { dialog, BrowserWindow } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, stat, readdir, unlink } from 'node:fs/promises'
import { extensions, fontFaces, maxFont } from './fontFormats'
import type { FontItem } from '../../shared/fonts'

const run = promisify(execFile)
export async function installedFamilies() {
  const opts = { windowsHide: true, timeout: 18000, maxBuffer: 8 * 1024 * 1024 }
  if (process.platform === 'win32') {
    const binary = join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    )
    const script =
      '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName PresentationCore; [Windows.Media.Fonts]::SystemFontFamilies | ForEach-Object { $_.Source }'
    return (await run(binary, ['-NoProfile', '-NonInteractive', '-Command', script], opts)).stdout.split(
      /\r?\n/
    )
  }
  if (process.platform === 'darwin') {
    const script =
      'ObjC.import("AppKit"); ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies).join("\\n")'
    return (await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], opts)).stdout.split('\n')
  }
  return (await run('fc-list', ['-f', '%{family[0]}\\n'], opts)).stdout.split('\n')
}
const store = (profile: string) => join(profile, 'imported-fonts')
export const fontPath = (profile: string, id: string) => join(store(profile), id + '.font')
export async function fontList(profile: string) {
  const items: FontItem[] = []
  const dir = store(profile)
  await mkdir(dir, { recursive: true })
  for (const file of await readdir(dir)) {
    if (!/^[0-9a-f]{64}\.json$/.test(file)) continue
    try {
      const id = file.slice(0, 64)
      const name = JSON.parse(await readFile(join(dir, file), 'utf8'))
      if (typeof name === 'string' && (await stat(fontPath(profile, id))).isFile())
        items.push({ name: name.slice(0, 240), key: 'file:' + id })
    } catch {
      /* An interrupted import must not hide the rest of the library. */
    }
  }
  return items.sort((a, b) => a.name.localeCompare(b.name))
}
export async function removeFont(profile: string, id: string) {
  for (const file of [fontPath(profile, id), join(store(profile), id + '.json')]) {
    await unlink(file).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e
    })
  }
}
let importing = false
export async function importFonts(main: BrowserWindow, profile: string, en: boolean) {
  if (importing) throw Error('Busy')
  importing = true
  const errors: string[] = []
  let count = 0
  let check: BrowserWindow | undefined
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(main, {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: en ? 'Fonts' : '字体文件', extensions },
        { name: en ? 'All files' : '所有文件', extensions: ['*'] }
      ]
    })
    if (canceled || !filePaths.length) return { errors, count }
    await mkdir(store(profile), { recursive: true })
    check = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true }
    })
    await check.loadURL('data:text/html,<meta charset=utf-8>')
    for (const path of filePaths) {
      const title = basename(path)
      try {
        const info = await stat(path)
        if (!info.isFile() || info.size > maxFont) throw Error('size')
        for await (const { bytes, name } of fontFaces(await readFile(path), title)) {
          const id = createHash('sha256').update(bytes).digest('hex')
          const target = fontPath(profile, id)
          const fresh = await writeFile(target, bytes, { flag: 'wx', mode: 0o600 })
            .then(() => true)
            .catch((e: NodeJS.ErrnoException) => {
              if (e.code === 'EEXIST') return false
              throw e
            })
          try {
            // Chromium validates decompression, tables and glyph data before registration.
            await check.webContents.executeJavaScript(
              `new FontFace('LM Probe','url(light://font/${id})').load().then(()=>true)`
            )
            if (fresh || !(await stat(join(store(profile), id + '.json')).catch(() => null)))
              await writeFile(
                join(store(profile), id + '.json'),
                JSON.stringify(name ? name + ' · ' + title : title)
              )
            count++
          } catch {
            if (fresh) await unlink(target).catch(() => {})
            errors.push((name || title) + (en ? ' · Cannot render this face' : ' · 字体无法渲染'))
          }
        }
      } catch (e) {
        const code = e instanceof Error ? e.message : ''
        errors.push(
          title +
            ' · ' +
            (code === 'FontForge'
              ? en
                ? 'Requires a local FontForge installation'
                : '此格式需本机安装 FontForge'
              : code === 'size'
                ? en
                  ? 'Invalid size (96 MiB max)'
                  : '文件大小无效，最大 96 MiB'
                : en
                  ? 'Unsupported or damaged font'
                  : '格式不受支持或文件损坏')
        )
      }
    }
    return { errors, count }
  } finally {
    if (check && !check.isDestroyed()) check.destroy()
    importing = false
  }
}
