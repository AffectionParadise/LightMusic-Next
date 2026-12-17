import { javaRoot } from '../../scripts/java-root.mjs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

// Ignore tags added during publication. For M4A hash just the compressed
// media payload. Keep a separate whole-file hash to expose container changes.
export function payloadHash(data) {
  if (data.toString('ascii', 4, 8) === 'ftyp') {
    const hash = createHash('sha256')
    let found = false
    for (let pos = 0; pos + 8 <= data.length;) {
      const size = data.readUInt32BE(pos)
      const header = size === 1 ? 16 : 8
      if (pos + header > data.length) return
      const length = size === 1 ? Number(data.readBigUInt64BE(pos + 8)) : size || data.length - pos
      if (length < header || length > data.length - pos) return
      if (data.toString('ascii', pos + 4, pos + 8) === 'mdat') {
        hash.update(data.subarray(pos + header, pos + length))
        found = true
      }
      pos += length
    }
    if (found) return hash.digest('hex')
    return
  }
  let start = 0
  while (start + 10 < data.length && data.toString('ascii', start, start + 3) === 'ID3') {
    let size = 0
    for (const n of data.subarray(start + 6, start + 10)) {
      if (n > 127) return
      size = size * 128 + n
    }
    start += 10 + size + (data[start + 3] === 4 && data[start + 5] & 16 ? 10 : 0)
  }
  if (data.toString('ascii', start, start + 4) === 'fLaC') {
    // Skip only valid metadata blocks. Require STREAMINFO and at least one frame.
    start += 4
    if (start + 4 > data.length || (data[start] & 127) !== 0 || data.readUIntBE(start + 1, 3) !== 34) return
    while (start + 4 <= data.length) {
      const last = data[start] & 128
      start += 4 + data.readUIntBE(start + 1, 3)
      if (!last) continue
      if (start + 2 <= data.length && data[start] === 255 && (data[start + 1] & 254) === 248)
        return createHash('sha256').update(data.subarray(start)).digest('hex')
      return
    }
    return
  }
  const tail = data.length - 128
  const end = tail >= 0 && data.toString('ascii', tail, tail + 3) === 'TAG' ? tail : data.length
  if (start < end && data[start] === 255 && (data[start + 1] & 224) === 224)
    return createHash('sha256').update(data.subarray(start, end)).digest('hex')
}

export async function audioFingerprint(path) {
  const data = readFileSync(path)
  const hash = createHash('sha256').update(data)
  const { format } = await parseFile(path, { duration: true, skipCovers: true })
  return {
    bytes: statSync(path).size,
    seconds: format.duration,
    bitrate: format.bitrate,
    audio: payloadHash(data),
    sha256: hash.digest('hex')
  }
}

// Explicit --java-download only. Files live only in this isolated test directory.
export async function compareJavaDownloads(samples, quality) {
  const tracks = Object.values(samples)
    .flat()
    .map(({ t }) => t)
  assert.ok(tracks.length && tracks.length <= 4)
  const ids = tracks.map((t) => {
    const hash = t.source === 'KG' ? String(t.remote?.hash || t.remote?.id) : ''
    assert.ok(!t.video && /^[A-Z]{2}$/.test(t.source) && /^[a-z0-9_-]{1,120}$/i.test(String(t.remote?.id)))
    assert.match(hash, /^(?:[a-f0-9]{32})?$/i)
    return [t.source, t.remote.id, hash].join(':')
  })
  const classpath = ['classes', 'runtime-lib/*'].map((p) => join(javaRoot(), 'target', p)).join(delimiter)
  const folder = mkdtempSync(join(tmpdir(), 'LightMusic-reference-'))
  try {
    const result = spawnSync(
      process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java',
      [
        '-Djava.awt.headless=true',
        '-Dfile.encoding=UTF-8',
        '-cp',
        classpath,
        resolve('tests/reference/DownloadReference.java'),
        quality === 320000 ? 'exhigh' : 'standard',
        ...ids
      ],
      { cwd: folder, windowsHide: true, encoding: 'utf8', timeout: 145000 }
    )
    if (result.error) throw result.error
    const records = result.stdout.split(/\r?\n/).filter((line) => /^(SAVED |FAILED |ERROR )/.test(line))
    assert.ok(
      records.length === tracks.length && !records.some((line) => line.startsWith('ERROR')),
      'Java DownloadQueue failed ' + records.join(' ')
    )
    const reference = new Map()
    for (const [i, t] of tracks.entries()) {
      const failed = records.find((line) => line.startsWith('FAILED ' + i + ' '))
      if (failed) {
        reference.set(t.id, { error: 'Java direct download failed', stage: failed.split(' ')[2] })
        continue
      }
      const path = join(folder, 'reference-audio', i + '.audio')
      const bytes = statSync(path).size
      assert.ok(records.includes('SAVED ' + i + ' ' + bytes))
      const file = await audioFingerprint(path).catch(() => ({ bytes, error: 'unrecognized format' }))
      const expected =
        t.duration ||
        { 'HF:23336': 223, 'GG:47649': 272, 'MG:69098400002': 281 }[t.source + ':' + t.remote?.id]
      if (!file.seconds || (expected > 0 && Math.abs(file.seconds - expected) > 3))
        file.error ||= 'invalid duration'
      reference.set(t.id, file)
    }
    return reference
  } finally {
    rmSync(folder, { force: true, recursive: true, maxRetries: 4, retryDelay: 300 })
  }
}
