// Public calibration, environmental and speech samples. Check the live
// catalogue and current grant before playing. Never substitute another ID.
import assert from 'node:assert/strict'

const audienceId = '7098890188092456960'
const greetingId = '2884'
const noiseId = '14008000446'
const talkId = '520'
const talkAlbum = '2026sqyjlp-live'
const qiId = 'T10049729365'
const hkId = '8564028755979685425'
const calibrationId = '703874370'
const toneId = '559193200'
const bubbleId = '1037619784'
const qqId = '0043P22f3pTgyL'
const kwId = '81164440'
const sodaId = '7448849953747683344'
const sound = '11574363'
const bvid = 'BV1Jr421W7Xq'

async function adapterPermission(source, purpose) {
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
      return { title: track.title, duration: 11, albumId: track.album.mid }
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
async function permission(source, purpose) {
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
    return adapterPermission(source, purpose)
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
  if (source === 'ME') {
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

export function nativeSample(source) {
  const video = ['BI', 'HK', 'FA', 'YY'].includes(source)
  const playOnly = ['KW', 'HK', 'QI', 'FA', 'LZ', 'YY'].includes(source)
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
  assert.ok(id, 'Choose a supported non-musical sample')
  async function find(w, info, { checkDownload = false, albumPage = 0 } = {}) {
    const t = await w.evaluate(
      async ({ source, id, video, talkAlbum, albumId, albumPage }) => {
        const api = window.light
        async function find() {
          if (source === 'QQ' && albumPage) return api.discover('albumId', albumId, albumPage, source)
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
      { id, source, video, talkAlbum, albumId: info.albumId, albumPage }
    )
    assert.ok(t && !t.restricted && (!checkDownload || playOnly || !t.noDownload), 'no eligible native entry')
    assert.equal(t.title, info.title)
    if (source === 'MG') assert.equal(t.artist, '罗亦辰')
    if (source === 'FA') assert.equal(t.artist, 'Chenyifaer')
    if (source === 'LZ') assert.equal(t.album, '2026叁缺壹吉隆坡 LIVE')
    if (source === 'KG' || source === 'KW') assert.equal(t.album, '发烧测试音响CD')
    if (source === 'NC' || source === 'QQ') assert.equal(t.album, 'Audio Tools')
    return t
  }
  async function observeOfficial(app) {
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
          wc.once('media-started-playing', () => {
            if (wc.getURL() === 'https://www.missevan.com/sound/player?id=11574363')
              Object.assign(observation, { started: true, ended: false, ticks: 0, position: 0, duration: 0 })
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
  }
  return { id, video, playOnly, find, observeOfficial, permission: purpose => permission(source, purpose) }
}
