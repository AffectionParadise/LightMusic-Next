'use strict'
const fs = require('node:fs/promises')
const { createReadStream, constants } = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { indexBlocks, plan, limit, digest } = require('./update-blocks.cjs')

const partName = /^partial-[a-f0-9]{64}\.bin$/
async function prepareCache(cache, keep) {
  await fs.mkdir(cache, { recursive: true, mode: 0o700 })
  if (!(await fs.lstat(cache)).isDirectory()) throw Error('暂存目录无效')
  for (const name of await fs.readdir(cache)) {
    if (name !== keep && (partName.test(name) || (!keep && name === 'base.bin')))
      await fs.unlink(join(cache, name))
  }
}

async function regular(path) {
  const st = await fs.lstat(path).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (st && (!st.isFile() || st.nlink !== 1)) throw Error('暂存目录无效')
  return st
}

async function incremental(cache, manifest, url, request, signal) {
  const base = join(cache, 'base.bin')
  const st = await regular(base)
  if (!st || !st.size || st.size >= 1024 ** 3) return
  const response = await request(url, AbortSignal.any([signal, AbortSignal.timeout(15000)]))
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel()
    return
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit) return
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  if (digest(bytes) !== manifest.blocks) return
  const prior = await indexBlocks(createReadStream(base, { signal }), signal)
  return plan(bytes, manifest, prior.blocks)
}

// Keep one partial, keyed by the authenticated installer digest. Never execute files
// from the profile. Stage an exclusive copy and verify it through the normal updater.
async function transfer(target, m, url, mapUrl, request, progress, options) {
  const { cache, signal: cancel } = options
  const signal = cancel
    ? AbortSignal.any([cancel, AbortSignal.timeout(600000)])
    : AbortSignal.timeout(600000)
  const name = 'partial-' + m.sha256 + '.bin'
  const path = cache ? join(cache, name) : target
  if (cache) await prepareCache(cache, name)
  const existing = cache && (await regular(path))
  const file = await fs.open(path, existing ? 'r+' : 'wx', 0o600)
  let offset = 0,
    last = -1,
    reported = 0,
    received = 0,
    started = 0,
    mode = 'full',
    reused = 0
  function notify() {
    const now = performance.now()
    const percent = Math.floor((offset * 100) / m.size)
    if (percent === last && now - reported < 750) return
    last = percent
    reported = now
    const speed = now - started >= 250 ? Math.round((1000 * received) / (now - started)) : 0
    progress(percent, { mode, speed, received, total: m.size - reused })
  }
  async function append(chunk, online) {
    signal.throwIfAborted()
    if (offset + chunk.length > m.size) throw Error('响应超限')
    let done = 0
    while (done < chunk.length) {
      const { bytesWritten } = await file.write(chunk, done, chunk.length - done, offset + done)
      if (!bytesWritten) throw Error('写入失败')
      done += bytesWritten
    }
    offset += done
    if (online) received += done
    notify()
  }
  async function remote(length, range) {
    const end = offset + length - 1
    const res = await request(url, signal, true, range ? 'bytes=' + offset + '-' + end : undefined)
    const valid = range
      ? res.status === 206 &&
        res.headers.get('content-range') === 'bytes ' + offset + '-' + end + '/' + m.size &&
        (!res.headers.has('content-encoding') || res.headers.get('content-encoding') === 'identity')
      : res.status === 200
    if (!valid || !res.body) {
      await res.body?.cancel()
      throw Error(range && [200, 206, 416].includes(res.status) ? '分段响应无效' : '更新服务器不可用')
    }
    for await (const chunk of res.body) {
      if (offset + chunk.length > end + 1) throw Error('响应超限')
      await append(chunk, true)
    }
    if (offset !== end + 1) throw Error('更新服务器不可用')
  }
  async function verify() {
    signal.throwIfAborted()
    await file.sync()
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
    if (offset !== m.size || hash.digest('hex') !== m.sha256) throw Error('更新包校验失败')
  }
  async function run(delta, prefix, fallback) {
    await file.truncate(prefix)
    offset = prefix
    mode = delta ? 'delta' : prefix ? 'resume' : fallback ? 'fallback' : 'full'
    reused = delta?.reused ?? prefix
    received = 0
    started = performance.now()
    last = -1
    notify()
    if (delta) {
      const base = await fs.open(join(cache, 'base.bin'), 'r')
      try {
        for (const part of delta.parts) {
          signal.throwIfAborted()
          if (part.from === null) await remote(part.length, true)
          else {
            const stream = base.createReadStream({
              autoClose: false,
              start: part.from,
              end: part.from + part.length - 1,
              signal
            })
            for await (const chunk of stream) await append(chunk, false)
          }
        }
      } finally {
        await base.close()
      }
    } else if (offset < m.size) await remote(m.size - offset, !!offset)
    await verify()
  }
  try {
    if (existing) {
      const opened = await file.stat()
      if (opened.ino !== existing.ino || opened.dev !== existing.dev || opened.nlink !== 1)
        throw Error('暂存目录无效')
    }
    const prefix = existing && existing.size <= m.size ? existing.size : 0
    let delta
    if (cache && m.blocks && !prefix) {
      delta = await incremental(cache, m, mapUrl, request, signal).catch(() => undefined)
    }
    signal.throwIfAborted()
    try {
      await run(delta, prefix, false)
    } catch (error) {
      signal.throwIfAborted()
      if (!delta && !prefix) throw error
      // An ignored Range, a stale prefix or an unusable base must not break full updates.
      if (
        error.code === 'ENOSPC' ||
        (prefix && !['分段响应无效', '更新包校验失败', '响应超限'].includes(error.message))
      )
        throw error
      await run(undefined, 0, true)
    }
  } catch (error) {
    if (['更新包校验失败', '响应超限'].includes(error.message)) await file.truncate(0).catch(() => {})
    throw error
  } finally {
    await file.close()
  }
  signal.throwIfAborted()
  if (cache) {
    await fs.copyFile(path, target, constants.COPYFILE_EXCL)
    signal.throwIfAborted()
    await fs.rename(path, join(cache, 'base.bin')).catch(() => {})
  }
}

module.exports = { transfer, prepareCache }
