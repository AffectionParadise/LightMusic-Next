import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { createServer } from 'vite'
import { nativeSample } from '../helpers/native-samples.mjs'

// 只测试脚本桥接。先核实固定测试信号的播放授权，再将本次临时地址放入隔离配置。
// 导入自编的空档、重复降档和 320 档组合。禁止读取当前用户的脚本库。
const rates = { KG: 320, KW: 320, NC: 192, QS: 256, MG: 128 }
const preferences = ['hires', 'atmosphere', 'master']
const catalogue = process.argv[2] === '--catalogue'
const sources = catalogue ? ['KW'] : process.argv.slice(2)
if (catalogue) assert.equal(process.argv.length, 3)
assert.ok(sources.every((s) => Object.hasOwn(rates, s)))
const base = resolve(process.env.LIGHTMUSIC_TEST_BUILD || '.')
const root = resolve('.scratch')
mkdirSync(root, { recursive: true })
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const signal = () => AbortSignal.timeout(16000)

async function fixture(source, level, sample, info) {
  const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
  const { resolveMedia } = await load('services/media/mediaSources')
  const { remoteTrack } = await load('services/media/remote')
  const { search } = await load('services/online')
  const { requireSource } = await load('services/sources/registry')
  let [track] = remoteTrack(source, sample.id, info.title, '', '', info.duration)
  if (source === 'KG' || source === 'KW') {
    track = (await search('正弦波', source, 1, signal())).find((x) => String(x.remote?.id) === sample.id)
    assert.ok(track && !track.restricted && track.album === '发烧测试音响CD')
    assert.equal(track.title, info.title)
    assert.equal(track.duration, info.duration)
    if (source === 'KG') assert.equal(track.remote.hash, info.hash)
  }
  const links = {}
  for (const rate of [128000, 320000]) {
    const adapter = requireSource(source)
    links[rate] = adapter.link
      ? (
          await adapter.link({
            song: track,
            id: sample.id,
            quality: rate,
            requested: rate,
            signal: signal(),
            purpose: 'play',
            enhanced: false,
            backups: []
          })
        )?.url
      : await resolveMedia(track, signal(), rate, 'play')
    assert.ok(links[rate]?.startsWith('https://'))
  }
  if (source !== 'MG') assert.ok(links[128000] !== links[320000])
  const key = source === 'NC' ? 'wy' : source.toLowerCase()
  const tiers = {
    flac24bit: level === 'hires' ? '' : links[128000],
    flac: level === 'atmosphere' ? '' : links[128000],
    '320k': links[320000],
    '128k': links[128000]
  }
  if (catalogue) {
    // 自编扩展使用独立曲库入口，只能解析刚核准的同一条酷我校准音。普通档与高档刻意返回不同文件。
    const item = { id: sample.id, title: info.title, artist: '测试信号', duration: info.duration }
    const named = {
      standard: tiers['128k'],
      high: tiers['320k'],
      lossless: tiers.flac,
      super: tiers.flac24bit
    }
    return `module.exports={
      platform:'kuwo',
      supportedQualities:['standard','high','lossless','super'],
      search(query){return query==='1kHz'?[${JSON.stringify(item)}]:[]},
      getMediaSource(song,type){
        if(song.id!==${JSON.stringify(sample.id)})throw Error()
        return ${JSON.stringify(named)}[type]
      }
    }`
  }
  return `/** @name 纯音分档测试
 * @version 1.0
 */
const {on,send,EVENT_NAMES}=globalThis.lx
on(EVENT_NAMES.request,async({source,action,info})=>{
  if(source!=='${key}'||action!=='musicUrl'||info.musicInfo.songmid!=='${sample.id}') throw Error()
  return ${JSON.stringify(tiers)}[info.type]
})
send(EVENT_NAMES.inited,{sources:{${key}:{type:'music',actions:['musicUrl'],qualitys:['128k','320k','flac','flac24bit']}}})`
}

async function selectFile(app, path) {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, path)
}

