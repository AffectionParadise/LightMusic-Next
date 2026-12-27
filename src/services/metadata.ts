import { tagText } from './media/tagText'
import { readFields, writeFields, verifyFields } from './catalogue/tagValues'
import { tagFields, type TagDetails } from '../shared/tags'
import { workerData, parentPort } from 'node:worker_threads'
import { constants } from 'node:fs'
import { stat, copyFile, rename, unlink, lstat } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { File } from 'node-taglib-sharp'
import { localMetadata, tagFormat } from './media/localAudio'
import type { TagPatch } from '../shared/model'
let stage = 'open'
async function saveAndVerify(path: string, patch: TagPatch, download = false) {
  const { detected, tagPath, mime } = await tagFormat(path)
  const file = File.createFromPath(path, mime)
  // TagLib reads sample entries that music-metadata can miss on some M4A files.
  let rate = 0,
    channels = 0,
    width = 0,
    height = 0
  try {
    if (download) {
      if (/\.mp4$/i.test(path)) {
        width = file.properties.videoWidth
        height = file.properties.videoHeight
        if (!(width > 0 && height > 0)) throw Error('Missing video stream')
      }
      rate = file.properties.audioSampleRate
      channels = file.properties.audioChannels
      if (!(rate > 0 && channels > 0)) throw Error('Missing audio stream')
    }
    stage = 'fields'
    writeFields(file, tagPath, patch)
    stage = 'save'
    file.save()
  } finally {
    file.dispose()
  }
  stage = 'readback'
  const check = File.createFromPath(path, mime)
  try {
    if (
      download &&
      (check.properties.audioSampleRate !== rate || check.properties.audioChannels !== channels)
    )
      throw Error('Audio parameters changed')
    if (width && (check.properties.videoWidth !== width || check.properties.videoHeight !== height))
      throw Error('Video parameters changed')
    verifyFields(check, tagPath, patch)
  } finally {
    check.dispose()
  }
  stage = 'parse'
  const { common } = await localMetadata(path, detected)
  for (const k of ['title', 'album', 'artist'] as const)
    if (patch[k] !== undefined && (common[k] || '') !== patch[k]) throw Error('Mismatch: ' + k)
}
const { files, patch, download, expected } = workerData as {
  files: string[]
  expected?: Map<string, { bytes: number; modified: number }>
  patch?: TagPatch
  download?: boolean
}
const results: string[] = []
const details: TagDetails = { values: {}, read: 0, total: files.length }
for (const path of files) {
  const tmp = join(dirname(path), '.lm-' + crypto.randomUUID() + extname(path))
  let owned = false
  try {
    if (!/\.(mp3|m4a|flac|aiff?|ogg|opus|wav)$/i.test(path) &&
        !(download && patch && /\.part\.mp4$/i.test(path))) throw Error()
    const before = await lstat(path)
    if (!before.isFile()) throw Error()
    const known = expected?.get(path)
    if (known && (known.bytes !== before.size || known.modified !== before.mtimeMs)) throw Error()
    if (!patch) {
      const { tagPath, mime } = await tagFormat(path)
      const file = File.createFromPath(path, mime)
      try {
        const values = readFields(file, tagPath)
        for (const [key] of tagFields) values[key] = tagText(values[key])
        if (!details.read) details.values = values
        else for (const [k] of tagFields) if (details.values[k] !== values[k]) delete details.values[k]
        details.read++
      } finally {
        file.dispose()
      }
      continue
    }
    if (before.nlink !== 1) throw Error()
    // Only the download manager's disposable copy can bypass manual edit backups.
    if (download) {
      if (!/\.part\.[^.]+$/i.test(path)) throw Error()
      await saveAndVerify(path, patch, true)
      results.push(path)
      continue
    }
    await copyFile(path, tmp, constants.COPYFILE_EXCL)
    owned = true
    await saveAndVerify(tmp, patch)
    const now = await lstat(path)
    if (now.mtimeMs !== before.mtimeMs || now.ino !== before.ino || now.size !== before.size) throw Error()
    await copyFile(path, path + '.lightmusic-' + crypto.randomUUID() + '.bak', constants.COPYFILE_EXCL)
    const final = await stat(path)
    if (
      final.ino !== before.ino ||
      final.mtimeMs !== before.mtimeMs ||
      final.size !== before.size ||
      final.nlink !== 1
    )
      throw Error()
    await rename(tmp, path)
    results.push(path)
  } catch (error) {
    // Only disposable download copies may be retried by the parent. Never
    // repeat a manual edit or expose paths in the renderer's job record.
    if (
      download &&
      ['EBUSY', 'EAGAIN', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code || '')
    )
      throw error
    if (process.env.LIGHTMUSIC_TAG_TEST) {
      const reason = (error as Error).message
        ?.match(
          /^(Missing audio stream|Audio parameters changed|Mismatch: (?:title|album|artist)|Tag format unavailable|Failed verification: \w+|Cover verification failed)/
        )?.[0]
        .replace(/[: ]+/g, '-')
      console.error('LM_CHECK tag.' + stage + '.' + (reason || 'error'))
    }
  } finally {
    if (owned) await unlink(tmp).catch(() => {})
  }
}
parentPort!.postMessage(patch ? results : details)
