// Live catalogue metadata only. No account, media resolver or external recording.
import { createServer } from 'vite'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import assert from 'node:assert/strict'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const inputs = {
  NC: ['rank', 'recommended'],
  KG: ['rank', 'recommended'],
  QQ: ['rank', 'recommended'],
  KW: ['rank', 'recommended'],
  MG: ['rank', 'recommended'],
  QS: ['recommended', 'rank'],
  QI: ['recommended', 'rank'],
  BI: ['recommended', 'hot'],
  FS: ['recommended', 'hot'],
  ME: ['recommended', 'rank'],
  XM: ['podcast', 'hotRadio', 'radio'],
  LZ: ['newAlbum'],
  HK: ['user'],
  HF: ['userId'],
  GG: ['userId']
}
const options = process.argv.slice(2)
const keys = options.filter((s) => /^[A-Z]{2}$/.test(s))
assert.ok(
  options.every((s) => keys.includes(s) || ['--ui', '--speaker', '--faults', '--partial'].includes(s))
)
assert.ok(keys.every((key) => Object.hasOwn(inputs, key)) && new Set(keys).size === keys.length)
if (options.includes('--speaker')) assert.ok(options.includes('--ui') && keys.length)
if (options.includes('--partial'))
  assert.ok(options.includes('--ui') && !options.includes('--speaker') && keys.includes('XM'))
if (options.includes('--faults'))
  assert.ok(
    options.includes('--ui') && !options.includes('--speaker') && (!keys.length || keys.includes('NC'))
  )
const results = []
let preview
const reason = (e) =>
  /^(HTTP \d+|restricted|schema( -?\d+)?|catalogue budget|Repeated directory page|Empty directory pages|Incomplete directory|Directory preview|Directory limit)$/.test(
    e.message
  )
    ? e.message
    : /^(E[A-Z_]+|UND_ERR_\w+)$/.test(e.cause?.code)
      ? e.cause.code
      : e.name
