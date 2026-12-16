import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync } from 'node:fs'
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
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({ type: 'settings', patch: { autoSwitch: false, skipFailed: false, playQuality: 128000 } })
  const failed = []
  for (const source of process.argv.length > 2 ? process.argv.slice(2) : ['LZ', 'QS']) {
    const get = (kind, term = '') =>
      w.evaluate(
        ([kind, term, source]) => window.light.discover(kind, term, 1, source),
        [kind, term, source]
      )
    const direct = ['MG', 'HF', 'GG', 'NC', 'KG', 'QQ', 'KW'].includes(source)
    const albums = await get(direct ? 'new' : source === 'LZ' ? 'newAlbum' : 'recommended')
    const songs = direct
      ? albums.songs
      : (
          await get(
            source === 'LZ' ? 'albumId' : 'playlistId',
            (source === 'QS' && process.env.LM_TEST_PLAYLIST) || albums.items[0].id
          )
        ).songs
    console.log(source, songs.length, 'candidates', songs.filter((t) => !t.restricted).length)
    let decoded = false
    for (const t of songs.filter((t) => !t.restricted).slice(0, 6)) {
      const before = await read()
      await send({ type: 'play', ids: [t.id] })
      let s, proof
      for (let i = 0; i < 24; i++) {
        await w.waitForTimeout(500)
        s = await read()
        proof = await w.evaluate(() => ({ ...document.querySelector('#audio-system').dataset }))
        if (
          s.session !== before.session &&
          Number(proof.session) === s.session &&
          ((Number(proof.clock) > 2 && Number(proof.peak) > 0) || (!s.playing && s.error))
        )
          break
      }
      console.log('state', s.playing, !!s.actualSource, !!s.error, proof.clock, proof.peak)
      if (
        s.session !== before.session &&
        Number(proof.session) === s.session &&
        s.playing &&
        !s.error &&
        !s.actualSource &&
        s.tracks[s.queue.find((e) => e.key === s.current)?.id]?.source === source &&
        Number(proof.clock) > 2 &&
        Number(proof.peak) > 0
      ) {
        console.log(
          source,
          'PASS',
          songs.length,
          'tracks, decoded',
          proof.clock,
          's, peak',
          proof.peak,
          'via',
          s.embeddedSource || source
        )
        decoded = true
        await send({ type: 'toggle' })
        break
      }
    }
    if (!decoded) failed.push(source)
  }
  assert.deepEqual(failed, [])
} finally {
  await app.close()
}
