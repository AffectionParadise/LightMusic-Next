'use strict'
const { createHash } = require('node:crypto')

// Content-defined boundaries keep later matches when a package header changes length.
// Offsets only select candidate bytes. SHA-256 and the signed whole-file digest decide acceptance.
const min = 64 * 1024
const max = 512 * 1024
const limit = 2 * 1024 * 1024
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function indexBlocks(stream, signal) {
  const blocks = []
  const buf = Buffer.allocUnsafe(max)
  const sum = createHash('sha256')
  let length = 0,
    rolling = 0,
    size = 0
  function flush() {
    blocks.push([length, digest(buf.subarray(0, length))])
    length = rolling = 0
  }
  for await (const chunk of stream) {
    signal?.throwIfAborted()
    size += chunk.length
    if (size >= 1024 ** 3) throw Error('响应超限')
    sum.update(chunk)
    for (let i = 0; i < chunk.length; i++) {
      buf[length++] = chunk[i]
      rolling = ((rolling << 1) + Math.imul(chunk[i] + 1, 0x9e3779b1)) >>> 0
      if (length === max || (length >= min && (rolling & 0x1ffff) === 0)) flush()
    }
  }
  if (length) flush()
  return { blocks, size, sha256: sum.digest('hex') }
}

function plan(bytes, manifest, previous) {
  if (bytes.length > limit) return
  const blocks = JSON.parse(bytes.toString('utf8'))
  if (!Array.isArray(blocks) || blocks.length > Math.ceil(manifest.size / min)) return
  const index = new Map()
  let offset = 0
  for (const [length, hash] of previous) {
    index.set(hash, { length, offset })
    offset += length
  }
  const parts = []
  let position = 0,
    reused = 0,
    requests = 0
  for (const [length, hash] of blocks) {
    if (!Number.isSafeInteger(length) || length <= 0 || length > max || typeof hash !== 'string') return
    if (length < min && position + length !== manifest.size) return
    const hit = index.get(hash)
    const from = hit?.length === length ? hit.offset : null
    if (from !== null) reused += length
    const last = parts.at(-1)
    if (
      last &&
      (from === null ? last.from === null : last.from !== null && last.from + last.length === from)
    )
      last.length += length
    else {
      if (from === null) requests++
      parts.push({ from, length })
    }
    position += length
  }
  // A fragmented plan or negligible saving costs more in round trips than a normal download.
  if (position !== manifest.size || reused < manifest.size / 10 || requests > 32) return
  return { parts, reused }
}

module.exports = { indexBlocks, plan, digest, limit }
