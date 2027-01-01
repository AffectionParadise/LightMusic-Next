import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { RetentionDays } from '../../shared/podcast'
import type { State, Local } from '../../shared/model'

// 仅新 RSS 下载成功后生成私有凭据，无凭据的导入文件及旧节目保持原状。
async function visitExpired(
  root: string,
  state: State,
  data: Record<string, Local>,
  enabled: () => boolean,
  days: RetentionDays,
  visit: (track: Local, path: string) => Promise<void>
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
  const older = Date.now() - days * 86400000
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
      for await (const chunk of createReadStream(path)) {
        if (!enabled()) return
        hash.update(chunk)
      }
      const after = await lstat(path)
      if (
        !after.isFile() || after.nlink !== 1 ||
        info.ino !== after.ino ||
        after.mtimeMs !== info.mtimeMs ||
        info.size !== after.size ||
        hash.digest('hex') !== receipt.sha256
      )
        continue
      if (
        !enabled() ||
        track !== data[id] ||
        track.path !== path || track.episodeReceipt !== receipt || !receipt.finished ||
        protectedId(id) ||
        receipt.finished >= older
      )
        continue
      await visit(track, path)
    } catch {
      /* 文件缺失、占用或已改动时留待人工检查。 */
    }
  }
}

// 预览不取得文件处置权。启动时重新核对凭据、文件内容、队列和播放列表。
export async function reviewEpisodes(root: string, state: State, data: Record<string, Local>,
  days: RetentionDays, enabled: () => boolean) {
  let count = 0
  await visitExpired(root, state, data, enabled, days, async () => { count++ })
  return count
}

export async function expireEpisodes(root: string, state: State, data: Record<string, Local>,
  trash: (path: string) => Promise<void>, enabled: () => boolean, days: RetentionDays = 7) {
  await visitExpired(root, state, data, enabled, days, async (track, path) => {
    const id = track.id
    await trash(path)
    if (data[id] !== track) return
    state.history = state.history.filter((k) => k !== id)
    const local = state.lists.find((l) => l.id === 'local')
    if (local) local.ids = local.ids.filter((k) => k !== id)
    delete data[id]
    delete state.tracks[id]
  })
}
