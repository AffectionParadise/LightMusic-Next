import { lstat, mkdir, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileStem } from '../../core/naming'
import { downloadName } from '../../shared/download'
import type { Local } from '../../shared/model'
import type { Results } from '../../services/catalogue/catalogue'

export const directoryLimit = 10000
export function folderName(name: string) {
  const clean = fileStem('{title}', { title: Array.from(name).slice(0, 64).join(''), artist: '', id: '' })
  return downloadName(clean) || '_' + clean
}

export function folderPath(root: string, child?: string) {
  return child && downloadName(child) ? join(root, child) : root
}

// Validate persisted jobs as well as new requests. A pre-existing junction must
// not redirect either the preview or the transfer outside the configured root.
export async function checkFolder(root: string, child: string | undefined, create: boolean) {
  if (!child) {
    if (create) await mkdir(root, { recursive: true })
    return
  }
  if (!downloadName(child)) throw Error('Invalid folder')
  const dir = join(root, child)
  if (create) await mkdir(dir, { recursive: true })
  const stat = await lstat(dir).catch((err: NodeJS.ErrnoException) => {
    if (!create && err.code === 'ENOENT') return
    throw err
  })
  if (
    stat &&
    (!stat.isDirectory() ||
      stat.isSymbolicLink() ||
      dirname(await realpath(dir)) !== (await realpath(root)))
  )
    throw Error('Invalid folder')
}

type Page = Pick<Results, 'songs' | 'more' | 'total' | 'ncGap' | 'failed'>
export async function collectDirectory(read: (page: number) => Promise<Page>, pageable: boolean) {
  const tracks = new Map<string, Local>()
  const seen = new Set<string>()
  let count = 0,
    total = 0,
    gaps = 0,
    empty = false
  for (let page = 1; page <= 500; page++) {
    const row = await read(page)
    if (row.failed?.length) throw Error('Incomplete directory')
    const ids = row.songs.map((t) => t.id)
    const signature = JSON.stringify(ids)
    if (ids.length && seen.has(signature)) {
      if (row.more || total > count) throw Error('Repeated directory page')
      break
    }
    seen.add(signature)
    for (const t of row.songs) if (!tracks.has(t.id)) tracks.set(t.id, t)
    if (tracks.size > directoryLimit) throw Error('Directory limit')
    count += ids.length
    total = Math.max(total, row.total || 0)
    gaps += row.ncGap?.positions.length || 0
    if (!pageable || row.more === false || (row.more == null && total > 0 && count + gaps >= total)) break
    if (!ids.length) {
      if (!row.more) break
      if (empty) throw Error('Empty directory pages')
    }
    empty = !ids.length
    if (page === 500) throw Error('Directory limit')
  }
  return { songs: [...tracks.values()], missing: Math.max(gaps, total - count, 0) }
}
