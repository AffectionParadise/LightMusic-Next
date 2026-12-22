import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), '轻音 权限回归 '))
const episode = {
  id: 'XM-fixture',
  title: '节目样本',
  artist: '星河',
  album: '海边',
  duration: 12,
  format: 'XM',
  source: 'XM',
  restricted: true,
  remote: { id: '763', isPaid: true, canDownload: false }
}
const clip = { ...episode, id: 'XM-clip', title: '短片段', remote: { id: '764' } }
const entry = {
  id: 'QQ-fixture',
  title: '静夜',
  artist: '星河',
  album: '海边',
  duration: 12,
  format: 'QQ',
  source: 'QQ',
  remote: { id: 'abc763', mediaMid: 'asset', payPlay: 1, payDown: 1 }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: { autoSwitch: false, autoUpgrade: false, javaResolvers: false, skipFailed: false, preload: false,
      diskCache: false, hotSearch: false, onlineLyrics: false, fadeStop: false },
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [episode.id, entry.id, clip.id] },
      { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }
    ],
    data: { [episode.id]: episode, [entry.id]: entry, [clip.id]: clip }
  })
)
const app = await electron.launch({
  executablePath: process.env.PACKAGED_EXE || undefined,
  args: [...(process.env.PACKAGED_EXE ? [] : [resolve('.')]), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  await app.evaluate(() => {
    const rate = 16000,
      bytes = 12 * rate * 2,
      wav = Buffer.alloc(bytes + 44)
    wav.write('RIFF')
    wav.writeUInt32LE(bytes + 36, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(rate, 24)
    wav.writeUInt32LE(rate * 2, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(bytes, 40)
    for (let i = 0; i < bytes / 2; i++)
      wav.writeInt16LE(Math.round(750 * Math.sin((i * 2 * Math.PI * 440) / rate)), 44 + 2 * i)
    // A playable two-second WAV with a normal URL and a false full-length API response.
    const excerpt = Buffer.from(wav.subarray(0, 44 + rate * 2 * 2))
    excerpt.writeUInt32LE(excerpt.length - 8, 4)
    excerpt.writeUInt32LE(excerpt.length - 44, 40)
    globalThis.checks = []
    globalThis.fetch = async (input, init) => {
      const u = new URL(input.url || input)
      const sent = (tag, data) => {
        globalThis.checks.push(tag)
        return Response.json(data)
      }
      if (u.host === 'jellyfin.example.org') {
        const a = 'a'.repeat(32)
        if (u.pathname === '/Users/Me') return Response.json({ Id: a })
        if (u.pathname === '/Items')
          return Response.json({
            Items: [{ Id: a, Name: '测试专辑音频', Type: 'Audio', CanDownload: false }]
          })
        if (u.pathname === '/Sessions')
          return Response.json([{ UserId: a, Id: a, DeviceName: '测试设备', SupportsRemoteControl: true }])
        if (u.pathname.endsWith('/Playing/PlayPause')) return sent('remote', {})
      }
      if (u.pathname === '/revision/play/v1/audio' && u.searchParams.get('id') === '764')
        return sent('short', { ret: 200, data: { trackId: 764, duration: 12, src: 'https://audio.xmcdn.com/test.wav' } })
      if (u.pathname === '/revision/play/v1/audio')
        return sent('episode', { ret: 200, data: { trackId: 763, isPaid: true } })
      if (u.hostname === 'u.y.qq.com' && init?.method === 'POST')
        return sent('verify', {
          code: 0,
          req: { code: 0, data: { midurlinfo: [{ songmid: 'abc763', errtype: 1 }] } }
        })
      if (u.host === 'search.kuwo.cn') {
        const title = u.searchParams.get('all').split(' ')[0]
        if (globalThis.holdMatch) {
          globalThis.holdMatch = false
          await new Promise(resolve => { globalThis.releaseMatch = resolve })
          globalThis.checks.push('released')
        }
        return sent('match', {
          abslist: [{ MUSICRID: 'MUSIC_721', NAME: title, ARTIST: '星河', ALBUM: '海边', DURATION: 12 }]
        })
      }
      if (u.host === 'mobi.kuwo.cn')
        return sent('probe', {
          code: 200,
          data: { rid: 721, duration: 12, url: 'https://cdn.kuwo.cn/test.wav' }
        })
      if (u.host === 'cdn.kuwo.cn' || u.host === 'audio.xmcdn.com') {
        const data = u.host === 'audio.xmcdn.com' ? excerpt : wav
        globalThis.checks.push(data === wav ? 'wav' : 'excerpt')
        const range = new Headers(init?.headers).get('range')?.match(/^bytes=(\d+)-(\d*)$/)
        const a = Number(range?.[1] || 0),
          b = Math.min(data.length - 1, Number(range?.[2] || data.length - 1))
        const headers = new Headers({
          'content-type': 'audio/wav',
          'content-length': String(b - a + 1),
          'accept-ranges': 'bytes'
        })
        if (range) headers.set('content-range', 'bytes ' + a + '-' + b + '/' + data.length)
        return new Response(data.subarray(a, b + 1), { status: range ? 206 : 200, headers })
      }
      return new Response(null, { status: 404 })
    }
  })
  const state = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  // The same refusal must respect the switch before consulting another catalogue.
  assert.equal((await state()).tracks[episode.id].restricted, false)
  await w.locator('[data-track="节目样本"]').first().dblclick({ timeout: 4500 })
  const waitFor = async (track, matches) => {
    for (let i = 0; i < 150; i++) {
      const s = await state()
      if (s.queue.find(q => q.key === s.current)?.id === track.id && matches(s)) return s
      await w.waitForTimeout(100)
    }
    assert.fail('Playback did not settle for ' + track.id)
  }
  await waitFor(episode, s => !!s.error && !s.playing)
  assert.deepEqual(await app.evaluate(() => globalThis.checks), ['episode'])
  await send({ type: 'stop' })
  await app.evaluate(() => { globalThis.holdMatch = true })
  await send({ type: 'settings', patch: { autoSwitch: true } })
  await send({ type: 'play', ids: [episode.id] })
  for (let i = 0; i < 50 && !await app.evaluate(() => !!globalThis.releaseMatch); i++)
    await w.waitForTimeout(50)
  assert.ok(await app.evaluate(() => !!globalThis.releaseMatch))
  await send({ type: 'settings', patch: { autoSwitch: false } })
  const cancelled = await waitFor(episode, s => !!s.error && !s.playing)
  await app.evaluate(() => globalThis.releaseMatch())
  await w.waitForTimeout(200)
  const late = await state()
  assert.equal(late.session, cancelled.session)
  assert.ok(!late.playing && !late.actualSource)
  const checks = await app.evaluate(() => globalThis.checks)
  assert.ok(checks.includes('released') && !checks.includes('probe'))
  console.log('PASS disabling recovery cancels pending search and ignores late results')
  await send({ type: 'settings', patch: { autoSwitch: true } })
  for (const track of [episode, clip]) {
    await send({ type: 'stop' })
    await app.evaluate(() => { globalThis.checks = [] })
    await send({ type: 'play', ids: [track.id] })
    const result = await waitFor(track, s => (s.error && !s.playing) ||
      (s.actualSource === 'KW' && s.startedSession === s.session && s.time > 0.35))
    assert.equal(result.error, '')
    assert.ok(result.playing && result.actualSource === 'KW')
    assert.equal(result.duration, 12)
    assert.ok(await w.evaluate(() => Number(document.querySelector('#audio-system').dataset.peak) > 0))
    assert.equal(result.queue.find(q => q.key === result.current).id, track.id)
    const requests = await app.evaluate(() => globalThis.checks)
    const original = requests.indexOf(track === episode ? 'episode' : 'excerpt')
    assert.ok(original >= 0 && original < requests.indexOf('match') && requests.includes('wav'))
  }
  console.log('PASS programme refusal, unmarked excerpt, independent full stream and original queue identity')
  await app.evaluate(() => { globalThis.checks = [] })
  assert.equal((await state()).tracks[entry.id].restricted, false)
  await w.locator('[data-track="静夜"]').first().dblclick({ timeout: 4500 })
  const s = await waitFor(entry, current => (current.playing && current.actualSource === 'KW' &&
    current.time > 0.28) || (current.error && !current.playing))
  const calls = await app.evaluate(() => globalThis.checks)
  assert.ok(s.playing && s.actualSource === 'KW' && s.time > 0.28)
  assert.ok(
    calls.includes('verify') && calls.indexOf('verify') < calls.indexOf('match') && calls.includes('wav')
  )
  assert.equal(s.queue.find((q) => q.key === s.current).id, entry.id)
  assert.equal(s.tracks[entry.id].noDownload, false)
  console.log(
    'PASS original lookup, explicit denial, independent source, advancing clock',
    calls.slice(0, 12)
  )
  await w.getByRole('button', { name: '主菜单', exact: true }).first().click({ timeout: 4500 })
  await w.getByText('家庭媒体库', { exact: true }).first().click({ timeout: 4500 })
  const panel = w.getByRole('dialog', { name: '家庭媒体库' })
  await panel.getByLabel('服务器地址').fill('https://jellyfin.example.org')
  await panel.getByLabel('用户令牌').fill('session-only-test')
  await panel.getByText('连接服务器', { exact: true }).click()
  await panel.getByText('测试专辑音频').waitFor({ timeout: 4500 })
  assert.ok(await panel.getByText('保存到本地', { exact: true }).isDisabled())
  assert.ok(!JSON.stringify(await state()).includes('session-only-test'))
  await panel.getByText('遥控设备').click()
  await panel.getByText('播放或暂停', { exact: true }).click({ timeout: 4500 })
  for (let i = 0; i < 30 && !(await app.evaluate(() => globalThis.checks.includes('remote'))); i++)
    await w.waitForTimeout(100)
  assert.ok(await app.evaluate(() => globalThis.checks.includes('remote')))
  console.log('PASS server library and control of a listed session')
} catch (e) {
  const state = await (await app.firstWindow()).evaluate(() => window.light.initial())
  console.error({
    error: state.error,
    actual: state.actualSource,
    duration: state.duration,
    time: state.time,
    playing: state.playing,
    queue: state.queue,
    checks: await app.evaluate(() => globalThis.checks)
  })
  throw e
} finally {
  await app.close()
  if (dirname(profile) === resolve(tmpdir()) && basename(profile).startsWith('轻音 权限回归 '))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
