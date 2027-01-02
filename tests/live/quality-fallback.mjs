// 只使用已核对的固定测试信号、环境声、语音及公有领域原件。参数只接受来源代号，禁止传入媒体地址。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { parseBuffer } from 'music-metadata'
import { createServer } from 'vite'
import { mediaRuntime } from '../../src/main/playback/mediaRuntime.ts'
import { nativeSample } from '../helpers/native-samples.mjs'
import { commonsSignal } from '../fixtures/commons.ts'

const preferences = ['hires', 'atmosphere', 'master']
const tiers = [128000, 192000, 320000, 999000, ...preferences]
const { positionals: subset, values } = parseArgs({
  allowPositionals: true,
  options: {
    level: { type: 'string' },
    purpose: { type: 'string' },
    noise: { type: 'boolean' },
    resume: { type: 'boolean' }
  }
})
const purposes = ['play', 'download']
if (values.level !== undefined) assert.ok(preferences.includes(values.level))
if (values.purpose !== undefined) assert.ok(purposes.includes(values.purpose))
if (values.resume) {
  assert.deepEqual(subset, ['WM'])
  assert.equal(values.purpose, 'download')
}
const selected = values.level ? [values.level] : preferences
const root = resolve('.scratch')
mkdirSync(root, { recursive: true })
const profile = mkdtempSync(join(root, 'quality-live-'))
const timeout = (ms = 20000) => AbortSignal.timeout(ms)
const { gstCommand, env } = mediaRuntime(resolve('resources'), profile)
const digest = (bytes) => createHash('sha1').update(bytes).digest('hex')
const reason = (e) =>
  e.detail ||
  e.cause?.code ||
  (typeof e.code === 'string' && e.code) ||
  (/^HTTP \d+$/.test(e.message) ? e.message : e.name)
const report = (fields) => console.log(JSON.stringify(fields))
// 短噪声用于对照网络吞吐，不替代高解析原件的实测。
const wm = values.noise
  ? commonsSignal
  : {
      id: '28518560',
      term: 'Goldberg Variations BWV 988 05 Variatio 4 a 1 Clav.flac',
      hash: '9ca753dc968dcfb10b009d1b44c00dc06a6b68f1',
      size: 19961973,
      bits: 24,
      hz: 96000,
      tier: 'hires'
    }

// 直接在内存中解码到单声道计时，不占用声卡。采样率、位深与码率均取自转换前的文件。
async function inspect(bytes, t, label) {
  assert.ok(bytes.length > 0)
  if (t.source === 'WM') {
    assert.equal(bytes.length, wm.size)
    assert.equal(digest(bytes), wm.hash)
  }
  // 带大标签的裸缓冲区可能无法自动识别 MP3，使用播放器已探明的容器提示，仍由解码器验证。
  const mimeType = label?.startsWith('MP3') ? 'audio/mpeg' : undefined
  const { format } = await parseBuffer(
    bytes,
    { size: bytes.length, mimeType },
    { skipCovers: true, duration: true }
  )
  if (t.source === 'WM') {
    assert.equal(format.sampleRate, wm.hz)
    assert.equal(format.bitsPerSample, wm.bits)
  }
  const { status, stdout, error } = spawnSync(
    gstCommand,
    [
      '-q',
      'fdsrc',
      'fd=0',
      '!',
      'decodebin',
      '!',
      'audioconvert',
      '!',
      'audioresample',
      '!',
      'audio/x-raw,format=S16LE,channels=1,rate=8000',
      '!',
      'fdsink',
      'fd=1'
    ],
    { input: bytes, cwd: profile, env, timeout: 45000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }
  )
  if (error) throw error
  const seconds = stdout.length / 16000
  const facts = {
    bytes: bytes.length,
    codec: format.codec,
    hz: format.sampleRate,
    bits: format.bitsPerSample,
    kbps: Math.round((format.bitrate || 0) / 1000),
    seconds: +seconds.toFixed(3)
  }
  if (status !== 0 || !seconds || Math.abs(seconds - t.duration) > Math.max(1.5, t.duration * 0.02))
    throw Object.assign(Error('解码时长异常'), { code: 'decode', facts })
  return facts
}