try {
  const { discover } = await dev.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { requireSource } = await dev.ssrLoadModule('/src/services/sources/registry.ts')
  const { directoryKind } = await dev.ssrLoadModule('/src/shared/directoryDownload.ts')
  const { readDirectory } = await dev.ssrLoadModule('/src/main/downloads/directoryDownload.ts')
  const { checkCatalogue } = await dev.ssrLoadModule('/src/services/media/mediaPolicy.ts')
  const { canAttemptPlayback, installedSources } = await dev.ssrLoadModule('/src/shared/sources.ts')
  const jobs = keys.length ? [...keys] : installedSources.filter((s) => inputs[s])
  const query = (source, kind, term, page = 1) =>
    discover(kind, term, page, AbortSignal.timeout(15000), source)
  async function sample(source) {
    const errors = []
    for (const feed of inputs[source]) {
      try {
        const cards =
          feed === 'podcast'
            ? [{ kind: 'radio', source, id: '96978008' }]
            : feed === 'userId'
              ? [{ kind: 'user', source, id: source === 'HF' ? 'singer_19' : '1' }]
              : (await query(source, feed, ['user', 'radio'].includes(feed) ? '音乐' : '')).items
        const choices = cards.filter((t) => t.source === source && directoryKind(t))
        if (!choices.length) errors.push(feed + ' empty')
        const pick =
          (source === 'KW' && choices.find((t) => t.id === '16')) ||
          choices.find((t) => t.trackCount > 30 && t.trackCount <= 150) ||
          choices[0]
        if (!pick) continue
        const kind = directoryKind(pick)
        const read = requireSource(source).downloadPages?.(kind, pick.id)
        const sizes = []
        let partial = false,
          knownGaps = 0
        const rows = []
        let total = 0
        const data = await readDirectory(
          source,
          kind,
          pick.id,
          async (section, id, page) => {
            if (page > 18) throw Error('catalogue budget')
            if (page > 1) await wait(250)
            const r = read
              ? await read(page, AbortSignal.timeout(15000))
              : await query(source, section, id, page)
            partial ||= !!(r.xm?.partial || r.kg?.partial || r.songs.some((t) => t.remote?.catalogueMatch))
            knownGaps += r.ncGap?.positions.length ?? r.kg?.unavailablePositions?.length ?? 0
            sizes.push(r.songs.length)
            rows.push(...r.songs)
            total = Math.max(total, r.total || 0)
            return r
          },
          'play'
        )
        const seen = new Set()
        const reference =
          source === 'NC' && read && kind !== 'radioId'
            ? rows
            : rows.filter((t) => !seen.has(t.id) && seen.add(t.id))
        assert.deepEqual(
          data.songs.map((t) => t.id),
          reference.map((t) => t.id)
        )
        assert.ok(!partial && (!total || rows.length + knownGaps === total))
        const eligible = reference.filter((t) => {
          if (t.source !== source || !canAttemptPlayback(t) || t.missing) return false
          try {
            checkCatalogue(t, 'play')
            return true
          } catch {
            return false
          }
        })
        const info = {
          source,
          feed,
          kind,
          sizes,
          total,
          count: data.songs.length,
          partial,
          eligible: eligible.length,
          gaps: data.missing,
          duplicates: data.duplicates,
          errors
        }
        if (!eligible.length) {
          errors.push(feed + ' unavailable ' + data.songs.length)
          continue
        }
        if (options.includes('--ui') && eligible[0].video) {
          errors.push(feed + ' video-only start')
          continue
        }
        console.log('CATALOGUE', JSON.stringify(info))
        results.push({
          source,
          kind: pick.kind,
          id: pick.id,
          ids: eligible.map((t) => t.id),
          durations: eligible.slice(0, 2).map((t) => [t.id, t.duration]),
          info
        })
        return
      } catch (e) {
        errors.push(feed + ' ' + reason(e))
        if (e instanceof assert.AssertionError) break
      }
    }
    console.log('UNVERIFIED', source, errors.join(', '))
    process.exitCode = 1
  }
  async function worker() {
    while (jobs.length) await sample(jobs.shift())
  }
  await Promise.all([worker(), worker(), worker()])
  if (options.includes('--partial')) {
    // Re-read an actual selection in the application. A successful click must
    // leave the complete queue and playback session untouched.
    const chart = await query('XM', 'hotRadio', '')
    const card = chart.items.find((t) => t.kind === 'radio' && t.source === 'XM')
    assert.ok(card)
    const r = await query('XM', 'radioId', card.id)
    const matched = r.songs.some((t) => t.remote?.catalogueMatch)
    assert.ok(r.songs.length && (r.xm?.partial || matched), 'No partial sample available')
    console.log('PREVIEW XM', matched ? 'search selection' : 'player window', r.songs.length)
    preview = { source: 'XM', kind: card.kind, id: card.id, name: '部分节目', by: '测试' }
  }
} finally {
  await dev.close()
}

if (results.length && options.includes('--ui')) await verify(results, options.includes('--speaker'))

