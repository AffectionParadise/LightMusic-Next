// Opt-in. Non-musical signals and a cat sound, no account or substitute URL.
// Full-scale tone: never launch without --mute-audio. Never export the recording.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

const source = process.argv[2]
const video = ['BI', 'HK', 'FA', 'YY'].includes(source)
const audienceId = '7098890188092456960'
const greetingId = '2884'
const noiseId = '14008000446'
const talkId = '520'
const talkAlbum = '2026sqyjlp-live'
const qiId = 'T10049729365'
const playOnly = ['KW', 'HK', 'QI', 'FA', 'LZ', 'YY'].includes(source)
const hkId = '8564028755979685425'
assert.ok(
  ['BI', 'HK', 'QI', 'FA', 'LZ', 'MG', 'YY', 'ME', 'KG', 'NC', 'QS', 'XM', 'KW', 'QQ', 'FS'].includes(
    source
  ),
  'choose BI, HK, QI, FA, LZ, MG, YY, ME, KG, NC, QS, XM, KW, QQ or FS'
)
const calibrationId = '703874370'
const toneId = '559193200'
const bubbleId = '1037619784'
const qqId = '0043P22f3pTgyL'
const kwId = '81164440'
const sodaId = '7448849953747683344'
const sound = '11574363'
const bvid = 'BV1Jr421W7Xq'
async function adapterPermission(purpose) {
  const { createServer } = await import('vite')
  const dev = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  try {
    if (source === 'YY') {
      const { videoData } = await dev.ssrLoadModule('/src/services/sources/yy/videos.ts')
      const list = await videoData(
        'playlist/get?playlistId=7098204220213551104&size=100',
        AbortSignal.timeout(12000)
      )
      assert.equal(String(list.id), '7098204220213551104')
      assert.equal(Number(list.privacy), 1)
      const t = await videoData('get?id=' + audienceId, AbortSignal.timeout(12000))
      assert.equal(String(t.id), audienceId)
      assert.equal(t.title, 'KCON LA - Kep1er 互动Talk')
      assert.equal(t.content, 'Kep1er 互动Talk')
      assert.ok(list.videos.some((v) => String(v.id) === audienceId && v.title === t.title))
      assert.equal(String(t.fullClip.videoId), audienceId)
      assert.equal(t.requirePayment, false)
      assert.equal(t.fullClip.fullVersion, true)
      assert.equal(Number(t.fullClip.duration), 111.805)
      assert.ok(
        t.fullClip.urls.some((x) => x.url && Number(x.streamType) === 1 && /完整版/.test(x.display))
      )
      assert.ok(t.fullClip.urls.some((x) => x.url && Number(x.streamType) === 5 && /MP3/.test(x.display)))
      assert.ok([t, t.fullClip, ...t.fullClip.urls].every((x) => x.canDownload == null))
      console.log('YY', audienceId, purpose, 'standalone audience talk, no download grant')
      return { title: t.title, duration: Number(t.fullClip.duration) }
    }
    if (source === 'FA') {
      const { load } = await import('cheerio')
      const page = await fetch('https://www.chatcyf.com/topics/' + greetingId + '/', {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000)
      })
      assert.ok(page.ok)
      const $ = load(await page.text())
      const title = $('title').text().trim()
      assert.equal(title, '陈一发儿的高考祝福')
      assert.match($('article').first().text(), /Chenyifaer/)
      const player = $('article video[controls]')
      assert.equal(player.length, 1)
      const url = new URL(player.attr('src'))
      assert.ok(
        url.origin === 'https://cdn.chatcyf.com' &&
          !url.username &&
          !url.password &&
          url.pathname.endsWith('.mp4')
      )
      assert.equal($('article a[download]').length, 0)
      const meta = await fetch(url, {
        method: 'HEAD',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000)
      })
      assert.ok(meta.ok)
      assert.equal(meta.headers.get('content-type'), 'video/mp4')
      assert.equal(meta.headers.get('content-length'), '298045')
      console.log('FA', greetingId, purpose, 'public greeting, no download grant')
      // Independent duration from the original MP4 mvhd box.
      return { title, duration: 13.002 }
    }
    if (source === 'LZ') {
      const { get } = await dev.ssrLoadModule('/src/services/catalogue/catalogue.ts')
      const data = await get(
        'https://www.lizhinb.com/api/v1/music/albums/' + talkAlbum,
        AbortSignal.timeout(12000)
      )
      assert.equal(data.album.slug, talkAlbum)
      assert.match(data.album.description, /歌与歌之间的几段「逼言逼语」/)
      const entry = data.tracks.find((t) => String(t.id) === talkId)
      assert.equal(entry.title, '逼言逼语')
      assert.equal(entry.album, '2026叁缺壹吉隆坡 LIVE')
      assert.equal(entry.artist, '李志')
      assert.equal(Number(entry.seconds), 111.374)
      assert.ok(entry.qualities.includes('standard'))
      assert.equal(entry.canDownload, undefined)
      console.log('LZ', talkId, purpose, 'standard spoken interlude, no download grant')
      return { title: entry.title, duration: Number(entry.seconds) }
    }
    if (source === 'MG') {
      const { miguInfo } = await dev.ssrLoadModule('/src/services/catalogue/miguInfo.ts')
      const t = await miguInfo(noiseId, AbortSignal.timeout(12000))
      assert.equal(String(t.copyrightId), noiseId)
      assert.equal(t.songName, '婴儿哄睡白噪音 羊水声+长嘘声')
      assert.equal(t.singer, '罗亦辰')
      assert.equal(t.length, '00:01:44')
      assert.equal(String(t.needEncrypt), '0')
      assert.equal(String(t.auditionsType), '00')
      assert.equal(String(t.chargeAuditions), '0')
      assert.equal(String(t.isDownload), '0')
      assert.equal(String(t.codeRate.PQ.isCodeRateDownload), '0')
      if (purpose === 'download') {
        const { media } = await dev.ssrLoadModule('/src/services/sources/mg/playback.ts')
        const song = { source, title: t.songName, artist: t.singer, duration: 104, remote: { id: noiseId } }
        await assert.rejects(
          media({ song, id: noiseId, quality: 128000, purpose, signal: AbortSignal.timeout(12000) }),
          { detail: 'audio-download' }
        )
      }
      console.log('MG', noiseId, purpose, 'full playback, download disabled')
      return { title: t.songName, duration: 104 }
    }
    if (source === 'QI') {
      const { qiDirectory } = await dev.ssrLoadModule('/src/services/catalogue/qiDirectory.ts')
      const albumAssetCode = 'P10002735035'
      const album = (await qiDirectory('album/info', { albumAssetCode }, AbortSignal.timeout(12000))).data
      assert.equal(album.albumAssetCode, albumAssetCode)
      assert.equal(album.available, true)
      assert.match(album.introduce, /creating pink noise/i)
      const t = (
        await qiDirectory('song/tracklink', { TSID: qiId, rate: '128' }, AbortSignal.timeout(12000))
      ).data
      assert.equal(t.TSID, qiId)
      assert.equal(t.albumAssetCode, albumAssetCode)
      assert.equal(t.title, '纯粉红噪音 音频循环')
      assert.equal(Number(t.duration), 328)
      assert.equal(Number(t.isVip), 0)
      assert.equal(Number(t.isPaid), 0)
      assert.ok(t.path && t.path !== t.trail_audio_info?.path)
      assert.equal(t.canDownload, undefined)
      console.log('QI', qiId, purpose, 'full public playback, no download grant')
      return { title: t.title, duration: Number(t.duration) }
    }
    if (source === 'HK') {
      const { get } = await dev.ssrLoadModule('/src/services/catalogue/catalogue.ts')
      const page = await get(
        'https://haokan.baidu.com/v?vid=' + hkId + '&_format=json',
        AbortSignal.timeout(12000)
      )
      const t = page.data.apiData.curVideoMeta
      assert.equal(String(t.id), hkId)
      assert.equal(t.title, '40赫兹40Hz声光正弦波（减压放松24）')
      assert.equal(Number(t.duration), 10)
      assert.equal(Number(t.video_status), 0)
      assert.equal(Number(t.is_pay_column), 0)
      assert.ok(!t.is_preview && t.playurl && t.clarityUrl.some((x) => x.key === 'hd' && x.url))
      assert.equal(t.canDownload, undefined)
      console.log('HK', hkId, purpose, 'public player, no download grant')
      return { title: t.title, duration: Number(t.duration) }
    }
    if (source === 'FS') {
      const { fiveSingSound } = await dev.ssrLoadModule('/src/services/integrations/fiveSingApi.ts')
      const detail = await fetch('https://5sing.kugou.com/bz/2213169.html', {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      })
      assert.equal(detail.status, 200)
      const html = await detail.text()
      const title = '早上的鸟叫 很好有环境音 少量水声【音效】'
      assert.ok(html.includes(title) && html.includes('<em>下载设置：</em>允许下载</li>'))
      const { data } = await fiveSingSound('bz', '2213169', AbortSignal.timeout(10000))
      assert.equal(String(data.songid), '2213169')
      assert.equal(data.songtype, 'bz')
      assert.equal(data.songName, title)
      assert.equal(Number(data.lqsize), 411733)
      if (purpose === 'download') {
        const r = await fetch('https://5sservice.kugou.com/song/getPermission?songId=2213169&songType=3', {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(10000)
        })
        assert.equal(r.status, 200)
        const permission = await r.json()
        assert.equal(permission.code, 8)
        assert.equal(permission.success, false)
        console.log('FS permission requires login, expect download refusal')
      }
      // The listing omits duration. Check the active tier's published size
      // and the 128 kbps playback rate against the end of the decoded signal.
      return { title, duration: (Number(data.lqsize) * 8) / 128000 }
    }
    if (source === 'QQ') {
      const { qqDetail } = await dev.ssrLoadModule('/src/services/catalogue/qqTracks.ts')
      const { track } = await qqDetail(qqId, AbortSignal.timeout(10000))
      assert.equal(track.mid, qqId)
      assert.equal(track.title, '1000 Hz')
      assert.equal(track.album.name, 'Audio Tools')
      assert.equal(track.interval, 11)
      assert.equal(track.pay.pay_play, 0)
      assert.equal(track.pay.pay_month, 0)
      console.log('QQ', qqId, purpose, 'free playback, no download grant inferred')
      return { title: track.title, duration: 11 }
    }
    if (source === 'KW') {
      const { kuwoSongs } = await dev.ssrLoadModule('/src/services/search/searchApi.ts')
      const { default: JSON5 } = await import('json5')
      const r = await fetch(kuwoSongs('正弦波', 1), {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000)
      })
      assert.equal(r.status, 200)
      const listing = JSON5.parse(await r.text())
      const row = listing.abslist.find((t) => t.MUSICRID === 'MUSIC_' + kwId)
      assert.equal(row.SONGNAME, '1KHZ正弦波 0dB')
      assert.equal(row.ALBUM, '发烧测试音响CD')
      assert.equal(Number(row.DURATION), 64)
      assert.equal(row.payInfo.cannotOnlinePlay, '0')
      assert.equal(row.payInfo.listen_fragment, '0')
      assert.equal(row.isdownload, '0')
      console.log('KW', kwId, purpose, 'public playback, no download grant')
      return { title: row.SONGNAME, duration: 64 }
    }
    if (source === 'XM') {
      const { program, publicEpisode } = await dev.ssrLoadModule('/src/services/sources/xm/podcast.ts')
      const [track] = await program(bubbleId, AbortSignal.timeout(10000))
      assert.equal(String(track.remote.releaseId), '130624206')
      assert.equal(track.title, 'ASMR 3D泡沫声 温柔细腻的酥麻放松 第11期')
      assert.equal(track.duration, 116)
      const granted = await publicEpisode(track, bubbleId, AbortSignal.timeout(10000), purpose)
      assert.equal(new URL(granted.url).hostname, 'jt.ximalaya.com')
      if (purpose === 'download') assert.equal(granted.recording.id, bubbleId)
      console.log('XM', bubbleId, purpose, 'verified publisher enclosure')
      return { title: track.title, duration: 116 }
    }
    const { requireSource } = await dev.ssrLoadModule('/src/services/sources/registry.ts')
    const { kgTracker } = await dev.ssrLoadModule('/src/services/media/mediaRequests.ts')
    const { checkAudioAccess } = await dev.ssrLoadModule('/src/services/media/mediaPolicy.ts')
    const songs = await requireSource('KG').search('正弦波', 1, AbortSignal.timeout(12000))
    const t = songs.find((t) => String(t.remote?.id) === calibrationId)
    assert.ok(t && !t.restricted && !t.noDownload)
    assert.equal(t.title, '1KHZ正弦波 0dB')
    assert.equal(t.album, '发烧测试音响CD')
    assert.equal(t.duration, 64)
    const { kgMixId, releaseId, hash } = t.remote
    assert.equal(String(kgMixId), calibrationId)
    const r = await kgTracker(
      hash,
      128000,
      AbortSignal.timeout(9000),
      { mix: kgMixId, album: releaseId },
      purpose
    )
    checkAudioAccess(purpose, r)
    assert.equal(Number(r.status), 1)
    assert.equal(Number(r.priv_status), 1)
    assert.ok(r.url?.length && r.hash?.toLowerCase() === hash.toLowerCase())
    assert.equal(Number(r.timeLength), 64)
    assert.ok(Number(r.fileSize) > 0)
    console.log(
      'KG',
      calibrationId,
      purpose,
      'status',
      r.status,
      'privilege',
      r.priv_status,
      'bytes',
      r.fileSize
    )
    return { title: t.title, duration: t.duration, hash }
  } finally {
    await dev.close()
  }
}
async function permission(purpose) {
  if (source === 'QS') {
    const response = await fetch(
      'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + sodaId + '&device_platform=web',
      {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      }
    )
    assert.equal(response.status, 200)
    const data = JSON.parse((await response.text()).replace(/"id":(\d{16,24})/g, '"id":"$1"'))
    const song = data.seo_track.track
    assert.equal(String(song.id), sodaId)
    assert.equal(song.name, 'Sine Wave 1000 Hz')
    assert.equal(song.album.name, 'SPEAKERS & HEADPHONES BREAK IN')
    assert.equal(song.duration, 87000)
    assert.ok(!song.is_trial)
    const level = song.label_info.quality_map.medium
    assert.equal(level.play_detail.need_vip, false)
    assert.equal(level.play_detail.need_purchase, false)
    assert.equal(level.download_detail.need_vip, true)
    assert.equal(song.label_info.only_vip_download, true)
    console.log('QS', sodaId, purpose, 'standard playback allowed, download requires membership')
    return { title: song.name, duration: 87 }
  }
  if (['KG', 'XM', 'QQ', 'KW', 'FS', 'HK', 'QI', 'FA', 'LZ', 'MG', 'YY'].includes(source))
    return adapterPermission(purpose)
  if (source === 'NC') {
    const query = encodeURIComponent(JSON.stringify([{ id: Number(toneId) }]))
    const response = await fetch('https://music.163.com/api/v3/song/detail?c=' + query, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    })
    assert.equal(response.status, 200)
    const reply = await response.json()
    assert.equal(reply.code, 200)
    const [d] = reply.songs
    const [p] = reply.privileges
    assert.equal(String(d.id), toneId)
    assert.equal(d.name, '1000 Hz')
    assert.equal(d.al.name, 'Audio Tools')
    assert.equal(d.dt, 11075)
    assert.equal(p.id, d.id)
    assert.equal(p.st, 0)
    assert.equal(p.fee, 0)
    assert.ok(p.pl >= 128000 && p.dl >= 320000)
    console.log('NC', toneId, purpose, 'play', p.pl, 'download', p.dl)
    // Some masters have standard and higher MP3, with no exhigh file.
    assert.equal(d.l.br, 128000)
    const expected = d.h?.br ?? d.m?.br
    assert.ok(expected === 320000 || expected === 192000)
    return { title: d.name, duration: d.dt / 1000, expected }
  }
  if (!video) {
    const response = await fetch('https://www.missevan.com/sound/getsound?soundid=' + sound, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    })
    assert.equal(response.status, 200)
    const reply = await response.json()
    const d = reply.info.sound
    assert.equal(String(d.id), sound)
    assert.equal(d.soundstr, '猫叫')
    assert.match(d.intro, /是小奶猫/)
    assert.equal(Number(d.duration), 3768)
    assert.equal(Number(d.download), 1)
    console.log('ME', sound, 'permission', d.download, 'ms', d.duration)
    return { title: d.soundstr, duration: 3.768 }
  }
  const response = await fetch('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.code, 0)
  const d = result.data
  assert.equal(d.bvid, bvid)
  assert.equal(d.copyright, 1)
  assert.equal(d.pages.length, 1)
  assert.match(d.desc, /1000Hz正弦波信号/)
  assert.match(d.title, /1000Hz测试音频/)
  assert.equal(d.rights.download, 1)
  assert.equal(d.rights.pay, 0)
  assert.equal(d.duration, 61)
  console.log('BI', bvid, 'permission', d.rights.download, 'seconds', d.duration)
  return d
}

