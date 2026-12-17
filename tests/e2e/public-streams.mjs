import '../helpers/test-output.mjs'
import { recommendationTracks } from '../helpers/recommendation-sample.mjs'
import { profileTracks } from '../helpers/user-sample.mjs'
import { monitorMePlayback } from '../helpers/me-playback.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 公开试听 ')) }
delete env.ELECTRON_RUN_AS_NODE
const executablePath = process.env.PACKAGED_EXE
const app = await electron.launch({
  executablePath,
  args: executablePath ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  env
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  w.on('pageerror', (e) => console.log(e.message.slice(0, 80)))
  const read = () => w.evaluate(() => window.light.initial())
  const providerPlaying = await monitorMePlayback(app)
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({
    type: 'settings',
    patch: { autoSwitch: false, skipFailed: false, javaResolvers: false, playQuality: 128000 }
  })
  const failed = []
  const results = {}
  const targets = process.argv
    .slice(2)
    .filter(
      (n) =>
        ![
          '--report',
          '--playlist-report',
          '--album-report',
          '--artist-report',
          '--radio-report',
          '--related-report',
          '--user-report'
        ].includes(n)
    )
  for (const target of targets.length ? targets : ['LZ', 'QS']) {
    const [source, route] = target.split(':')
    const result = (results[target] = { entries: 0, attempts: 0 })
    const get = (kind, term = '') =>
      w.evaluate(
        ([kind, term, source]) => window.light.discover(kind, term, 1, source),
        [kind, term, source]
      )
    let songs
    try {
      const related = await recommendationTracks(get, source, route)
      if (related) songs = related
      else if (route === 'search')
        songs = await w.evaluate((k) => window.light.search('夜曲', k, 1), source)
      else if (route?.startsWith('user') || route === 'authorHot')
        songs = await profileTracks(get, source, route)
      else if (route === 'radio') {
        const card = (await get(source === 'QQ' ? 'newRadio' : 'hotRadio')).items[0]
        songs = card ? (await get('radioId', card.id)).songs : []
      } else if (route === 'programSearch') songs = (await get('programSearch', '音乐')).songs
      else if (route === 'program') songs = (await get('program')).songs
      else if (route === 'artist' || route === 'artistMV' || route === 'artistNext') {
        const search = source === 'QS'
        const a = await get(search ? 'artist' : 'singers', search ? '周杰伦' : '')
        const card = a.items.filter((t) => t.kind === 'artist' && t.source === source)[
          route === 'artistNext' ? 1 : 0
        ]
        const first = card
          ? await get(route === 'artistMV' ? 'artistVideosId' : 'artistId', card.id)
          : undefined
        if (source === 'ME' && first?.items[0]) songs = (await get('radioId', first.items[0].id)).songs
        else songs = first?.songs || []
      } else if (route === 'album') {
        const search = source === 'KW' || source === 'QS'
        const card = (await get(search ? 'album' : 'newAlbum', search ? '夜曲' : '')).items.find(
          (t) => t.source === source && t.kind === 'album'
        )
        songs = card ? (await get('albumId', card.id)).songs : []
      } else if (route === 'mvTop') songs = (await get('mvTop')).songs
      else if (route === 'similar') {
        const entry = (await get('new')).songs[0]
        songs = entry?.resourceId ? (await get('related', 'song.' + entry.resourceId)).songs : []
      } else {
        const direct =
          (source === 'QI' && !route) ||
          (route !== 'playlist' && ['MG', 'HF', 'GG', 'NC', 'KG', 'QQ', 'KW'].includes(source))
        const albums = await get(
          direct ? 'new' : source === 'LZ' ? 'newAlbum' : route === 'author' ? 'hot' : 'recommended'
        )
        const id = (source === 'QS' && process.env.LM_TEST_PLAYLIST) || albums.items[0]?.id
        songs = direct
          ? albums.songs
          : id
            ? (await get(source === 'LZ' ? 'albumId' : 'playlistId', id)).songs
            : []
        if (route === 'author') {
          const author = songs.flatMap((t) => t.credits || []).find((c) => c.id)
          songs = author ? (await get('userId', author.id)).songs : []
        }
      }
    } catch {
      result.error = 'catalogue failed'
      failed.push(target)
      continue
    }
    result.entries = songs.length
    console.log(target, songs.length, 'candidates', songs.filter((t) => !t.restricted).length)
    let decoded = false
    for (const t of songs.filter((t) => !t.restricted).slice(0, 6)) {
      result.attempts++
      const before = await read()
      const feedback = await send({ type: 'play', ids: [t.id] })
      // Failed video probes intentionally keep the previous playback session.
      // Do not spend another 12 seconds measuring its clock or audio levels.
      if (t.video && feedback && (await read()).session === before.session) {
        result.unavailableVideos = (result.unavailableVideos || 0) + 1
        continue
      }
      let s, proof, provider
      for (let i = 0; i < (source === 'ME' ? 60 : 24); i++) {
        await w.waitForTimeout(500)
        s = await read()
        proof = await w.evaluate(() => ({
          ...document.querySelector('#audio-system').dataset,
          width: document.querySelector('video')?.videoWidth,
          height: document.querySelector('video')?.videoHeight
        }))
        provider = source === 'ME' && s.mePlayback === 'ready' && (await providerPlaying())
        if (
          s.session !== before.session &&
          Number(proof.session) === s.session &&
          ((Number(proof.clock) > 2 && (provider || Number(proof.peak) > 0)) || (!s.playing && s.error))
        )
          break
      }
      if (s.session !== before.session && /受保护|protected audio/i.test(s.error || ''))
        result.protectedAttempts = (result.protectedAttempts || 0) + 1
      console.log('state', s.playing, !!s.actualSource, !!s.error, proof.clock, proof.peak)
      if (
        s.session !== before.session &&
        Number(proof.session) === s.session &&
        s.playing &&
        !s.error &&
        !s.actualSource &&
        s.tracks[s.queue.find((e) => e.key === s.current)?.id]?.source === source &&
        Number(proof.clock) > 2 &&
        (!t.video || (proof.width > 0 && proof.height > 0)) &&
        (provider || Number(proof.peak) > 0)
      ) {
        Object.assign(result, {
          ...(t.video ? { width: proof.width, height: proof.height } : {}),
          seconds: Number(proof.clock),
          ...(provider ? { providerPlayback: true } : { peak: Number(proof.peak) }),
          via: s.embeddedSource || source
        })
        console.log(
          target,
          'PASS',
          songs.length,
          'tracks, decoded',
          proof.clock,
          provider ? 's, provider playback' : 's, peak ' + proof.peak,
          'via',
          s.embeddedSource || source
        )
        decoded = true
        await send({ type: 'toggle' })
        break
      }
    }
    if (!decoded) {
      failed.push(target)
      result.error = 'no decoded sample'
    }
  }
  const playlists = process.argv.includes('--playlist-report')
  const albums = process.argv.includes('--album-report')
  const artists = process.argv.includes('--artist-report')
  const radio = process.argv.includes('--radio-report')
  const users = process.argv.includes('--user-report')
  const related = process.argv.includes('--related-report')
  if (related || users || radio || artists || albums || playlists || process.argv.includes('--report')) {
    const version = await app.evaluate(({ app }) => app.getVersion())
    writeFileSync(
      related
        ? '.scratch/runs/reports/related-decoder-check.json'
        : users
          ? '.scratch/runs/reports/user-decoder-check.json'
          : radio
            ? '.scratch/runs/reports/radio-decoder-check.json'
            : artists
              ? '.scratch/runs/reports/artist-decoder-check.json'
              : albums
                ? '.scratch/runs/reports/album-decoder-check.json'
                : playlists
                  ? '.scratch/runs/reports/playlist-decoder-check.json'
                  : '.scratch/runs/reports/decoder-check.json',
      JSON.stringify(
        {
          checked: new Date().toISOString(),
          version,
          packaged: !!executablePath,
          autoSwitch: false,
          javaResolvers: false,
          muted: true,
          playQuality: 128000,
          selection: related
            ? 'NC song 1330348068, official MV from song 1974443814, recommendations for MV 14688453 and playlist 2936255937. QQ song 000yg6pd41Ysc5. First ME organization and XM hot radio in reverse order. Up to six eligible entries.'
            : users
              ? 'First result for 周杰伦 (5sing 音乐), BI authorHot from chart. Up to six eligible candidates.'
              : radio
                ? 'First hot station per site (newRadio for QQ), program recommendations or search for 音乐. Up to six candidates per route.'
                : artists
                  ? 'First recommended artist (QS uses the first 周杰伦 result). ME continues into the first radio drama. artistMV uses the video tab, artistNext samples the second artist separately. Up to six candidates.'
                  : albums
                    ? 'First new album or first album search result for 夜曲 (KW and QS), up to six candidates.'
                    : playlists
                      ? 'First recommended playlist per site, up to six candidates. BI can contain only a chart excerpt.'
                      : 'Up to six candidates. Default uses new tracks, BI falls back to the chart excerpt, QS uses a selected playlist or the first recommendation. Search uses 夜曲. Similar uses the first new song. Author starts from a chart entry.',
          results
        },
        null,
        2
      ) + '\n'
    )
  }
  assert.deepEqual(failed, [])
} finally {
  await app.close()
}