async function test(source, level, profile) {
  const sample = nativeSample(source)
  const info = await sample.permission('play')
  const script = await fixture(source, level, sample, info)
  const prefs = {
    language: 'zh',
    languageSystem: false,
    autoCheckUpdates: false,
    autoResume: false,
    suggest: false,
    hotSearch: false,
    onlineLyrics: false,
    crossLyrics: 'off',
    downloadLyrics: false,
    embedLyrics: false,
    autoDetectChorus: false,
    autoSwitch: false,
    downloadSwitch: false,
    javaResolvers: false,
    skipFailed: false,
    preload: false,
    diskCache: false,
    memoryReplay: false,
    connectionRetries: 0,
    mode: 100,
    transition: 'normal',
    fade: 0,
    fadeStop: false,
    output: 'browser',
    playQuality: level,
    downloadQuality: level,
    preferLossless: false,
    autoUpgrade: false,
    downloadAfter: 'none'
  }
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({ version: 1, data: {}, lists: [], queue: [], prefs })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [base, '--mute-audio'], cwd: base, env, timeout: 30000 })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(15000)
    await w.locator('main').waitFor()
    const send = (c) => w.evaluate((command) => window.light.send(command), c)
    const state = () => w.evaluate(() => window.light.initial())
    const ps = (await state()).prefs
    for (const k of [
      'autoSwitch',
      'downloadSwitch',
      'javaResolvers',
      'preload',
      'memoryReplay',
      'diskCache'
    ])
      assert.equal(ps[k], false, k)
    assert.equal(ps.playQuality, level)
    assert.equal(ps.downloadQuality, level)
    const t = catalogue ? undefined : await sample.find(w, info)
    const file = join(profile, 'test-tone.js')
    writeFileSync(file, script)
    await selectFile(app, file)
    assert.ok(!(await send({ type: 'lxImport' })))
    assert.equal((await state()).lxSource?.enabled, true)
    let id = t?.id
    if (catalogue) {
      const plugin = (await state()).lxSources.find((x) => x.enabled)
      assert.equal(plugin.extension.format, 'MusicFree')
      const token = crypto.randomUUID()
      const result = JSON.parse(await send({ type: 'lxSearch', id: plugin.id, query: '1kHz', token }))
      assert.equal(result.items.length, 1)
      assert.equal(result.items[0].title, info.title)
      id = result.items[0].key
      assert.ok(!(await send({ type: 'lxPlay', token, key: id })))
    } else assert.ok(!(await send({ type: 'play', ids: [id] })))
    let last,
      ticks = 0,
      clock = 0
    for (let i = 0; i < 120; i++) {
      await wait(200)
      last = await w.evaluate(async (id) => {
        const s = await window.light.initial()
        return {
          same: s.queue.find((t) => t.key === s.current)?.id === id,
          used: s.lxPlayback?.used,
          quality: s.actualQuality,
          playing: s.playing,
          clock: Number(document.querySelector('#audio-system')?.dataset.clock) || s.time,
          failed: !!s.error
        }
      }, id)
      if (last.failed) break
      if (last.same && last.playing && last.clock > clock) ticks++
      clock = last.clock
      if (ticks >= 3 && clock > 0.32) break
    }
    console.log(catalogue ? 'LX 独立曲库' : source, level, 'play', JSON.stringify(last))
    assert.ok(last.same && !last.failed && last.playing && ticks >= 3)
    const kbps = Number(last.quality?.match(/≈(\d+) kbps/)?.[1])
    assert.ok(Math.abs(kbps - rates[source]) < 6)
    // 脚本不提供下载授权。只将具有独立许可的酷狗样本交给原生下载队列。
    if (source === 'KG') {
      await sample.permission('download')
      const dir = join(profile, 'downloads')
      mkdirSync(dir)
      await selectFile(app, dir)
      await send({ type: 'chooseFolder' })
      assert.equal((await state()).downloadDestination, basename(dir))
      assert.ok(!(await send({ type: 'download', id: t.id })))
      let job
      for (let i = 0; i < 112; i++) {
        await wait(500)
        job = (await state()).jobs.find((j) => (j.trackId || j.id) === t.id)
        if (job && !job.busy && !['等待中', '下载中'].includes(job.state)) break
      }
      assert.equal(job?.state, '已完成')
      assert.equal(job.actualSource, source)
      assert.equal(basename(job.fileName), job.fileName)
      const { format } = await parseFile(join(dir, job.fileName), { skipCovers: true, duration: true })
      console.log(source, level, 'download', format.codec, format.bitrate, format.duration)
      assert.equal(Math.round(format.bitrate / 1000), 320)
      assert.ok(Math.abs(format.duration - info.duration) < 1)
    }
    assert.equal(last.used, true, 'LX did not supply the winning stream')
  } finally {
    await app.close()
  }
}

try {
  for (const source of sources.length ? new Set(sources) : Object.keys(rates)) {
    for (const level of preferences) {
      const profile = mkdtempSync(join(root, 'lx-quality-'))
      try {
        await test(source, level, profile)
      } catch (e) {
        // 只写阶段和错误类别，不输出音频临时链接。
        console.log(
          source,
          level,
          e.code || e.cause?.code || e.name,
          e.stack?.match(/lx-quality-fallback\.mjs:(\d+)/)?.[1]
        )
        process.exitCode = 1
      } finally {
        rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
      }
    }
  }
} finally {
  await server.close()
}
