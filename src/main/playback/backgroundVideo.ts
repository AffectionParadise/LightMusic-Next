import { randomUUID } from 'node:crypto'
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join } from 'node:path'

export const videoFormats = ['mp4', 'm4v', 'webm', 'mov']
type FileIdentity = { path: string; size: number; mtime: number }
async function identify(path: string): Promise<FileIdentity | undefined> {
  if (
    typeof path !== 'string' ||
    !isAbsolute(path) ||
    /^[\\/]{2}/.test(path) ||
    !videoFormats.includes(extname(path).slice(1).toLowerCase())
  )
    return
  const stat = await lstat(path).catch(() => undefined)
  if (stat?.isFile() && stat.size > 0) return { path, size: stat.size, mtime: stat.mtimeMs }
}

// Only the main process sees file paths. The volatile capability is replaced
// on each choice, and a changed or missing file must be selected again.
export class BackgroundVideo {
  private selected?: FileIdentity
  private id = ''
  private getDisplay() {
    return this.selected && { id: this.id, name: basename(this.selected.path) }
  }
  async restore(profile: string) {
    try {
      const file = join(profile, 'background-video.json')
      const stat = await lstat(file)
      if (!stat.isFile() || stat.size > 16384) return
      const raw = JSON.parse(await readFile(file, 'utf8')) as FileIdentity
      const found = await identify(raw.path)
      if (!found || found.size !== raw.size || found.mtime !== raw.mtime) return { id: '', name: '' }
      this.selected = found
      this.id = randomUUID()
      return this.getDisplay()
    } catch {
      return undefined
    }
  }
  async choose(profile: string, path?: string) {
    const file = join(profile, 'background-video.json')
    if (path === undefined) {
      await unlink(file).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
      this.selected = undefined
      this.id = ''
      return
    }
    const picked = await identify(path)
    if (!picked) throw Error('Unavailable background video')
    const tmp = file + '.' + randomUUID()
    try {
      await writeFile(tmp, JSON.stringify(picked), { flag: 'wx', mode: 0o600 })
      await rename(tmp, file)
    } finally {
      await unlink(tmp).catch(() => undefined)
    }
    this.selected = picked
    this.id = randomUUID()
    return this.getDisplay()
  }
  async file(id: string) {
    const selected = this.selected
    if (!id || this.id !== id || !selected) return
    const current = await identify(selected.path)
    if (this.id === id && current && current.size === selected.size && current.mtime === selected.mtime)
      return current.path
  }
}
export const backgroundVideo = new BackgroundVideo()
