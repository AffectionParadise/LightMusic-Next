import { basename, isAbsolute, normalize, parse } from 'node:path'
import { createHash } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { dialog, type BrowserWindow } from 'electron'
import type { Library } from './library'
import { ask } from '../decision'
import { scan } from '../playback/media'
import { appendUnique } from '../../core/lists'

export function catalogs(input: unknown) {
  const rows = new Map<string, string>()
  if (Array.isArray(input))
    for (const path of input) {
      if (
        typeof path !== 'string' ||
        path.length > 2048 ||
        Array.from(path).some((c) => c.charCodeAt(0) < 32) ||
        !isAbsolute(path) ||
        /^[\\/]{2}/.test(path)
      )
        continue
      if (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(path)) continue
      const dir = normalize(path).replace(/[\\/]+$/, '')
      if (
        !dir ||
        dir === parse(path).root.replace(/[\\/]+$/, '') ||
        !isAbsolute(dir) ||
        /^[\\/]{2}/.test(dir)
      )
        continue
      const id = createHash('sha256')
        .update(process.platform === 'win32' ? dir.toLowerCase() : dir)
        .digest('hex')
      rows.set(id, dir)
      if (rows.size === 256) break
    }
  return rows
}
export function setCatalogs(lib: Library, input: unknown) {
  lib.catalogs = catalogs(input)
  lib.s.catalogRoots = Array.from(lib.catalogs, ([id, path]) => ({ id, name: basename(path) }))
}
const pending = new WeakSet<Library>()
export const managingFolders = (lib: Library) => pending.has(lib)

export function scanOptions(lib: Library) {
  const roots = lib.catalogs
  return {
    folders: Object.fromEntries([...roots].map(([id, path]) => [path, lib.folderSettings[id]])),
    report: (stats: Record<string, import('../../shared/localLibrary').ScanStats>) => {
      if (roots !== lib.catalogs) return
      for (const [id, path] of roots) if (stats[path]) lib.scans[id] = stats[path]
    }
  }
}
export async function manageCatalogs(
  lib: Library,
  main: BrowserWindow,
  cache: string,
  action: 'add' | 'scan' | 'remove',
  id?: string
) {
  const s = lib.s,
    en = s.prefs.language === 'en'
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  if (pending.has(lib)) return tr('正在管理音乐目录', 'A folder operation is pending')
  pending.add(lib)
  try {
    if (action === 'add') {
      const r = await dialog.showOpenDialog(main, { properties: ['openDirectory', 'multiSelections'] })
      if (r.canceled) return ''
      const original = lib.catalogs
      const count = original.size
      const selected: string[] = []
      // Resolve only newly selected folders. Imported paths stay offline until the user chooses Scan.
      for (const dir of catalogs(r.filePaths).values()) {
        const resolved = await realpath(dir).catch(() => dir)
        if (catalogs([resolved]).size) selected.push(resolved)
      }
      if (original !== lib.catalogs) return ''
      setCatalogs(lib, [...original.values(), ...selected])
      return tr('新增音乐目录 ', 'Folders added · ') + (lib.catalogs.size - count)
    }
    const current = lib.catalogs
    const paths = id ? [current.get(id)].filter((x): x is string => !!x) : [...current.values()]
    if (!paths.length || (!id && action === 'remove')) return ''
    const remove = action === 'remove'
    const answer = await ask({
      kind: 'settings',
      title: remove ? tr('移除目录？', 'Forget folder?') : tr('扫描音乐目录？', 'Scan music folders?'),
      description: remove
        ? tr('仅移除目录登记。歌单和磁盘文件会保留。', 'Your tracks and files will be kept.')
        : tr(
            '检查目录路径。扫描后可先查看新增数量，离线歌曲会保留。',
            'Review paths before scanning. Preview additions before applying. Offline tracks are kept.'
          ),
      items: paths.map((path) => ({ title: basename(path), detail: path })),
      confirm: remove ? tr('移除', 'Forget') : tr('扫描', 'Scan')
    })
    if (answer !== 'confirm' || current !== lib.catalogs) return ''
    if (remove) {
      setCatalogs(
        lib,
        [...current.values()].filter((p) => p !== paths[0])
      )
      if (id) {
        delete lib.folderSettings[id]
        delete lib.scans[id]
      }
      return ''
    }
    const valid = new Map<string, string>()
    let unavailable = 0
    for (const dir of paths) {
      const resolved = await realpath(dir).catch(() => undefined)
      const entry = resolved && catalogs([resolved]).entries().next().value
      if (
        !entry ||
        !(await stat(entry[1]).then(
          (v) => v.isDirectory(),
          () => false
        ))
      ) {
        unavailable++
        continue
      }
      valid.set(...entry)
    }
    if (current !== lib.catalogs) return ''
    const tracks = valid.size ? (await scan([...valid.values()], s.prefs, cache, scanOptions(lib))).filter(t=>!lib.excludedMusic.has(t.id)) : []
    const local = s.lists.find((row) => row.id === 'local')
    if (!local || current !== lib.catalogs) return ''
    const known = new Set(local.ids),
      added = tracks.filter((t) => !known.has(t.id))
    let ignored = 0,
      unreadable = 0
    for (const key of valid.keys()) {
      ignored += lib.scans[key]?.ignored || 0
      unreadable += lib.scans[key]?.unreadable || 0
    }
    const description =
      tr('新增 ', 'New · ') +
      added.length +
      tr(' 首，已收录 ', ' · existing ') +
      (tracks.length - added.length) +
      tr(' 首，离线目录 ', ' · unavailable folders ') +
      unavailable +
      (ignored ? tr('，已忽略 ', ' · ignored ') + ignored : '') +
      (unreadable ? tr('，读取失败 ', ' · unreadable ') + unreadable : '') +
      (paths.length > valid.size + unavailable
        ? tr('，重复路径 ', ' · duplicate paths ') + (paths.length - valid.size - unavailable)
        : '')
    if (!tracks.length) return description
    const ok = await ask({
      kind: 'playlist',
      title: tr('更新本地音乐？', 'Update local library?'),
      description,
      items: added.slice(0, 20).map((t) => ({ title: t.title, detail: t.artist })),
      confirm: tr('更新', 'Update')
    })
    if (ok !== 'confirm' || current !== lib.catalogs || !s.lists.includes(local) ||
      tracks.some(t=>lib.excludedMusic.has(t.id))) return ''
    lib.add(tracks)
    local.ids = appendUnique(
      local.ids,
      tracks.map((t) => t.id)
    )
    return description
  } finally {
    pending.delete(lib)
  }
}
