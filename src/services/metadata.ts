import { readFields, writeFields, verifyFields } from './tagValues'
import { tagFields, type TagDetails } from '../shared/tags'
import { workerData, parentPort } from 'node:worker_threads'
import { constants } from 'node:fs'
import { stat, copyFile, rename, unlink, lstat } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { File } from 'node-taglib-sharp'
import { parseFile } from 'music-metadata'
import type { TagPatch } from '../shared/model'
const { files, patch } = workerData as { files: string[]; patch?: TagPatch }
const results: string[] = []
const details: TagDetails = { values: {}, read: 0, total: files.length }
for (const path of files) {
  const tmp = join(dirname(path), '.lm-' + crypto.randomUUID() + extname(path))
  let owned = false
  try {
    if (!/\.(mp3|m4a|flac|aiff?|ogg|opus|wav)$/i.test(path)) throw Error()
    const before = await lstat(path)
    if (!before.isFile()) throw Error()
    if (!patch) {
      const file = File.createFromPath(path)
      try {
        const values = readFields(file, path)
        if (!details.read) details.values = values
        else for (const [k] of tagFields) if (details.values[k] !== values[k]) delete details.values[k]
        details.read++
      } finally {
        file.dispose()
      }
      continue
    }
    if (before.nlink !== 1) throw Error()
    await copyFile(path, tmp, constants.COPYFILE_EXCL)
    owned = true
    const file = File.createFromPath(tmp)
    try {
      writeFields(file, path, patch)
      file.save()
    } finally {
      file.dispose()
    }
    const check = File.createFromPath(tmp)
    try {
      verifyFields(check, path, patch)
    } finally {
      check.dispose()
    }
    const { common } = await parseFile(tmp)
    for (const k of ['title', 'album', 'artist'] as const)
      if (patch[k] !== undefined && (common[k] || '') !== patch[k]) throw Error('Mismatch: ' + k)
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
    if (process.env.LIGHTMUSIC_TAG_TEST) console.error(error)
  } finally {
    if (owned) await unlink(tmp).catch(() => {})
  }
}
parentPort!.postMessage(patch ? results : details)
