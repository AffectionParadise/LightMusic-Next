// Regression samples from the public QI catalogue. A restored item needs manual
// revalidation. Do not silently pass if the provider starts serving it again.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const load = (path) => server.ssrLoadModule('/src/services/' + path + '.ts')
const signal = () => AbortSignal.timeout(15000)
const missing = { message: 'schema 23010' }
const song = 'T10045899897'
const album = 'P10002161940'
const videos = [
  ['V10000010756', '跳房子', ['T10065461623']],
  ['V10000009971', '模糊的记忆', ['T10065354016', 'T10065362635']]
]
async function check(label, test) {
  try {
    await test()
    console.log('CONFIRMED', label)
  } catch (e) {
    // Requests and assertion details may contain signed addresses.
    console.log('RECHECK', label, /^(schema \d+|HTTP \d+|restricted)$/.test(e.message) ? e.message : e.name)
    process.exitCode = 1
  }
}
try {
  const { qiId, qiDirectory } = await load('catalogue/qiDirectory')
  const { qiDetails, qiVideoInfo } = await load('sources/qi/tracks')
  const { querySource } = await load('providers')
  const { discover } = await load('catalogue/discover')
  const { remoteTrack } = await load('media/remote')
  const { resolveMedia, NotAvailable } = await load('media/mediaSources')
  const page = (kind, id) => discover(kind, id, 1, signal(), 'QI')
  const search = (id) => querySource('QI', id, 1, signal())
  const purposes = ['play', 'download']
  await check(song + ' legacy mapping and missing detail', async () => {
    assert.equal(await qiId('song', '268275324', signal()), song)
    await assert.rejects(search('https://music.taihe.com/song/268275324'), missing)
    const rows = await qiDetails([song, 'T10065419896'], signal())
    assert.deepEqual(
      rows.map((t) => t.TSID),
      ['T10065419896']
    )
  })
  await check(album + ' no track list', async () => {
    assert.equal(await qiId('album', '268275533', signal()), album)
    for (const id of ['268275533', album]) await assert.rejects(page('albumId', id), missing)
  })
  for (const [id, title, linked] of videos) {
    await check(id + ' missing detail, listed metadata only', async () => {
      await assert.rejects(qiVideoInfo(id, signal()), missing)
      const { data } = await qiDirectory('video/list', { pageNo: '1', pageSize: '100' }, signal())
      const row = data.result.find((t) => t.assetCode === id)
      assert.deepEqual(row.trackAssetCode, linked)
      assert.equal(row.resolution.length, 0)
      const [t] = await search('https://music.taihe.com/mv/' + id)
      assert.equal(t.remote.id, id)
      assert.ok(t.video && t.restricted && t.duration === 0 && t.title.includes(title))
      assert.ok(t.remote.pubTime && t.remote.albumThumbUrl && t.remote.credits[0].id && t.artist)
      assert.doesNotMatch(JSON.stringify(t), /"(?:path|allRate|trail_audio_info)":/i)
      for (const purpose of purposes)
        await assert.rejects(resolveMedia(t, signal(), 720, purpose), NotAvailable)
      const related = await page('related', 'video.' + id)
      assert.equal(related.songs.length, 0)
      assert.equal(related.more, false)
    })
  }
  // Check what a previously saved ID receives from each real provider route
  // independently of the newly obtained catalogue result. No alternate source.
  for (const id of [song, ...videos.flatMap(([id, , linked]) => [id, ...linked])]) {
    const video = id.startsWith('V')
    const [track] = remoteTrack('QI', id, id, '', '', 0, video)
    if (!video) await check(id + ' detail 23010', () => assert.rejects(qiDetails([id], signal()), missing))
    for (const purpose of purposes) {
      const reason = video ? missing : { message: 'schema 23001' }
      await check([id, purpose, reason.message].join(' '), async () => {
        for (const quality of video ? [720] : [128000, 320000])
          await assert.rejects(resolveMedia(track, signal(), quality, purpose), reason)
      })
    }
  }
} finally {
  await server.close()
}
