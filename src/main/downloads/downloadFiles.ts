import { constants } from 'node:fs'
import { link, unlink, open, copyFile, readdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { fileStem } from '../../core/naming'
import { extensions } from '../../shared/download'
import type { Local, Prefs } from '../../shared/model'
import { ask } from '../decision'
import { pathKey } from '../library/fileIdentity'

export function downloadStem(pattern: string, track: Local) {
  return fileStem(pattern, {
    artist: track.artist,
    title: track.title,
    id: String(track.remote?.id || track.id)
  })
}

async function publish(temp: string, target: string, signal: AbortSignal) {
  signal.throwIfAborted()
  try {
    await link(temp, target)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    // 可移动介质和受限文件系统可能不允许硬链接。
    if (!code || !['EPERM', 'ENOSYS', 'EACCES', 'ENOTSUP', 'EXDEV', 'EINVAL', 'UNKNOWN'].includes(code))
      throw e
    // 链接等待期间可能已取消，不能再发起另一种发布操作。
    signal.throwIfAborted()
    await copyFile(temp, target, constants.COPYFILE_EXCL)
  }
}

async function occupiedStems(dir: string, preferOriginal: boolean) {
  const existing = new Set<string>()
  // 音频移走后歌词可能仍在原处，不能把其他发行版遗留的伴随文件配给新录音。
  const audio = extensions('music')
  const lyrics = extensions('lyrics')
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const ext = extname(name)
    const suffix = ext.slice(1).toLowerCase()
    const stem = basename(name, ext)
    if (audio.includes(suffix) || lyrics.includes(suffix)) existing.add(pathKey(join(dir, stem)))
    // 直接下载可有意使用用户提供的译文，切源副本则需要独立的伴随文件。
    if (preferOriginal && lyrics.includes(suffix) && /\.(trans|roma)$/i.test(stem))
      existing.add(pathKey(join(dir, basename(stem, extname(stem)))))
  }
  return existing
}

async function keepBoth(dir: string, name: string, en: boolean, signal: AbortSignal) {
  const reply = await ask(
    {
      kind: 'edit',
      title: en ? 'A file with this name already exists' : '已存在同名文件',
      description: en
        ? 'Keep both files by adding a number to the new filename.'
        : '自动为新文件添加序号，保留两个文件。',
      items: [{ title: name, detail: dir }],
      cancel: en ? 'Skip' : '跳过',
      confirm: en ? 'Keep both' : '自动改名'
    },
    signal
  )
  return reply === 'confirm'
}

type Publication = {
  base: string
  ext: string
  duplicate: Prefs['duplicate']
  en: boolean
  withLyrics: boolean
  preferOriginal: boolean
  publishing: Set<string>
}

// 仅在独占创建成功后取得临时文件的所有权。每轮切源必须先清除上次写入的内容。
export class DownloadFile {
  readonly path: string
  private owned = false
  private release?: () => void

  constructor(private dir: string) {
    this.path = join(dir, crypto.randomUUID() + '.part')
  }

  claim = () => {
    this.owned = true
  }

  async write(bytes: Buffer, signal: AbortSignal) {
    const handle = await open(this.path, 'wx')
    this.claim()
    try {
      await handle.writeFile(bytes, { signal })
    } finally {
      await handle.close()
    }
  }

  async clear() {
    this.release?.()
    this.release = undefined
    if (this.owned) {
      await unlink(this.path)
      this.owned = false
    }
  }

  publish(target: string, signal: AbortSignal) {
    return publish(this.path, target, signal)
  }

  // 不同音频扩展名可能共用歌词路径。成功后保留主名，直到伴随文件处理完毕。
  async publishNamed(options: Publication, signal: AbortSignal) {
    const { base, ext, duplicate, en, withLyrics, preferOriginal, publishing } = options
    const existing =
      withLyrics && duplicate === 'rename' ? await occupiedStems(this.dir, preferOriginal) : undefined
    for (let i = 0; i < 10000; i++) {
      const target = join(this.dir, base + (i ? ' (' + i + ')' : ''))
      if (existing) {
        const key = pathKey(target)
        if (existing.has(key) || publishing.has(key)) continue
        publishing.add(key)
        this.release = () => publishing.delete(key)
      }
      try {
        await this.publish(target + ext, signal)
        return target
      } catch (e) {
        this.release?.()
        this.release = undefined
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
        if (
          duplicate === 'skip' ||
          (i === 0 && duplicate === 'ask' && !(await keepBoth(this.dir, base + ext, en, signal)))
        ) {
          signal.throwIfAborted()
          return
        }
      }
    }
    throw Error('Too many download name conflicts')
  }
}