// 连接超时或断开可重新校验许可后重试，每次保留失败原因。限制、身份错误和文件校验失败均不重试。
async function retryConnection(source, task, phase, deadline) {
  for (let attempt = 0; ; attempt++) {
    const start = performance.now()
    try {
      deadline?.throwIfAborted()
      return await task(attempt)
    } catch (e) {
      const code = reason(e)
      if (
        source !== 'WM' ||
        deadline?.aborted ||
        attempt >= 2 ||
        performance.now() - start >= 120000 ||
        ![
          'UND_ERR_CONNECT_TIMEOUT',
          'ECONNRESET',
          'UND_ERR_SOCKET',
          'network',
          'timeout',
          'TimeoutError'
        ].includes(code)
      )
        throw e
      report({ source, phase, retry: attempt + 1, code, elapsedMs: Math.round(performance.now() - start) })
      await delay(1000 * (attempt + 1), undefined, { signal: deadline })
    }
  }
}

let server
try {
  const stub = join(profile, 'runtime.mjs')
  writeFileSync(stub, 'export const app = {isPackaged:false, getAppPath:()=>process.cwd()}')
  server = await createServer({
    configFile: false,
    resolve: { alias: { electron: stub } },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
  const { search, stream, qualityLabel, deliveredSource } = await load('services/online')
  const { discover } = await load('services/catalogue/discover')
  const { remoteTrack } = await load('services/media/remote')
  const { resolveMedia } = await load('services/media/mediaSources')
  const { requireSource } = await load('services/sources/registry')
  const { transfer } = await load('main/downloads/downloadTransfer')
  const { Bandwidth } = await load('main/downloads/transferPolicy')
  const { readFormat } = await load('main/downloads/downloadInspection')
  const { TransferCheckpoint } = await load('main/downloads/transferCheckpoint')
  const { LivePauses } = await load('main/downloads/livePauses')
  const { defaults } = await load('shared/model')
  const { channels } = await load('shared/sources')
  const { deliveredLevel, sourceLevels } = await load('shared/quality')

  async function fixture(source) {
    if (['DB', 'DT'].includes(source)) {
      const page = await discover('newAlbum', '', 1, timeout(), source)
      report({ source, catalogue: page.items.length, playable: false })
      return
    }
    if (['GG', 'HF'].includes(source)) {
      let issue
      for (const term of ['正弦波', '白噪音', '节拍器']) {
        const rows = await search(term, source, 1, timeout(), (_, value) => {
          issue = value
        }).catch(() => [])
        report({ source, term, rows: rows.length, issue, eligible: false })
        if (issue) break
      }
      return
    }
    if (source === 'WM') {
      let issue
      const rows = await search(wm.term, source, 1, timeout(), (_, code) => {
        issue = code
      }).catch((e) => {
        if (issue) throw Object.assign(Error('目录不可用'), { code: issue })
        throw e
      })
      const t = rows.find((r) => r.remote?.id === wm.id + '_' + wm.hash)
      assert.equal(t?.remote?.fileSize, wm.size)
      if (values.noise) assert.equal(t.title, wm.title)
      report({ source, page: wm.id, bytes: wm.size })
      return { t, download: true }
    }
    const f = nativeSample(source)
    const info = await f.permission('play')
    let [t] = remoteTrack(source, f.id, info.title, '', '', info.duration, f.video)
    if (source === 'KG')
      t = (await search('正弦波', source, 1, timeout())).find(
        (r) => String(r.remote?.id) === f.id && r.remote?.hash === info.hash
      )
    if (source === 'XM') {
      const { program } = await load('services/sources/xm/podcast')
      t = (await program(f.id, timeout()))[0]
    }
    assert.ok(t && !t.restricted && t.title === info.title && t.duration === info.duration)
    assert.equal(String(t.remote.id), f.id)
    return { t, f, download: ['KG', 'NC', 'ME', 'XM', 'BI'].includes(source) }
  }
  // 独立请求每一档，记录文件头的实测档位。期望值不调用播放器的回退排序函数。
  async function reference(t, purpose) {
    const source = t.source
    const candidates = new Map()
    if (source === 'WM') candidates.set(wm.tier, [])
    if (t.video || !['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'QS', 'FS', 'ME'].includes(source))
      return candidates
    const probes = []
    for (const level of sourceLevels(source)) {
      try {
        const r = await stream(t, 'bytes=0-65535', timeout(), level, purpose, 'probe', false)
        try {
          assert.equal(deliveredSource(t, r), source)
          const label = qualityLabel(t, r)
          const tier = deliveredLevel(label)
          if (tier) {
            const labels = candidates.get(tier) ?? []
            labels.push(label)
            candidates.set(tier, labels)
          }
          probes.push([level, label])
        } finally {
          await r.body?.cancel()
        }
      } catch (e) {
        probes.push([level, reason(e)])
        if (e.detail && e.detail !== 'unavailable') break
      }
    }
    report({ source, purpose, probes })
    return candidates
  }

  async function read(t, level, purpose, attempt, resume, signal = timeout(120000)) {
    if (purpose === 'play') {
      const r = await stream(t, null, signal, level, purpose, true, false)
      assert.equal(deliveredSource(t, r), t.source)
      const label = qualityLabel(t, r)
      const bytes = Buffer.from(await r.arrayBuffer())
      return { bytes, label }
    }
    // 计划取消前的网络失败不能充当断点。确认过断点后重试同一任务，仍由传输层核验磁盘和远端版本。
    const job = resume?.saved ? { ...resume.saved } : { id: t.source + '-' + level + '-' + attempt, originalSource: t.source }
    const path = join(profile, job.id + '.part')
    const prefs = { ...defaults, javaResolvers: false, downloadSwitch: false }
    if (t.video) prefs.mvDownloadQuality = level
    else prefs.downloadQuality = level
    try {
      const options = {
        job,
        prefs,
        signal,
        file: { path, claim() {} },
        checkpoint: new TransferCheckpoint(join(profile, 'resume'), job.id),
        refresh() {},
        bandwidth: new Bandwidth(() => 0),
        live: new LivePauses(
          () => {},
          () => {}
        )
      }
      if (resume && !resume.saved) {
        // 在传输管理器已写出前缀后模拟取消。两次取流共享原有的 120 秒限时。
        const interrupted = new AbortController()
        let received = 0
        const abort = async (size) => {
          if (received >= 65536) {
            await new Promise((done) => setTimeout(done, 40))
            interrupted.abort()
          }
          received += size
        }
        // 仅认可本轮主动取消。首包或正文先超时时保留原错误，让外层按连接策略判断。
        try {
          await transfer(t, {
            ...options,
            signal: AbortSignal.any([signal, interrupted.signal]),
            bandwidth: { take: abort }
          })
          assert.fail('未在传输过程中触发计划取消')
        } catch (error) {
          signal.throwIfAborted()
          if (!interrupted.signal.aborted || error.name !== 'AbortError') {
            report({ source: t.source, phase: 'checkpoint', code: reason(error), received, written: job.bytes })
            throw error
          }
        }
        assert.ok(job.checkpointBytes > 0 && job.checkpointBytes < wm.size, '未写入有效断点')
        resume.saved = { ...job }
        report({ source: t.source, level, checkpoint: job.checkpointBytes })
        rmSync(path, { force: true })
      }
      // 成功接续会清除任务上的断点，须在重新取流前保留实际已写入的长度。
      const savedPrefix = job.checkpointBytes
      const result = await transfer(t, options).catch(async error => {
        // 原流可能在再次超时前写入了更多数据。只有从原断点起步且磁盘重新校验过，才更新下次预期。
        const bytes = job.checkpointBytes
        if (resume?.saved && job.resumedBytes === savedPrefix && bytes > savedPrefix) {
          assert.ok(bytes < wm.size)
          assert.equal(await options.checkpoint.range(), 'bytes=' + bytes + '-')
          resume.saved = { ...job }
          report({ source: t.source, level, resumed: savedPrefix, checkpoint: bytes })
        }
        throw error
      })
      if (t.source === 'WM') {
        assert.ok(await readFormat(job, path, result.format))
        if (values.resume) {
          assert.equal(job.resumedBytes, savedPrefix, '续传起点与已核验的断点不一致')
          report({ source: t.source, level, resumed: job.resumedBytes })
        }
      }
      const bytes = readFileSync(path)
      assert.equal(job.actualSource, t.source)
      assert.equal(bytes.length, job.bytes)
      return { bytes, label: job.actualQuality }
    } finally {
      rmSync(path, { force: true })
    }
  }

  async function exercise(source) {
    const sample = await retryConnection(source, () => fixture(source), 'catalogue')
    if (!sample) return
    const { t, f, download } = sample
    const matched = new Map()
    for (const purpose of purposes) {
      if (values.purpose && values.purpose !== purpose) continue
      if (purpose === 'download') {
        if (f && !f.playOnly) await f.permission(purpose)
        if (!download) {
          // 播放许可不能推导出下载许可。只核查来源的下载决策，绝不访问返回的文件。
          const requested = t.video ? 1080 : 'master'
          const check = async () => {
            const signal = timeout()
            const link = await requireSource(source).link?.({
              song: t,
              id: f.id,
              purpose,
              signal,
              requested,
              backups: [],
              quality: t.video ? 1080 : 999000,
              enhanced: !t.video
            })
            if (!link) await resolveMedia(t, signal, requested, purpose)
          }
          const permission = await check().then(() => 'no-grant', reason)
          report({ source, purpose, permission })
          continue
        }
      }
      const candidates = await reference(t, purpose)
      for (const level of t.video ? [1080] : selected) {
        const expected = candidates.has(level) ? level : tiers.filter((tier) => candidates.has(tier)).at(-1)
        const row = { source, purpose, level, expected }
        const started = performance.now()
        // 断点建立、重新获取许可、续传及其退避共用 120 秒，不能通过重试重置计时。
        const resume = values.resume ? {} : undefined
        const deadline = resume ? timeout(120000) : undefined
        try {
          const { bytes, label } = await retryConnection(source,
            attempt => read(t, level, purpose, attempt, resume, deadline), purpose, deadline)
          row.elapsedMs = Math.round(performance.now() - started)
          row.label = label
          Object.assign(row, await inspect(bytes, t, label))
          if (matched.has(level)) row.same = digest(bytes) === matched.get(level)
          else if (purpose === 'play') matched.set(level, digest(bytes))
          const actual = deliveredLevel(label)
          // 同一容器在同档可能有多种有损码率。按相同录音时长估算，避免把约 65 kbps 当成约 130 kbps。
          const rate = (text) => Number(text?.match(/≈(\d+) kbps/)?.[1]) || 0
          const sameFormat = (candidates.get(expected) ?? []).filter(
            (x) => x.split(' · ')[0] === label?.split(' · ')[0]
          )
          const fastest = Math.max(0, ...sameFormat.map(rate))
          const lowerRate =
            typeof expected === 'number' &&
            expected < 999000 &&
            actual === expected &&
            rate(label) < fastest
          if (
            expected &&
            actual !== level &&
            (expected === level || tiers.indexOf(actual) < tiers.indexOf(expected) || lowerRate)
          ) {
            row.error = 'quality'
            process.exitCode = 1
          }
        } catch (e) {
          row.elapsedMs ??= Math.round(performance.now() - started)
          row.error = reason(e)
          Object.assign(row, e.facts)
          if (expected || !e.detail || e.code === 'ERR_ASSERTION') process.exitCode = 1
        }
        report(row)
      }
    }
  }

  assert.ok(subset.every((s) => Object.hasOwn(channels, s)))
  for (const source of subset.length ? new Set(subset) : Object.keys(channels)) {
    try {
      await exercise(source)
    } catch (e) {
      report({ source, error: reason(e) })
      process.exitCode = 1
    }
  }
} finally {
  await server?.close()
  rmSync(profile, { recursive: true, force: true })
}
