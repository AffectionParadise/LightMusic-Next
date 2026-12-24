// Anonymous catalogue reads only. UI runs accept only the paused action.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtempDisposableSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Stable samples from docs/reports/directory-downloads.md. User pages are
// separate because some contributors only publish videos or nested works.
const samples = {
  NC: ['17586398398', '399405526', '60131', '985965576', '1044144'],
  KG: ['8550100', '12030569', '8888', null, '12748318'],
  QQ: ['7256920196', '001660hi3Mi1eO', '62', '101', '001YzayJ1iMus1'],
  KW: ['3693408642', '3996509', '340', null, '3601892'],
  MG: ['227190441', '1000645287', '83048887', '22063663', '1146447829'],
  QI: ['294994', 'P10004352305', '257851', null, 'A10252619'],
  QS: ['7198091028975583264', '7705934793042200576', '7061475546400005410', null, '6939436319089100802'],
  BI: ['10624', null, '1_459', null, null, '8047632'],
  XM: [null, null, null, '96978008', null, '4584385'],
  ME: ['4032232', null, '203087', '22633', '6785', 'search'],
  FS: ['recommended', null, null, null, null, 'search'],
  LZ: [null, 'newAlbum'],
  HK: [null, null, null, null, null, 'search'],
  HF: [null, null, null, null, null, 'singer_19'],
  GG: [null, null, null, null, null, '1']
}
const kinds = ['playlist', 'album', 'rank', 'radio', 'artist', 'user']
const args = process.argv.slice(2)
const sources = args.filter((arg) => Object.hasOwn(samples, arg))
const types = args.filter((arg) => kinds.includes(arg))
assert.ok(
  args.every(
    (arg) =>
      sources.includes(arg) || types.includes(arg) || ['--ui', '--profiles', '--limits'].includes(arg)
  )
)
const jobs = sources.length ? [...sources] : Object.keys(samples)
const safe = (e) =>
  /^(HTTP \d+|schema( [\w-]+)?|restricted|Incomplete directory|Repeated directory page|Empty directory pages|Directory preview|Directory limit|page limit|empty search)$/.test(
    e.message
  )
    ? e.message
    : e.name
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const load = (path) => dev.ssrLoadModule('/src/' + path + '.ts')
const cases = []
try {
  const { discover } = await load('services/catalogue/discover')
  const { requireSource } = await load('services/sources/registry')
  const { checkCatalogue, NotAvailable } = await load('services/media/mediaPolicy')
  const { directoryKind } = await load('shared/directoryDownload')
  const { canRequestDownload } = await load('shared/download')
  const { deniesTrackDownload } = await load('shared/access')
  const { readDirectory } = await load('main/downloads/directoryDownload')
  const { entityKey } = await load('shared/model')
  async function inspect(source, kind, id, name = source + '-' + kind) {
    const query = (section, key, page) => discover(section, key, page, AbortSignal.timeout(15000), source)
    if (['search', 'recommended', 'newAlbum'].includes(id)) {
      const list = (await query(id === 'search' ? 'user' : id, id === 'search' ? '音乐' : '', 1)).items
      id = list.find((item) => item.source === source && item.kind === kind)?.id
      if (!id) throw Error('empty search')
    }
    const item = { kind, id, source, name, by: '验收' }
    const section = directoryKind(item)
    assert.equal(section, kind + 'Id')
    const pages = requireSource(source).downloadPages?.(section, id)
    const rows = new Map()
    const lengths = []
    let total = 0,
      gaps = 0,
      last,
      partial
    const data = await readDirectory(source, section, id, async (sub, key, page) => {
      if (lengths.length >= 70) throw Error('page limit')
      if (lengths.length) await wait(220)
      const row = pages ? await pages(page, AbortSignal.timeout(15000)) : await query(sub, key, page)
      last = row.more
      total = Math.max(total, row.total || 0)
      lengths.push(row.songs.length)
      gaps += row.ncGap?.positions.length ?? row.kg?.unavailablePositions?.length ?? 0
      partial ||= row.bili?.partial || (row.xm?.partial || row.kg?.partial ? 'preview' : undefined)
      for (const track of row.songs) {
        if (!rows.has(track.id)) rows.set(track.id, track)
        if (track.remote?.catalogueMatch) partial = 'selection'
      }
      return row
    })
    const nested = (source === 'BI' && kind === 'rank') || (source === 'ME' && kind === 'artist')
    if (!nested)
      assert.deepEqual(
        data.songs.map((t) => t.id),
        [...rows.keys()]
      )
    const eligible = data.songs.filter((t) => {
      if (
        !t.remote ||
        t.source !== source ||
        t.missing ||
        t.path ||
        !canRequestDownload(t) ||
        deniesTrackDownload(t)
      )
        return false
      try {
        checkCatalogue(t, 'download')
        return true
      } catch (e) {
        if (e instanceof NotAvailable) return false
        throw e
      }
    })
    const expected = eligible.map((t) => t.id)
    const legacy = data.songs.filter((t) => t.remote && canRequestDownload(t)).length
    const info = {
      name: item.name,
      pages: lengths.length,
      first: lengths[0],
      last: lengths.at(-1),
      total,
      unique: data.songs.length,
      expected: expected.length,
      legacy,
      missing: data.missing,
      duplicates: data.duplicates,
      gaps,
      more: last,
      partial
    }
    console.log('CAT', JSON.stringify(info))
    if (!nested && total && rows.size + data.duplicates + gaps < total) {
      console.log('CHECK TOTAL', item.name)
      process.exitCode = 1
    }
    assert.ok(data.songs.length, 'empty directory')
    if (name === 'XM-live') assert.equal(expected.length, 0)
    if (name === 'XM-preview') assert.ok(partial && data.partial)
    cases.push({
      item,
      key: entityKey(item),
      expected,
      info,
      video: eligible.map((t) => !!t.video),
      tracks: Object.fromEntries(data.songs.map((t) => [t.id, t]))
    })
  }
  async function worker() {
    while (jobs.length) {
      const source = jobs.shift()
      for (const [i, id] of samples[source].entries()) {
        const kind = kinds[i]
        if (
          !id ||
          (types.length && !types.includes(kind)) ||
          (kind === 'user' && !args.includes('--profiles') && !types.includes('user'))
        )
          continue
        try {
          await inspect(source, kind, id)
        } catch (e) {
          const reason = safe(e)
          // Several sources intentionally hide user-profile directories until
          // an account is connected. Keep that limitation visible in the
          // report without turning the complete public-catalogue run into a
          // failed build.
          if (reason === 'restricted') console.log('LIMITED', source, kind, reason)
          else {
            console.log('UNVERIFIED', source, kind, reason)
            process.exitCode = 1
          }
        }
        await wait(350)
      }
    }
  }
  if (args.includes('--limits')) {
    await inspect('XM', 'radio', 'fm_1011', 'XM-live')
    const entry = (await discover('hotRadio', '', 1, AbortSignal.timeout(15000), 'XM')).items.find(
      (t) => t.kind === 'radio'
    )
    assert.ok(entry)
    await inspect('XM', 'radio', entry.id, 'XM-preview')
  } else await Promise.all([worker(), worker(), worker()])
} finally {
  await dev.close()
}

