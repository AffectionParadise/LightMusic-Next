import { randomUUID, createHash } from 'node:crypto'
import { lstat, realpath, open, rename, unlink } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { compileRules, excluded, readIgnore, subfolder } from './folderRules'
import type { FolderOptions } from '../../shared/localLibrary'

const filename = '.foliaignore'
const digest = (s: string) => createHash('sha256').update(s).digest('hex')

async function targetFolder(root: string, file: string) {
  const parts = file.split('/')
  if (parts.pop() !== filename || parts.some((v) => !v || v === '.' || v === '..' || /[:\\\0]/.test(v)))
    throw Error('Invalid file')
  const dir = join(root, ...parts)
  if (relative(dir, await realpath(dir)) !== '') throw Error('Directory changed')
  return dir
}

export async function ignoreSource(root: string, file: string) {
  const dir = await targetFolder(root, file)
  const text = await readIgnore(dir)
  if (text === undefined) return { text: '', version: 'new' }
  const stat = await lstat(join(dir, filename))
  if (!stat.isFile() || stat.nlink !== 1) throw Error('Invalid file')
  return { text, version: digest(JSON.stringify([text, stat.dev, stat.ino, stat.mtimeMs, stat.size])) }
}

// Evaluate both sets of rules at each directory boundary, including inherited
// negations and LightMusic's final override. Never enumerate unrelated media.
export async function ignoreImpact(
  root: string,
  file: string,
  text: string,
  options: FolderOptions,
  tracks: { id: string; path?: string }[]
) {
  const rootOfEdit = await targetFolder(root, file)
  const edited = file.split('/').slice(0, -1).join('/')
  const app = compileRules(options.rules)
  const next = compileRules(text, edited)
  type Layer = ReturnType<typeof compileRules>
  type Rules = { a: Layer[]; b: Layer[]; before: boolean; after: boolean }
  const cache = new Map<string, Rules>()
  async function layers(base: string): Promise<Rules> {
    const known = cache.get(base)
    if (known) return known
    const parent = base ? await layers(base.split('/').slice(0, -1).join('/')) : undefined
    const before = !!parent && (parent.before || excluded(base, true, options.ignored, [...parent.a, app]))
    const after = !!parent && (parent.after || excluded(base, true, options.ignored, [...parent.b, app]))
    const a = parent?.a ?? [],
      b = parent?.b ?? []
    let existing: Layer | undefined
    if (!before || !after) {
      const dir = join(root, base)
      const canonical = await realpath(dir).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err
      })
      if (canonical && relative(dir, canonical)) throw Error('Directory changed')
      const old = canonical ? await readIgnore(dir) : undefined
      if (old !== undefined) existing = compileRules(old, base)
    }
    const updated = base === edited ? next : existing
    const row = { a: existing ? [...a, existing] : a, b: updated ? [...b, updated] : b, before, after }
    cache.set(base, row)
    return row
  }
  const added: string[] = [],
    restored: string[] = []
  for (const t of tracks) {
    if (!t.path || !subfolder(rootOfEdit, t.path)) continue
    const path = subfolder(root, t.path)
    if (!path) continue
    const parts = path.split('/')
    const rule = await layers(parts.slice(0, -1).join('/'))
    const was = rule.before || excluded(path, false, options.ignored, [...rule.a, app])
    const will = rule.after || excluded(path, false, options.ignored, [...rule.b, app])
    if (was !== will) (will ? added : restored).push(t.id)
  }
  return { added, restored }
}

export async function writeIgnore(
  root: string,
  file: string,
  text: string,
  version: string,
  valid: () => boolean
) {
  compileRules(text)
  const dir = await targetFolder(root, file)
  const path = join(dir, filename)
  const check = async () => {
    if ((await ignoreSource(root, file)).version !== version || !valid()) throw Error('File changed')
  }
  await check()
  if (version === 'new') {
    const handle = await open(path, 'wx', 0o600)
    try {
      await handle.writeFile(text)
    } finally {
      await handle.close()
    }
    return
  }
  const temp = join(dir, '.foliaignore.' + randomUUID() + '.tmp')
  const metadata = await lstat(path)
  const out = await open(temp, 'wx', metadata.mode & 0o777)
  try {
    try {
      await out.writeFile(text)
      await out.sync()
    } finally {
      await out.close()
    }
    await check()
    await rename(temp, path)
  } finally {
    await unlink(temp).catch(() => undefined)
  }
}