async function verify(cases, speaker) {
  const release = await reserveAudioOutput()
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-live-cover-'))
  let app
  try {
    const favorites = cases.map(({ source, kind, id }) => ({
      source,
      kind,
      id,
      name: source + ' 目录',
      by: '测试'
    }))
    if (preview) favorites.push(preview)
    const prefs = {
      language: 'zh',
      autoResume: false,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      reduce: true,
      onlineLyrics: false,
      autoSwitch: false,
      skipFailed: false,
      preload: false,
      transition: 'normal',
      mode: 102,
      fade: 0,
      diskCache: false,
      autoUpgrade: false,
      connectionRetries: 0,
      javaResolvers: false,
      output: 'browser',
      volume: 0.27,
      mute: false,
      followOS: false
    }
    writeFileSync(
      join(profile.path, 'library.json'),
      JSON.stringify({
        version: 1,
        data: {},
        favorites,
        multiSourceFavorites: true,
        prefs,
        lists: [
          { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
          { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
        ]
      })
    )
    const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
    delete env.ELECTRON_RUN_AS_NODE
    const entry = join(profile.path, 'startup.mjs')
    const modules = ['tests/helpers/directory-audio.mjs', 'out/main/index.js']
    writeFileSync(
      entry,
      modules.map((file) => 'import ' + JSON.stringify(pathToFileURL(resolve(file)).href)).join('\n')
    )
    app = await electron.launch({ env, args: [entry, ...(speaker ? [] : ['--mute-audio'])] })
    const w = await app.firstWindow()
    w.setDefaultTimeout(6500)
    await w.locator('main').waitFor()
    const win = await app.browserWindow(w)
    await win.evaluate((win) => win.setContentSize(1180, 760))
    assert.ok(
      await app.evaluate(
        (_, durations) => {
          const audio = globalThis.directoryAudio
          audio.durations = new Map(durations)
          return audio.installed
        },
        cases.flatMap((c) => c.durations)
      )
    )
    const probe = await w.evaluate(async () => {
      const res = await fetch('light://media/fixture-probe?session=test')
      const bytes = new Uint8Array(await res.arrayBuffer())
      return [res.status, bytes.length, ...bytes.slice(0, 8)]
    })
    const sample = guideWave(4)
    assert.deepEqual(probe, [200, sample.length, ...sample.subarray(0, 8)])
    console.log('PASS isolated protocol')
    const read = () =>
      w.evaluate(async () => {
        const s = await window.light.initial()
        const rows = s.queue.map((e) => s.tracks[e.id])
        const meter = document.getElementById('audio-system')?.dataset
        return {
          session: s.session,
          started: s.startedSession,
          playing: s.playing,
          ids: s.queue.map((e) => e.id),
          current: s.queue.find((e) => e.key === s.current)?.id,
          error: !!s.error,
          time: s.time,
          token: Number(meter?.session),
          peak: Number(meter?.peak),
          invalid: rows.some((t) => !t || t.missing || t.restricted),
          source: rows[0]?.source,
          count: s.favorites.length,
          volume: s.prefs.volume
        }
      })
    const initial = await read()
    assert.equal(initial.volume, prefs.volume)
    assert.equal(initial.count, favorites.length)
    assert.equal(initial.playing, false)
    await w.locator('aside .nav').filter({ hasText: '我的收藏' }).click()
    const tabs = w.locator('.favorite-tabs')
    const names = {
      user: '用户',
      playlist: '歌单',
      radio: '电台',
      rank: '榜单',
      album: '专辑',
      artist: '歌手'
    }
    for (const { source, kind, ids, info } of cases.sort((a, b) => a.source.localeCompare(b.source))) {
      let stage = 'category'
      try {
        const name = names[kind]
        const tab = tabs.getByRole('button', { name, exact: true })
        if (await tab.isVisible()) await tab.click()
        else {
          await tabs.getByRole('button', { name: '更多分类' }).click()
          await w.getByRole('menuitem', { name: new RegExp('^' + name + ' · ') }).click()
        }
        stage = 'cover'
        const card = w.locator('.favorites-page .tile').filter({ hasText: source + ' 目录' })
        const target = await checkDirectoryPlay(card)
        if (speaker) {
          const end = Date.now() + 3000
          while (await win.evaluate((win) => win.webContents.isCurrentlyAudible())) {
            if (Date.now() >= end) throw Error('No quiet interval')
            await wait(100)
          }
        }
        const before = await read()
        stage = 'queue'
        await target.click()
        const queueDeadline = Date.now() + 30000
        let playing
        do {
          await wait(120)
          playing = await read()
          if (Date.now() >= queueDeadline) throw Error('No queue')
        } while (!playing.ids.length || playing.session === before.session)
        const mismatch = ids.findIndex((id, i) => id !== playing.ids[i])
        const exact = mismatch < 0 && ids.length === playing.ids.length
        console.log(
          'QUEUE',
          source,
          JSON.stringify({
            pages: info.sizes,
            count: playing.ids.length,
            invalid: playing.invalid,
            exact,
            mismatch,
            first: playing.current === playing.ids[0],
            from: before.session,
            to: playing.session,
            source: playing.source
          })
        )
        stage = 'session'
        assert.equal(playing.source, source)
        assert.equal(playing.current, playing.ids[0])
        const deadline = Date.now() + 4500
        let peak = 0,
          audible = false,
          now = playing
        stage = 'signal'
        do {
          await wait(100)
          now = await read()
          assert.equal(now.session, playing.session)
          if (now.token === now.session) peak = Math.max(peak, now.peak)
          if (speaker && (await win.evaluate((win) => win.webContents.isCurrentlyAudible()))) audible = true
        } while (Date.now() < deadline && !now.error && (now.time < 0.85 || !peak || (speaker && !audible)))
        const receipts = await app.evaluate(() => globalThis.directoryAudio.served)
        const served = receipts.some(
          (item) => item.session === String(now.session) && item.id === now.current && !item.failure
        )
        if (!served || !peak)
          console.log('DIAGNOSTIC', source, {
            token: now.token,
            started: now.started,
            failed: now.error,
            receipts: receipts
              .slice(-2)
              .map((item) => [item.session, item.id === now.current, item.id.length])
          })
        console.log(
          'SAMPLE',
          source,
          JSON.stringify({ served, seconds: now.time, peak, audible: speaker ? audible : null })
        )
        assert.ok(
          served && now.playing && now.started === now.session && now.time >= 0.85 && peak > 0 && !now.error
        )
        if (speaker) assert.ok(audible)
        stage = 'ordered IDs'
        assert.ok(exact && !playing.invalid)
        if (preview && source === 'XM') {
          stage = 'partial directory'
          const other = w.locator('.favorites-page .tile').filter({ hasText: preview.name })
          await (await checkDirectoryPlay(other)).click()
          await w.getByText('来源仅提供部分内容，请进入详情选择播放', { exact: true }).waitFor({ timeout: 20000 })
          const kept = await read()
          assert.ok(
            kept.session === now.session && kept.current === now.current && kept.playing && !kept.error
          )
          assert.deepEqual(kept.ids, ids)
          console.log('PASS XM partial directory preserved session and queue')
        }
        if (options.includes('--faults') && source === 'NC') {
          stage = 'first track failure'
          await w.evaluate(() => window.light.send({ type: 'toggle' }))
          assert.ok(ids[1] && ids[0] !== ids[1])
          await app.evaluate((_, id) => {
            globalThis.directoryAudio.reject = id
          }, ids[0])
          for (const skipFailed of [false, true]) {
            await w.evaluate(
              (skipFailed) => window.light.send({ type: 'settings', patch: { skipFailed } }),
              skipFailed
            )
            await target.click()
            const poll = async (predicate) => {
              const end = Date.now() + 5000
              let state
              do {
                await wait(100)
                state = await read()
                if (predicate(state)) return state
              } while (Date.now() < end)
              throw Error('Unexpected playback state')
            }
            const failed = await poll((s) => s.error && !s.playing && s.current === ids[0])
            const rejected = await app.evaluate(
              (_, token) =>
                globalThis.directoryAudio.served.some((r) => r.failure && r.session === String(token)),
              failed.session
            )
            assert.ok(rejected && failed.started !== failed.session)
            if (skipFailed) {
              const next = await poll(
                (s) =>
                  s.playing &&
                  s.current === ids[1] &&
                  s.started === s.session &&
                  !s.error &&
                  s.time > 0.3 &&
                  s.token === s.session &&
                  s.peak > 0
              )
              assert.ok(
                next.session > failed.session &&
                  next.ids.every((id, i) => id === ids[i]) &&
                  next.ids.length === ids.length
              )
            } else {
              await wait(2300)
              const stopped = await read()
              assert.ok(
                stopped.session === failed.session &&
                  !stopped.playing &&
                  stopped.error &&
                  stopped.current === ids[0]
              )
            }
            console.log('PASS rejected media', source, skipFailed ? 'advance' : 'stop')
          }
        }
      } catch (e) {
        console.log('FAIL', source, stage, e.name)
        process.exitCode = 1
      } finally {
        if ((await read()).playing) await w.evaluate(() => window.light.send({ type: 'toggle' }))
        await wait(320)
      }
    }
  } finally {
    try {
      await app?.close()
    } finally {
      release()
      profile.remove()
    }
  }
}
