// Opt-in live integration check. Isolated library, normal resolvers, no audio files or URLs saved.
import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import { publicSamples } from '../helpers/media-samples.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const sources = [
  'QQ=橘子酸=又降温了',
  'KG=晴天=蓝心羽',
  'NC=晴天=Lucky',
  'KW',
  'MG=晴天',
  'QS=晚风=鹿晗',
  'QI=晚风=默言',
  'FS',
  'HF',
  'GG',
  'BI',
  'LZ',
  'FA',
  'XM',
  'XM=radio',
  'XM=sample',
  'ME'
]
const selected = process.argv.slice(2)
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-quality-')),
  LIGHTMUSIC_TEST_WINDOWS: 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const saved = publicSamples.XM.map((id, i) => ({
  id: 'XM-' + createHash('sha256').update(id).digest('hex'),
  source: 'XM',
  format: 'XM',
  title: 'Public sample ' + (i + 1),
  artist: '',
  album: '',
  duration: 0,
  remote: { id }
}))
writeFileSync(
  join(env.LIGHTMUSIC_PROFILE, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(saved.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', ids: [], title: '本地音乐' },
      { id: 'liked', kind: 'collection', ids: saved.map((t) => t.id), title: '我喜欢' }
    ],
    prefs: { autoResume: false, hotSearch: false, onlineLyrics: false }
  })
)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const cdp = await w.context().newCDPSession(w)
  const codecs = []
  cdp.on('Media.playerPropertiesChanged', ({ properties }) => {
    for (const p of properties)
      if (p.name === 'kAudioTracks') {
        try {
          const codec = JSON.parse(p.value)[0]?.codec
          if (codec) codecs.push(codec)
        } catch {}
      }
  })
  await cdp.send('Media.enable')
  assert.ok(await w.evaluate(async () => (await window.light.initial()).prefs.autoUpgrade))
  await send({
    type: 'settings',
    patch: {
      playQuality: 999000,
      preferLossless: false,
      skipFailed: false,
      preload: false,
      hotSearch: false,
      diskCache: false,
      onlineLyrics: false,
      connectionRetries: 0,
      fadeStop: false
    }
  })
  const state = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      const { clock, peak } = document.querySelector('#audio-system').dataset
      return {
        session: s.session,
        playing: s.playing,
        error: s.error,
        quality: s.actualQuality,
        source: s.actualSource,
        via: s.embeddedSource,
        handoff: !!s.handoff,
        clock: +clock,
        peak: +peak,
        duration: s.duration
      }
    })
  await w.evaluate(() => {
    window.light.onState((s) => {
      if (!window.changes) return
      const item = [
        s.session,
        s.actualSource || '',
        s.embeddedSource || '',
        s.actualQuality || '',
        !!s.handoff
      ]
      if (
        (s.actualQuality || s.actualSource) &&
        JSON.stringify(item) !== JSON.stringify(window.changes.at(-1))
      )
        window.changes.push(item)
    })
  })
  async function sample(source, term) {
    if (source === 'XM' && term === 'sample') return saved
    const tracks = await w.evaluate(
      async ({ source, term }) => {
        if (source === 'BI' || (source === 'XM' && term === 'radio')) {
          const kind = source === 'BI' ? 'hot' : 'hotRadio'
          const category = (await window.light.discover(kind, '', 1, source)).items[0]
          if (!category) return []
          const content = source === 'BI' ? 'playlistId' : 'radioId'
          return (await window.light.discover(content, category.id, 1, source)).songs
        }
        if (source === 'LZ') {
          const album = (await window.light.discover('newAlbum', '', 1, 'LZ')).items[0]
          return (await window.light.discover('albumId', album.id, 1, 'LZ')).songs
        }
        return window.light.search(term, source, 1)
      },
      { source, term }
    )
    const rank = (t) =>
      Number(t.title === term) * 16 +
      Number(/beyond/i.test(t.artist)) * 8 +
      Number(!!t.album) * 4 +
      Number(!!t.duration) * 2 +
      Number(!t.restricted)
    return tracks.filter((t) => !t.video && t.source === source).sort((a, b) => rank(b) - rank(a))
  }
  async function run(source, term, artist) {
    const tracks = await sample(source, term)
    if (!tracks.length) return { source, term, error: 'no tracks' }
    const t = artist ? tracks.find((t) => t.artist.includes(artist)) : tracks[0]
    if (!t) return { source, term, error: 'artist not found' }
    const row = { source, title: t.title, artist: t.artist, album: t.album, duration: t.duration }
    await w.evaluate(() => {
      window.changes = []
    })
    codecs.length = 0
    await send({ type: 'play', ids: [t.id] })
    const start = Date.now()
    let first = 0,
      s,
      heard
    do {
      await w.waitForTimeout(160)
      s = await state()
      if (s.error && !s.playing) break
      if (s.playing && s.clock > 0.4 && s.peak > 0) {
        first ||= Date.now()
        heard = s
        if (
          (s.source ||
            /FLAC|Hi-Res|Master|Atmosphere/.test(s.quality || '') ||
            !t.album ||
            !t.duration ||
            !t.artist) &&
          s.clock > 1.35
        )
          break
      }
      if (first && Date.now() - first > 13000) break
    } while (Date.now() - start < 26500)
    // DevTools batches decoder properties. Let the warmed decoder publish its own codec.
    if (heard) {
      await w.waitForTimeout(1350)
      s = await state()
    }
    row.events = await w.evaluate(() => window.changes)
    row.codecs = codecs.slice()
    row.auto = heard
      ? {
          source: s.source || source,
          via: s.via,
          label: s.quality,
          handoff: s.handoff,
          clock: s.clock,
          peak: heard.peak
        }
      : s.error || 'no decoded audio'
    row.elapsedMs = Date.now() - start
    if (!s.playing || s.error) {
      // Load the original without failure recovery to inspect its tiers independently.
      await send({ type: 'settings', patch: { autoSwitch: false, autoUpgrade: false } })
      await send({ type: 'play', ids: [t.id] })
      s = await state()
    }
    const session = s.session
    const token = crypto.randomUUID()
    try {
      await w.evaluate(({ session, token }) => window.light.findSources(session, token, true), {
        session,
        token
      })
      const probe = await w.evaluate(
        ({ session, token, id }) => window.light.inspectSource(session, token, id),
        { session, token, id: t.id }
      )
      row.measured = probe?.verified.map((v) => [v.level, v.label]) ?? null
      row.best = probe?.label
      if (probe) {
        const before = await state()
        if (
          before.session === session &&
          before.playing &&
          !before.source &&
          before.quality === probe.label &&
          before.peak > 0 &&
          before.clock > 0.4
        ) {
          row.replay = before.quality
        } else {
          const msg = await send({ type: 'switchSource', id: t.id, quality: probe.level, session, token })
          if (msg) row.replayError = msg
          else {
            const wait = Date.now()
            do {
              await w.waitForTimeout(200)
              const after = await state()
              if (after.error) {
                row.replayError = after.error
                break
              }
              if (!after.source && after.playing && after.quality && after.clock > 0.5 && after.peak > 0) {
                row.replay = after.quality
                await w.waitForTimeout(1350)
                row.codec = codecs.at(-1)
                break
              }
            } while (Date.now() - wait < 9000)
          }
        }
      }
    } finally {
      await w.evaluate((token) => window.light.cancelSources(token), token)
      if ((await state()).playing) await send({ type: 'toggle' })
      await send({ type: 'settings', patch: { autoSwitch: true, autoUpgrade: true } })
    }
    const codec = row.codecs.at(-1)
    const expected = row.auto.label?.split(' ')[0]
    const mismatch =
      (expected === 'FLAC' && codec !== 'flac') ||
      (expected === 'MP3' && codec !== 'mp3') ||
      (expected === 'M4A' && !['aac', 'alac'].includes(codec))
    if ((row.best && row.best !== row.replay) || (codec && mismatch)) {
      row.mismatch = true
      process.exitCode = 1
    }
    return row
  }
  for (const key of selected.length ? selected : sources) {
    const [source, term = '海阔天空', artist] = key.split('=')
    try {
      console.log(JSON.stringify(await run(source, term, artist)))
    } catch (e) {
      const error = String(e.message).match(/search-[a-z]+/i)?.[0]
      if (!error && String(e.message).includes("remote method 'discover'")) {
        console.log(JSON.stringify({ source, error: 'catalogue unavailable' }))
        continue
      }
      if (!error) throw e
      console.log(JSON.stringify({ source, error }))
    }
  }
} finally {
  await app.close()
}
