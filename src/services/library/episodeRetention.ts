import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { State, Local } from '../../shared/model'

// The private download receipt is created only on a successful new RSS
// download. Imported files and older episodes have no receipt and stay put.
export async function expireEpisodes(
  root: string,
  state: State,
  data: Record<string, Local>,
  trash: (path: string) => Promise<void>,
  enabled: () => boolean
) {
  const dir = join(root, 'podcasts')
  if (
    !enabled() ||
    !(await lstat(dir)
      .then((s) => s.isDirectory())
      .catch(() => false))
  )
    return
  const protectedId = (id: string) =>
    state.queue.some((e) => e.id === id) ||
    state.lists.some((l) => l.id !== 'local' && l.ids.includes(id)) ||
    state.jobs.some((j) => j.trackId === id)
  const older = Date.now() - 7 * 86400000
  for (const track of Object.values(data)) {
    const { episodeReceipt: receipt, id, path } = track
    if (!enabled()) return
    if (
      !receipt?.finished ||
      receipt.finished >= older ||
      !path ||
      !receipt.sha256 ||
      track.source ||
      protectedId(id)
    )
      continue
    const name = basename(path)
    if (
      !/^[a-f0-9]{64}\.(?:mp3|m4a|aac|flac|ogg|opus|wav|mp4|webm)$/.test(name) ||
      path !== join(dir, name)
    )
      continue
    try {
      const info = await lstat(path)
      if (!info.isFile() || info.nlink !== 1 || !info.size || info.size > 1024 ** 3) continue
      const hash = createHash('sha256')
      for await (const chunk of createReadStream(path)) hash.update(chunk)
      const after = await lstat(path)
      if (
        !after.isFile() ||
        info.ino !== after.ino ||
        after.mtimeMs !== info.mtimeMs ||
        info.size !== after.size ||
        hash.digest('hex') !== receipt.sha256
      )
        continue
      if (
        !enabled() ||
        track !== data[id] ||
        track.path !== path ||
        protectedId(id) ||
        receipt.finished >= older
      )
        continue
      await trash(path)
      if (data[id] !== track) continue
      state.history = state.history.filter((k) => k !== id)
      const local = state.lists.find((l) => l.id === 'local')
      if (local) local.ids = local.ids.filter((k) => k !== id)
      delete data[id]
      delete state.tracks[id]
    } catch {
      /* A missing, busy or modified file is left for manual review. */
    }
  }
}