const info = await permission('play')
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-calibration-'))
const folder = join(profile.path, 'download')
mkdirSync(folder)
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
  volume: 0.01,
  speed: source === 'QI' ? 2 : ['XM', 'LZ', 'MG', 'YY'].includes(source) ? 1.5 : 1,
  output: 'browser',
  playQuality: source === 'NC' ? 320000 : 128000,
  downloadQuality: 128000,
  preferLossless: false,
  autoUpgrade: false,
  downloadAfter: 'none',
  reduce: true
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({ version: 1, folder, data: {}, lists: [], queue: [], prefs })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const start = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
let app = await start()
verification: try {
  // The official Missevan player is a separate WebContentsView. Observe
  // the result of the app's existing transport poll, never modify it.
  if (source === 'ME')
    await app.evaluate(({ app }) => {
      const observation = (globalThis.officialSignal = {
        started: false,
        ended: false,
        ticks: 0,
        position: 0,
        duration: 0
      })
      app.on('web-contents-created', (_e, wc) => {
        wc.on('media-started-playing', () => {
          if (wc.getURL() === 'https://www.missevan.com/sound/player?id=11574363')
            observation.started = true
        })
        const run = wc.executeJavaScript.bind(wc)
        wc.executeJavaScript = async (...args) => {
          const result = await run(...args)
          if (
            wc.getURL() === 'https://www.missevan.com/sound/player?id=11574363' &&
            args[0].includes('lm.me.transport')
          ) {
            if (result === 'ended') observation.ended = true
            else if (Array.isArray(result) && result[2] && result[0] > observation.position) {
              observation.ticks++
              observation.position = result[0]
              observation.duration = result[1]
            }
          }
          return result
        }
      })
    })
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const state = await read()
  for (const k of ['autoSwitch', 'downloadSwitch', 'javaResolvers', 'preload', 'diskCache', 'memoryReplay'])
    assert.equal(state.prefs[k], false)
  if (source === 'NC') {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    for (const [page, key, target] of [
      ['playback', 'playQuality', 128000],
      ['downloads', 'downloadQuality', 320000]
    ]) {
      await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
      const select = w.locator('[data-pref="' + key + '"]:visible select').first()
      assert.notEqual(await select.inputValue(), String(target))
      await select.selectOption(String(target))
      assert.equal((await read()).prefs[key], target)
    }
    assert.equal((await read()).prefs.playQuality, 128000)
  }
  if (video) {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    for (const [page, key] of [
      ['playback', 'mvQuality'],
      ['downloads', 'mvDownloadQuality']
    ]) {
      await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
      await w
        .locator('[data-pref="' + key + '"]:visible')
        .first()
        .getByRole('button', { name: '480p', exact: true })
        .click()
      assert.equal((await read()).prefs[key], 480)
    }
  }
  const id = {
    BI: bvid,
    FA: greetingId,
    MG: noiseId,
    YY: audienceId,
    LZ: talkId,
    HK: hkId,
    QI: qiId,
    KG: calibrationId,
    NC: toneId,
    ME: sound,
    QS: sodaId,
    XM: bubbleId,
    QQ: qqId,
    KW: kwId,
    FS: 'bz_2213169'
  }[source]
  const t = await w.evaluate(
    async ({ source, id, video, talkAlbum }) => {
      const api = window.light
      async function find() {
        if (source === 'YY') return api.discover('mv', 'https://www.yinyuetai.com/watch/' + id, 1, source)
        if (source === 'FA') return api.discover('mvTop', '', 1, source)
        if (source === 'LZ') return api.discover('albumId', talkAlbum, 1, source)
        if (source === 'HK') return api.discover('mv', 'https://hksp.baidu.com/v?vid=' + id, 1, source)
        if (source === 'BI') return api.discover('biliInfoId', id, 1, source)
        if (source === 'XM') return api.discover('programSearch', 'id:' + id, 1, source)
        if (source === 'ME') return api.discover('programSearch', '猫叫', 1, source)
        const term = {
          QI: id,
          MG: '婴儿哄睡白噪音',
          FS: '环境音效',
          KG: '正弦波',
          KW: '正弦波',
          QS: 'Sine Wave 1000 Hz',
          NC: '1000Hz',
          QQ: '1000Hz'
        }[source]
        const songs = await api.search(term, source, 1)
        if (source === 'QS' && !songs.some((t) => t.resourceId === id))
          return api.discover('albumId', '7448849871426144273', 1, source)
        return { songs }
      }
      const page = await find()
      return page.songs.find((t) => !!t.video === video && t.resourceId === id && t.source === source)
    },
    { id, source, video, talkAlbum }
  )
  assert.ok(t && !t.restricted && (playOnly || !t.noDownload), 'no eligible native entry')
  assert.equal(t.title, info.title)
  if (source === 'MG') assert.equal(t.artist, '罗亦辰')
  if (source === 'FA') assert.equal(t.artist, 'Chenyifaer')
  if (source === 'LZ') assert.equal(t.album, '2026叁缺壹吉隆坡 LIVE')
  if (source === 'KG' || source === 'KW') assert.equal(t.album, '发烧测试音响CD')
  if (source === 'NC' || source === 'QQ') assert.equal(t.album, 'Audio Tools')
  console.log('verified entry', t.duration)
  await w.evaluate(() => {
    const meter = (window.calibration = { ended: 0, duration: 0, frames: 0 })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener(
        'ended',
        () => {
          meter.ended = this.currentTime
          meter.duration = this.duration
          meter.frames = this.getVideoPlaybackQuality?.().totalVideoFrames || 0
        },
        { once: true }
      )
      return play.apply(this, args)
    }
  })
  const beforePlay = await read()
  if (source === 'YY') {
    const limited = await send({ type: 'play', ids: [t.id] })
    assert.equal(limited, '音悦台没有符合当前画质上限的完整视频')
    const after = await read()
    assert.equal(after.current, beforePlay.current)
    assert.equal(after.playing, beforePlay.playing)
    assert.equal(readdirSync(folder).length, 0)
    await w.locator('.pref-grid nav [data-page="playback"]').click()
    await w
      .locator('[data-pref="mvQuality"]:visible')
      .first()
      .getByRole('button', { name: '1080p', exact: true })
      .click()
    const { prefs } = await read()
    assert.equal(prefs.mvQuality, 1080)
    assert.equal(prefs.mvDownloadQuality, 480)
    console.log('YY 480p no full video, playback unchanged, retry at 1080p')
  }
  const failure = await send({ type: 'play', ids: [t.id] })
  if (source === 'YY' && failure) {
    // A public catalogue row may outlive the CDN file. Do not count a
    // successful error-handling check as a playback or download result.
    assert.ok(
      ['音悦台视频地址已失效，原播放状态已保留', '来源证书验证失败，连接已停止'].includes(failure),
      'unexpected YY failure ' + String(failure).replace(/[^\u4e00-\u9fff，。]/gu, '').slice(0, 48)
    )
    const after = await read()
    assert.equal(after.current, beforePlay.current)
    assert.equal(after.playing, beforePlay.playing)
    assert.equal(readdirSync(folder).length, 0)
    await permission('download')
    console.log('YY blocked', failure, 'playback unchanged, no download requested')
    break verification
  }
  assert.ok(!failure, 'native playback request rejected')
  let peak = 0,
    clock = 0,
    ticks = 0,
    report,
    audioQuality,
    requested,
    returned
  // Keep the startup budget separate from the duration of the longer noise sample.
  const polls = Math.max(400, Math.ceil((info.duration / (video ? 1 : prefs.speed) + 15) * 4))
  for (let i = 0; i < polls; i++) {
    await w.waitForTimeout(250)
    const p = await w.evaluate(async () => {
      const s = await window.light.initial()
      const v = document.querySelector('video')
      const d = document.querySelector('#audio-system')?.dataset
      return {
        playing: s.playing,
        failed: !!s.error,
        other: s.actualSource,
        audioQuality: s.actualQuality,
        id: s.queue.find((q) => q.key === s.current)?.id,
        peak: Number(d?.peak),
        time: Number(d?.clock),
        request: s.biliDelivery?.requested,
        quality: s.biliDelivery?.returned,
        report: window.calibration,
        frames: v?.getVideoPlaybackQuality().totalVideoFrames
      }
    })
    assert.ok(!p.other || p.other === source)
    if (p.failed) throw Error('native playback failed')
    report = p.report
    if (report.ended) break
    if (
      source === 'ME' &&
      !p.playing &&
      ticks &&
      (await app.evaluate(() => globalThis.officialSignal.ended))
    )
      break
    if (p.playing) {
      assert.equal(p.id, t.id)
      if (p.time > clock) {
        clock = p.time
        ticks++
      }
      peak = Math.max(peak, p.peak || 0)
      if (p.audioQuality) audioQuality = p.audioQuality
      if (p.request) {
        requested = p.request
        returned = p.quality
      }
    }
    if (i % 40 === 8) console.log(source, 'playback', clock, ticks, p.frames, peak, requested, returned)
  }
  if (source === 'ME' && !report.ended) {
    const player = await app.evaluate(() => globalThis.officialSignal)
    console.log('ME official player', player)
    assert.ok(player.started && player.ended && player.ticks > 5 && ticks > 5)
    assert.ok(
      Math.abs(player.duration - info.duration) < 0.25 && Math.abs(player.position - player.duration) < 0.3
    )
  } else {
    console.log(source, 'end', report, clock, ticks, peak, requested, returned)
    if (source === 'FS') assert.match(audioQuality, /12[6789] kbps/)
    if (source === 'NC') {
      console.log('NC playback quality', audioQuality)
      assert.match(audioQuality, /12[78-9] kbps/)
    }
    assert.ok(peak > 0 && ticks > (video ? 20 : 5))
    if (video) assert.ok(report.frames > 0)
    if (source === 'BI') {
      assert.equal(requested, 32)
      assert.ok(returned > 0 && returned <= 32)
    }
    assert.ok(
      Math.abs(report.ended - report.duration) < 0.25 && Math.abs(report.ended - info.duration) < 1.1
    )
  }
  await send({ type: 'stop' })
  const fresh = await permission('download')
  if (source === 'KG') assert.ok(fresh.hash === info.hash)
  if (source === 'BI') assert.equal(info.cid, fresh.cid)
  if (playOnly) {
    assert.equal(readdirSync(folder).length, 0)
    console.log(source, 'no download requested, no grant')
  } else {
    await send({ type: 'download', id: t.id })
    let job
    for (let i = 0; i < 120; i++) {
      await w.waitForTimeout(500)
      job = (await read()).jobs.find((j) => (j.trackId || j.id) === t.id)
      if (job && !job.busy && ['已完成', '失败', '已跳过'].includes(job.state)) break
    }
    console.log(source, 'download', job?.state, job?.actualQuality, job?.bytes, job?.total, job?.integrity)
    if (source === 'QS' || source === 'QQ' || source === 'FS' || source === 'MG') {
      assert.equal(job?.state, '失败')
      assert.ok(/下载/.test(job.reason || job.error))
      assert.equal(job.bytes, 0)
      assert.equal(readdirSync(folder).length, 0)
      console.log(source, 'download denied, zero bytes and zero files')
    } else if (
      source === 'ME' &&
      job?.state === '失败' &&
      /受保护的分段音轨/.test(job.reason || job.error)
    ) {
      assert.equal(job.bytes, 0)
      assert.equal(readdirSync(folder).length, 0)
      console.log('ME download unavailable: protected segments, zero files')
    } else {
      assert.equal(job?.state, '已完成')
      assert.equal(job.bytes, job.total)
      assert.equal(job.integrity, 'ok')
      const files = readdirSync(folder, { recursive: true }).filter((f) =>
        video ? f.endsWith('.mp4') : /\.(mp3|aac|ogg|m4a|flac|wav)$/i.test(f)
      )
      assert.equal(files.length, 1)
      const file = join(folder, files[0])
      const { format } = await parseFile(file, { duration: true })
      const size = statSync(file).size
      console.log(source, 'saved', size, format.duration, format.hasVideo, format.hasAudio)
      assert.ok(size > 0)
      if (source === 'NC') {
        console.log('NC requested, listed, file', job.requested, fresh.expected, format.bitrate)
        assert.equal(job.requested, 320000)
        assert.equal(job.actualSource, 'NC')
        assert.ok(Math.abs(format.bitrate - fresh.expected) < 3000)
      }
      if (video) {
        assert.ok(format.hasVideo && format.hasAudio)
        assert.equal(job.actualQuality, 'MP4 · 480p')
      }
      await w.evaluate(() => {
        const input = document.createElement('input')
        input.type = 'file'
        input.id = 'check-saved'
        input.hidden = true
        document.body.append(input)
      })
      const input = w.locator('#check-saved')
      await input.setInputFiles(file)
      const decoded = await input.evaluate(async (el, video) => {
        const url = URL.createObjectURL(el.files[0])
        const player = document.createElement(video ? 'video' : 'audio')
        const ctx = new AudioContext()
        const analyser = ctx.createAnalyser()
        ctx.createMediaElementSource(player).connect(analyser)
        try {
          player.src = url
          player.playbackRate = 2
          await ctx.resume()
          await player.play()
          let peak = 0
          const samples = new Float32Array(2048)
          for (let i = 0; i < 600 && !player.ended && !player.error; i++) {
            await new Promise((resolve) => setTimeout(resolve, 100))
            analyser.getFloatTimeDomainData(samples)
            peak = Math.max(peak, ...samples)
          }
          return {
            ended: player.ended,
            duration: player.currentTime,
            frames: player.getVideoPlaybackQuality?.().totalVideoFrames || 0,
            peak
          }
        } finally {
          player.pause()
          await ctx.close()
          URL.revokeObjectURL(url)
        }
      }, video)
      console.log(source, 'decoded', decoded)
      assert.ok(decoded.ended && decoded.peak > 0 && (!video || decoded.frames > 0))
      assert.ok(Math.abs(decoded.duration - (report.duration || info.duration)) < 0.4)
      if (video || source === 'NC') {
        await app.close()
        app = await start()
        const restarted = await app.firstWindow()
        await restarted.locator('main').waitFor()
        const restored = await restarted.evaluate(() => window.light.initial())
        if (video) {
          assert.equal(restored.prefs.mvQuality, 480)
          assert.equal(restored.prefs.mvDownloadQuality, 480)
          console.log('BI resolution limits retained')
        } else {
          assert.equal(restored.prefs.playQuality, 128000)
          assert.equal(restored.prefs.downloadQuality, 320000)
          console.log('NC independent preferences retained')
        }
      }
    }
  }
} finally {
  await app.close()
}