if (args.includes('--ui') && cases.length) await verify()

async function verify() {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-download-directory-'))
  const folder = join(profile.path, 'music')
  const videoFolder = join(profile.path, 'video')
  mkdirSync(folder)
  mkdirSync(videoFolder)
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      folder,
      videoFolder,
      data: Object.assign({}, ...cases.map((c) => c.tracks)),
      jobs: [],
      multiSourceFavorites: true,
      favorites: cases.map((c) => c.item),
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
      ],
      prefs: {
        language: 'zh',
        reduce: true,
        autoResume: false,
        autoCheckUpdates: false,
        hotSearch: false,
        suggest: false,
        onlineLyrics: false,
        javaResolvers: false,
        autoSwitch: false,
        downloadSwitch: false
      }
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  try {
    const w = await app.firstWindow()
    await w.locator('main').waitFor()
    const init = await w.evaluate(async () => {
      const s = await window.light.initial()
      return [s.jobs.length, s.favorites.length, s.prefs.downloadSwitch]
    })
    assert.deepEqual(init, [0, cases.length, false])
    const jobs = () =>
      w.evaluate(async () =>
        (await window.light.initial()).jobs.filter((j) => j.state !== '已取消').reverse()
      )
    const dialog = w.locator('dialog.decision[open]')
    const start = async (c) => {
      await w.evaluate((c) => {
        window.testDone = false
        window.testResult = window.light.send(c).then((m) => {
          window.testDone = true
          return m
        })
      }, c)
      await w.waitForFunction(
        () => window.testDone || document.querySelector('dialog.decision[open]'),
        null,
        { timeout: 185000 }
      )
    }
    const result = () => w.evaluate(() => window.testResult)
    const answer = async (kind, choice) => {
      assert.equal(await dialog.getAttribute('data-kind'), kind)
      await dialog.locator('[data-answer="' + choice + '"]').click()
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(await result(), '')
    }
    for (const { item, key, expected, info, video } of cases) {
      for (const destination of ['root', 'subfolder']) {
        let stage = 'prepare'
        try {
          let ids = expected
          if (item.source === 'MG' && item.kind === 'radio') {
            // A mix changes on every fetch. Compare to the actual current batch
            // in this client's catalogue cache, never to another random mix.
            ids = await w.evaluate(
              async (id) =>
                (await window.light.discover('radioId', id, 1, 'MG', true)).songs.map((t) => t.id),
              item.id
            )
            assert.equal(ids.length, expected.length)
          }
          const dynamic = item.kind === 'radio' && ['NC', 'QQ', 'MG'].includes(item.source)
          await start(
            dynamic
              ? { type: 'downloadDirectory', ids, destination, name: item.name }
              : { type: 'downloadDirectory', key, destination }
          )
          if (!(await dialog.count())) {
            const message = await result()
            console.log(
              'NO PREVIEW',
              item.name,
              destination,
              message?.startsWith('未能') ? 'incomplete' : 'unavailable'
            )
            assert.equal(ids.length, 0)
            assert.equal(message, '此目录中没有可下载的曲目')
            assert.equal((await jobs()).length, 0)
            continue
          }
          stage = 'preview'
          const title = await dialog.locator('#decision-title').textContent()
          const desc = await dialog.locator('#decision-description').textContent()
          const preview = item.name === 'XM-preview'
          assert.equal(title, (preview ? '仅下载可见部分' : '确认下载') + ' · ' + ids.length)
          if (preview) assert.ok(desc.includes('来源仅返回部分内容'))
          if (info.missing) assert.ok(desc.includes('目录缺失或未提供 · ' + info.missing + '\n'))
          const target = video.every(Boolean) ? videoFolder : folder
          assert.ok(desc.split('\n').includes(destination === 'root' ? target : join(target, item.name)))
          assert.equal((await jobs()).length, 0)
          stage = 'queue'
          await answer('audio', 'alternate')
          const batch = await jobs()
          const same = batch.length === ids.length && batch.every((j, i) => j.trackId === ids[i])
          console.log(
            'QUEUE',
            item.name,
            destination,
            JSON.stringify({
              count: batch.length,
              same,
              firstDiff: ids.findIndex((id, i) => id !== batch[i]?.trackId)
            })
          )
          assert.ok(same)
          assert.ok(batch[0].batchId && new Set(batch.map((j) => j.trackId)).size === ids.length)
          assert.ok(
            batch.every(
              (j, i) =>
                j.batchId === batch[0].batchId &&
                j.state === '已暂停' &&
                !j.bytes &&
                !j.startedAt &&
                j.originalSource === item.source &&
                j.kind === (video[i] ? 'video' : 'music') &&
                j.batchName === item.name &&
                j.subfolder === (destination === 'root' ? undefined : item.name)
            )
          )
          stage = 'repeat'
          if (info.pages === 1 && destination === 'root' && item.source !== 'MG' && !dynamic) {
            await start({ type: 'downloadDirectory', key, destination })
            assert.equal(await dialog.count(), 0)
            assert.ok(await result())
            assert.equal((await jobs()).length, ids.length)
          }
        } catch (e) {
          process.exitCode = 1
          console.log('FAIL', item.name, destination, stage, safe(e))
        } finally {
          if (await dialog.count()) await answer('audio', 'cancel')
          const pending = await jobs()
          assert.ok(pending.every((j) => j.state === '已暂停'))
          if (pending.length) {
            await start({ type: 'manageJobs', action: 'cancel', jobIds: pending.map((j) => j.id) })
            if (pending.length > 1) await answer('cancel', 'confirm')
            else assert.equal(await result(), '')
            assert.equal((await jobs()).length, 0)
          }
        }
      }
    }
    for (const root of [folder, videoFolder]) assert.equal(readdirSync(root).length, 0)
    console.log('PASS isolated paused queues, no transfer or output files')
  } finally {
    await app.close()
  }
}
