// 构建后手动运行，默认游客模式，传入 --login NC QQ 则使用一次性独立资料。日志不记凭据、网址或标题。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const signed = process.argv[2] === '--login'
const all = 'NC KG QQ KW MG QS ME XM FS QI HK GG DB DT LZ HF FA YY'.split(' ')
const selected = process.argv.slice(signed ? 3 : 2)
const sources = selected.length ? selected : all
assert.ok(sources.every((s) => all.includes(s)))
assert.ok(!signed || (selected.length && !selected.some((s) => s === 'YY')))
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-read-sessions-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio']
const active = (page) =>
  page.evaluate(async () =>
    (await window.light.sourceAccount({ op: 'status' })).accounts
      .filter((a) => a.phase === 'active')
      .map((a) => a.source)
  )
async function signIn() {
  const app = await electron.launch({ args, env: { ...env, LIGHTMUSIC_TEST_WINDOWS: 'visible' } })
  try {
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-side nav button[data-page="sources"]').click()
    console.log('Sign in through the official controls', sources)
    await w.waitForFunction(
      async (codes) => {
        const list = (await window.light.sourceAccount({ op: 'status' })).accounts
        return codes.every((s) => list.some((a) => a.source === s && a.phase === 'active'))
      },
      sources,
      { polling: 1500, timeout: 900000 }
    )
  } finally {
    await app.close()
  }
}

// 仅流式播放非音乐音效和实地录音。其他来源只验证公开元数据，不随机选曲播放。
const sounds = {
  NC: ['纯雨声', /纯雨声.*西雅图/],
  KG: ['纯白噪音', /^纯白噪音$/, 95],
  QQ: ['雷雨声', /雷雨声.*超真实自然环境/],
  KW: ['吹风机', /^吹风机白噪音$/],
  MG: ['雷雨声', /雷雨声助眠.*大自然的声音/, 122],
  QS: ['子宫羊水声 吹风机风声', /子宫羊水声.*吹风机风声.*白噪音|^吹风机风声.*子宫羊水声/, 121],
  QI: ['纯雨声', /^纯雨声$/],
  ME: ['音效', /3D音效.*雷雨/],
  XM: ['纯雨声', /纯雨声.*富士山|纯雨声.*屋檐/],
  FS: ['音效', /干净鸟叫|自然音效.*虫鸣鸟叫/]
}
const categories = {
  NC: ['rank', 'rankId'],
  KG: ['rank', 'rankId'],
  QQ: ['rank', 'rankId'],
  KW: ['rank', 'rankId'],
  MG: ['rank', 'rankId'],
  QS: ['rank', 'rankId'],
  QI: ['rank', 'rankId'],
  ME: ['hotRadio', 'radioId'],
  XM: ['hotRadio', 'radioId'],
  FS: ['recommended', 'playlistId'],
  DB: ['hotRadio', 'radioId'],
  DT: ['newAlbum', 'albumId'],
  LZ: ['newAlbum', 'albumId']
}
const domains = {
  NC: '163.com',
  KG: 'kugou.com',
  QQ: 'qq.com',
  KW: 'kuwo.cn',
  MG: 'migu.cn',
  QS: 'qishui.com',
  ME: 'missevan.com',
  XM: 'ximalaya.com',
  FS: 'kugou.com',
  QI: '91q.com',
  HK: 'haokan.baidu.com',
  GG: 'gggmusic.com',
  DB: 'douban.com',
  DT: 'duitang.com',
  LZ: 'lizhinb.com',
  HF: 'hifiti.net',
  FA: 'chatcyf.com'
}
const failures = []
let app
try {
  if (signed) await signIn()
  app = await electron.launch({ args, env })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  if (signed)
    await w.waitForFunction(
      async (codes) => {
        const list = (await window.light.sourceAccount({ op: 'status' })).accounts
        return codes.every((s) => list.some((a) => a.source === s && a.revision > 0 && !a.restoring))
      },
      sources,
      { timeout: 30000 }
    )
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const folder = mkdtempDisposableSync(join(profile.path, 'downloads-'))
  await app.evaluate(({ dialog, session }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    const proto = Object.getPrototypeOf(session.defaultSession)
    const original = proto.fetch
    globalThis.sessionCount = 0
    proto.fetch = async function (url, init) {
      const res = await original.call(this, url, init)
      if (
        this !== session.defaultSession &&
        init?.credentials === 'include' &&
        typeof url === 'string' &&
        res.ok
      ) {
        const { hostname } = new URL(url)
        const domain = globalThis.testDomain
        if (
          domain &&
          (hostname === domain ||
            hostname.endsWith('.' + domain) ||
            (domain === 'qishui.com' && hostname === 'beta-luna.douyin.com'))
        )
          globalThis.sessionCount++
      }
      return res
    }
  }, folder.path)
  await send({ type: 'chooseFolder' })
  await send({ type: 'defaultVideoFolder' })
  await send({
    type: 'settings',
    patch: {
      language: 'zh',
      autoCheckUpdates: false,
      javaResolvers: false,
      autoSwitch: false,
      downloadSwitch: false,
      autoUpgrade: false,
      autoResume: false,
      skipFailed: false,
      preload: false,
      hotSearch: false,
      suggest: false,
      playQuality: 128000,
      connectionRetries: 0,
      downloadLyrics: false,
      onlineLyrics: false,
      backgroundThrottling: false
    }
  })
  assert.equal(
    await w.evaluate(async () => (await window.light.initial()).downloadDestination),
    basename(folder.path)
  )
  for (const source of sources) {
    const check = async (label, run, auth = true) => {
      let hits = 0
      try {
        assert.equal((await active(w)).includes(source), signed)
        await app.evaluate((_, domain) => {
          globalThis.testDomain = domain
          globalThis.sessionCount = 0
        }, domains[source])
        const result = await run()
        hits = await app.evaluate(() => globalThis.sessionCount)
        assert.equal((await active(w)).includes(source), signed)
        if (auth || !signed) assert.equal(hits > 0, signed, 'partition')
        console.log(source, label, 'PASS', result, 'sessionCalls', hits)
      } catch (e) {
        hits = await app.evaluate(() => globalThis.sessionCount)
        failures.push(source + ' ' + label)
        const code = e.message.match(
          /catalog-[\w-]+|search-[\w-]+|^partition|^sample|^playback|^download|^account|^empty/
        )?.[0]
        console.log(
          source,
          label,
          'FAIL',
          code ?? e.name,
          e.stack?.match(/session-reads.mjs:(\d+)/)?.[1] ?? '',
          hits
        )
      }
    }
    if ((await active(w)).includes(source) !== signed) {
      failures.push(source + ' account')
      console.log(source, 'account FAIL')
      continue
    }
    const browse = (kind, term = '') =>
      w.evaluate(
        ([kind, term, source]) => window.light.discover(kind, term, 1, source, true),
        [kind, term, source]
      )
    let track, entity
    if (categories[source])
      await check('detail', async () => {
        const [list, detail] = categories[source]
        entity = (await browse(list)).items.find((x) => x.source === source)
        if (!entity) throw Error('empty directory')
        const data = await browse(detail, entity.id)
        const n = data.items.length + data.songs.length + (data.photos?.length || 0)
        assert.ok(n || data.album || data.total === 0)
        if (source === 'LZ') track = data.songs[0]
        return n
      })
    if (!sounds[source]) {
      if (['GG', 'HF', 'HK', 'YY', 'FA'].includes(source))
        await check(
          'catalogue',
          async () => {
            const data = ['GG', 'HF'].includes(source)
              ? (await browse('new')).songs
              : source === 'FA'
                ? await w.evaluate(() => window.light.search('雨声', 'FA', 1))
                : (await browse('mvTop')).songs
            track = data.find((t) => t.source === source)
            assert.ok(track)
            return data.length
          },
          false
        )
    } else {
      await check(
        'sample',
        async () => {
          const [query, pattern, seconds] = sounds[source]
          // 搜索排名会变，核对声音和时长后只测一次。遭拒后禁止重试播放或下载。
          const terms = source === 'QS' ? [query, '吹风机白噪音', '吹风机'] : [query]
          for (const term of terms) {
            const rows = ['XM', 'ME'].includes(source)
              ? (await browse('programSearch', term)).songs
              : await w.evaluate(([term, source]) => window.light.search(term, source, 1), [term, source])
            track = rows.find(
              (t) =>
                t.source === source &&
                !t.video &&
                pattern.test(t.title) &&
                !/音乐|钢琴|乐曲|轻音|歌曲|乐队|神曲|催眠曲|伴奏|旋律|翻唱|DJ/i.test(t.title) &&
                t.duration < 600 &&
                (!seconds || Math.abs(t.duration - seconds) < 1)
            )
            if (track) break
          }
          if (!track) throw Error('sample')
          return track.duration
        },
        false
      )
    }
    if (!['QI', 'DT', 'FA', 'YY'].includes(source))
      await check('comments', async () => {
        if (!track && source !== 'DB') throw Error('sample')
        const target =
          source === 'DB'
            ? 'radio.' + entity.id
            : (track.video ? 'video.' : 'song.') + (track.commentId || track.resourceId)
        const data = await browse('comments', 'new.' + target)
        if (data.commentUnavailable) console.log(source, 'unavailable', data.commentUnavailable)
        assert.ok(Array.isArray(data.threads))
        return data.threads.length
      })
    if (!sounds[source] || !track) {
      console.log(source, 'No verified sound-effect sample, no media success claimed')
      continue
    }
    if (source === 'KG')
      await check('hot comments', async () => {
        const data = await browse('comments', 'hot.song.' + (track.commentId || track.resourceId))
        assert.ok(Array.isArray(data.threads))
        return data.threads.length
      })
    await check('play', async () => {
      const start = await w.evaluate(async () => (await window.light.initial()).session)
      await send({ type: 'play', ids: [track.id] })
      let prev = 0
      for (let i = 0; i < 85; i++) {
        await w.waitForTimeout(300)
        const p = await w.evaluate(async () => {
          const s = await window.light.initial(),
            meter = document.querySelector('#audio-system')?.dataset
          const id = s.queue.find((x) => x.key === s.current)?.id
          return {
            id,
            source: s.tracks[id]?.source,
            other: !!s.actualSource,
            playing: s.playing,
            err: !!s.error,
            session: s.session,
            measured: Number(meter?.session),
            clock: Number(meter?.clock),
            peak: Number(meter?.peak)
          }
        })
        if (p.session === start) continue
        if (p.err && !p.playing) throw Error('playback')
        if (p.measured !== p.session) continue
        assert.equal(p.id, track.id)
        assert.equal(p.source, source)
        assert.equal(p.other, false)
        if (p.playing && p.clock > 1.5 && p.clock > prev + 0.08 && p.peak > 0) return p.clock.toFixed(2)
        prev = p.clock
      }
      throw Error('playback')
    })
    if (await w.evaluate(async () => (await window.light.initial()).playing)) await send({ type: 'toggle' })
    await check('download', async () => {
      const before = new Set(readdirSync(folder.path, { recursive: true }))
      await send({ type: 'download', id: track.id })
      for (let i = 0; i < 100; i++) {
        await w.waitForTimeout(450)
        const j = await w.evaluate(async (id) => {
          const j = (await window.light.initial()).jobs.find((j) => (j.trackId || j.id) === id)
          return (
            j && { state: j.state, busy: j.busy, source: j.actualSource, bytes: j.bytes, issue: j.issue }
          )
        }, track.id)
        if (!j && i > 6) throw Error('download')
        if (!j || j.busy) continue
        if (j.issue) console.log(source, 'job', j.issue)
        if (j.state === '失败' || j.state === '已跳过') throw Error('download')
        if (j.state !== '已完成') continue
        assert.equal(j.source, source)
        const files = readdirSync(folder.path, { recursive: true }).filter(
          (f) => !before.has(f) && /\.(?:mp3|m4a|aac|flac|ogg|wav|mp4|opus)$/i.test(f)
        )
        assert.equal(files.length, 1)
        const file = join(folder.path, files[0])
        assert.ok(statSync(file).size > 0)
        const input = await w.evaluateHandle(() => {
          const el = document.createElement('input')
          el.type = 'file'
          return el
        })
        await input.asElement().setInputFiles(file)
        const duration = await input.evaluate(async (el) => {
          const ctx = new AudioContext()
          try {
            const data = await ctx.decodeAudioData(await el.files[0].arrayBuffer())
            if (!data.getChannelData(0).some((v) => Math.abs(v) > 0.000001)) throw Error('silent')
            return data.duration
          } finally {
            await ctx.close()
          }
        })
        await input.dispose()
        assert.ok(duration > 0 && (!track.duration || Math.abs(duration - track.duration) < 4))
        return duration.toFixed(2)
      }
      throw Error('download')
    })
  }
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
console.log(signed ? 'signed' : 'guest', 'failures', failures)
if (failures.length) process.exitCode = 1
