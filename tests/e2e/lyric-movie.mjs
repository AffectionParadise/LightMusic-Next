// 真实本地解码、渲染和封装，禁止使用默认音乐资料或扬声器。
import { bundledMediaEnv } from '../../src/main/playback/mediaRuntime.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  openSync,
  readSync,
  closeSync,
  readdirSync,
  statSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const dir = mkdtempSync(join(tmpdir(), 'lm-export-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const gst = resolve('resources/gstreamer')
const run = (args) =>
  execFileSync(join(gst, 'bin/gst-launch-1.0.exe'), ['-q', ...args], {
    cwd: dir,
    windowsHide: true,
    env: bundledMediaEnv(resolve('resources'), dir)
  })
let app
try {
  const id = 'c'.repeat(64),
    duration = process.argv.includes('--long') ? 240 : 32
  const stamp = (t) =>
    '[' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + (t % 60).toFixed(2).padStart(5, '0') + ']'
  const filename = '晨光 #1.wav',
    path = join(dir, filename)
  writeFileSync(path, guideWave(duration))
  writeFileSync(
    join(dir, '晨光 #1.lrc'),
    '[00:00.00]风从林间吹过\n[00:05.00]每一段旅程都有新的故事\n[00:15.00]沿着山路向前\n[00:25.00]远处传来清脆的歌声\n' +
      Array.from(
        { length: Math.floor((duration - 26) / 5) },
        (_, i) => stamp(30 + 5 * i) + (i % 2 ? '清晨的第一束阳光穿过树梢' : '听风吹过远处的田野') + '\n'
      ).join('') +
      stamp(duration - 1.5) +
      '下次再见\n'
  )
  writeFileSync(
    join(dir, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        [id]: {
          id,
          path,
          filename,
          title: '晨光 · 录音室版',
          artist: '合成样本',
          format: 'WAV',
          duration,
          qualityChecked: true
        }
      },
      lists: [{ id: 'local', title: '本地音乐', kind: 'local', ids: [id] }],
      queue: [{ id, key: 'demo' }],
      current: 'demo',
      prefs: {
        language: 'zh',
        autoResume: false,
        autoCheckUpdates: false,
        onlineLyrics: false,
        hotSearch: false,
        output: 'browser',
        wordByWord: false
      }
    })
  )
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const destination = async (file, input = path) =>
    app.evaluate(
      ({ dialog }, { path, output }) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: output })
      },
      { path: input, output: join(dir, file) }
    )
  const win = await app.browserWindow(page)
  const resize = (width, height) =>
    win.evaluate((w, [width, height]) => w.setContentSize(width, height), [width, height])
  const panel = page.locator('.lyric-movie')
  const click = (label) => panel.getByRole('button', { name: label, exact: true }).click()
  const status = panel.locator('.movie-actions [role=status]')
  const shot = async (name) => {
    const base = process.env.LIGHTMUSIC_SHOTS
    if (!base) return
    await panel.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
    await page
      .locator('.settings .dialog')
      .screenshot({ path: join(base, name + '.png'), animations: 'disabled' })
  }
  await page.waitForFunction(async () => (await window.light.initial()).lines.length >= 5)
  await resize(1150, 900)
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  await page.locator('.pref-grid nav [data-page=lyrics]').click()
  await panel.locator('canvas').waitFor()
  await click('预览歌词动效')
  await click('停止预览')
  await click('当前歌曲')
  await shot('movie-whole')
  await destination('whole.mov')
  const wall = Date.now()
  await click('导出透明视频')
  await status.filter({ hasText: /已保存|失败|短于|解码|已取消/ }).waitFor()
  assert.equal(await status.textContent(), '已保存')
  const size = statSync(join(dir, 'whole.mov')).size
  console.log('Export duration in ms', Date.now() - wall, 'bytes', size)
  if (duration === 240) assert.ok(size > 512 * 1024 * 1024)
  run([
    'filesrc',
    'location=whole.mov',
    '!',
    'qtdemux',
    'name=demux',
    'demux.audio_0',
    '!',
    'queue',
    '!',
    'audio/x-raw,format=S16LE,channels=2,rate=48000',
    '!',
    'filesink',
    'location=audio.raw',
    'demux.video_0',
    '!',
    'queue',
    '!',
    'avdec_qtrle',
    '!',
    'videoconvert',
    '!',
    'videoscale',
    '!',
    'video/x-raw,width=160,height=90,format=RGBA',
    '!',
    'filesink',
    'location=scaled.rgba'
  ])
  const audio = readFileSync(join(dir, 'audio.raw'))
  const scaled = join(dir, 'scaled.rgba')
  assert.equal(audio.length, duration * 48000 * 4)
  assert.ok(audio.subarray(-48000).some((b) => b > 0))
  const frame = 160 * 90 * 4
  assert.equal(statSync(scaled).size, duration * 24 * frame)
  const last = Buffer.alloc(frame)
  const fd = openSync(scaled, 'r')
  try {
    assert.equal(readSync(fd, last, 0, frame, (duration * 24 - 12) * frame), frame)
  } finally {
    closeSync(fd)
  }
  assert.equal(last[3], 0)
  assert.ok(last.some((v, i) => i % 4 === 3 && v > 0 && v < 255))
  assert.equal((await page.evaluate(() => window.light.initial())).playing, false)
  console.log(
    'PASS whole',
    duration,
    's /',
    duration * 24,
    'video frames, final caption,',
    audio.length / 4,
    'stereo samples and paused player'
  )
  await click('ProRes 4444')
  await shot('movie-prores')
  await click('自选片段')
  const edit = '剪辑 #1 ! 透明.mov'
  await destination(edit)
  await click('导出透明视频')
  await status.filter({ hasText: /已保存|失败|短于|解码|已取消/ }).waitFor()
  assert.equal(await status.textContent(), '已保存')
  const clip = readFileSync(join(dir, edit))
  assert.ok(clip.includes('ap4h') && clip.includes('icpf'))
  writeFileSync(join(dir,'edit.mov'),clip)
  run([
    'filesrc','location=edit.mov','!','qtdemux','name=demux',
    'demux.audio_0','!','queue','!','filesink','location=edit.raw',
    'demux.video_0','!','queue','!','avdec_prores','!','videoconvert','!','videoscale',
    '!','video/x-raw,width=160,height=90,format=RGBA','!','filesink','location=edit.rgba'
  ])
  const rgba = readFileSync(join(dir,'edit.rgba'))
  assert.equal(rgba.length,240*frame)
  const sample = rgba.subarray(frame*24,frame*25)
  assert.equal(sample[3],0)
  assert.ok(sample.some((v,i)=>i%4===3 && v>0 && v<255))
  assert.ok(readFileSync(join(dir,'edit.raw')).equals(audio.subarray(0,48000*4*10)))
  assert.ok(!readdirSync(dir).some(name=>name.startsWith('.lightmusic-movie-')))
  console.log('PASS ProRes 4444 alpha, 240 frames, identical 10 s PCM and cleanup')
  await click('导出透明视频')
  await status.filter({hasText:'正在编码 ProRes 4444'}).waitFor()
  await click('取消导出')
  await status.filter({hasText:'已取消'}).waitFor()
  assert.ok(readFileSync(join(dir,edit)).equals(clip))
  assert.ok(!readdirSync(dir).some(name=>name.startsWith('.lightmusic-movie-')))
  console.log('PASS cancel during ProRes transcode and keep previous MOV')
  await click('VP9')
  assert.equal(await panel.locator('.movie-tags span').first().textContent(), 'WebM')
  await shot('movie-webm')
  await destination('lyrics.webm')
  await click('导出透明视频')
  await status.filter({hasText:/已保存|失败|短于|解码|已取消/}).waitFor()
  assert.equal(await status.textContent(), '已保存')
  const webm = readFileSync(join(dir,'lyrics.webm'))
  run([
    'filesrc','location=lyrics.webm','!','matroskademux','name=d',
    'd.audio_0','!','queue','!','opusdec','!','filesink','location=opus.raw',
    'd.video_0','!','queue','!','vp9dec','!','videoscale','!',
    'video/x-raw,width=160,height=90,format=I420','!','filesink','location=webm.i420'
  ])
  assert.equal(statSync(join(dir,'webm.i420')).size, 240 * 160 * 90 * 1.5)
  const opus = readFileSync(join(dir,'opus.raw'))
  assert.equal(opus.length, 48000 * 4 * 10)
  assert.ok(opus.subarray(48000,96000).some(b => b > 0))
  // 独立 Chromium 解码器前后跳转后均须恢复透明度，禁止把本地路径传给渲染进程。
  const proof = await app.evaluate(async ({BrowserWindow}, bytes) => {
    const w = new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
    try {
      await w.loadURL('about:blank')
      return await w.webContents.executeJavaScript(`(async () => {
        const v = document.createElement('video')
        v.muted = true
        const c = document.createElement('canvas')
        const ctx = c.getContext('2d',{willReadFrequently:true})
        const wait = event => new Promise((resolve,reject) => {
          const timer = setTimeout(() => reject(new Error(event)),5000)
          v['on'+event] = () => {clearTimeout(timer); resolve()}
          v.onerror = () => {clearTimeout(timer); reject(new Error('decode'))}
        })
        const ready = wait('loadeddata')
        v.src = 'data:video/webm;base64,${bytes}'
        await ready
        c.width = v.videoWidth
        c.height = v.videoHeight
        const checks = []
        for (const t of [7.2,1.1,4.1,7.2]) {
          const seek = wait('seeked')
          v.currentTime = t
          await seek
          ctx.clearRect(0,0,c.width,c.height)
          ctx.drawImage(v,0,0)
          const data = ctx.getImageData(0,0,c.width,c.height).data
          let partial = 0, solid = 0, weight = 0
          for (let p=3;p<data.length;p+=4) {
            if (data[p] > 0 && data[p] < 255) partial++
            if (data[p] >= 245) solid++
            weight += data[p]
          }
          checks.push([data[3],partial,solid,weight])
        }
        return [v.duration,c.width,c.height,checks]
      })()`)
    } finally {
      w.destroy()
    }
  }, webm.toString('base64'))
  assert.deepEqual(proof.slice(0,3),[10,1280,720])
  const checks = proof[3]
  assert.deepEqual(checks[0],checks[3])
  assert.notEqual(checks[0][3],checks[1][3])
  assert.ok(checks.every(([clear,partial,solid])=>clear===0 && partial>0 && solid>0), JSON.stringify(checks))
  console.log('PASS WebM VP9, 240 frames, 480000 stereo Opus samples and Chromium alpha after seeks', checks)
  await click('导出透明视频')
  await status.filter({hasText:'正在编码透明 WebM'}).waitFor()
  await click('取消导出')
  await status.filter({hasText:'已取消'}).waitFor()
  assert.ok(readFileSync(join(dir,'lyrics.webm')).equals(webm))
  assert.ok(!readdirSync(dir).some(name => name.startsWith('.lightmusic-vp9-')))
  console.log('PASS cancelled VP9 and kept existing WebM')
  await click('QTRLE')
  await click('整首歌曲')
  await click('竖屏 9∶16')
  await click('居中')
  await click('60 FPS')
  await click('自选片段')
  await click('选择文件')
  writeFileSync(join(dir, 'alternate.wav'), guideWave(11))
  run([
    'filesrc',
    'location=alternate.wav',
    '!',
    'wavparse',
    '!',
    'audioconvert',
    '!',
    'flacenc',
    '!',
    'filesink',
    'location=alternate.flac'
  ])
  await destination('custom.mov', join(dir, 'alternate.flac'))
  await click('导出透明视频')
  await status.filter({ hasText: /已保存|失败|短于|解码|已取消/ }).waitFor()
  assert.equal(await status.textContent(), '已保存')
  const custom = readFileSync(join(dir, 'custom.mov'))
  assert.ok(custom.includes('sowt'))
  assert.equal(custom.readUInt32BE(custom.indexOf('stts') + 12), 10 * 60)
  await click('整首歌曲')
  await click('1080p')
  await destination('protected.mov')
  writeFileSync(join(dir, 'protected.mov'), 'existing')
  await click('导出透明视频')
  await panel.locator('[role=progressbar]:not([aria-valuenow="0"])').waitFor()
  await click('取消导出')
  await status.filter({ hasText: '已取消' }).waitFor()
  assert.equal(readFileSync(join(dir, 'protected.mov'), 'utf8'), 'existing')
  assert.equal(
    readdirSync(dir).some((name) => name.endsWith('.part')),
    false
  )
  console.log('PASS FLAC file picker, 60 FPS portrait, custom range, cancel and retain existing file')
  await page.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', reduce: true } })
  )
  await resize(690, 520)
  await panel.getByText('Full song', { exact: true }).waitFor()
  await shot('movie-narrow')
  await page.waitForFunction(() => {
    const bar = document.querySelector('.pref-anchors')
    const selected = bar?.querySelector('[aria-current="location"]')
    if (selected?.textContent !== 'Transparent lyric video') return false
    const bounds = bar.getBoundingClientRect()
    const tab = selected.getBoundingClientRect()
    return bounds.left <= tab.left + 1 && tab.right <= bounds.right + 1
  })
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  assert.deepEqual(errors, [])
  console.log('PASS narrow English and reduced motion')
  for(const en of [true,false]){
    await page.evaluate(en=>window.light.send({type:'settings',patch:{language:en?'en':'zh',languageSystem:false}}),en)
    for(const zoom of [1,1.25,1.5,1.75,2]){
      await win.evaluate((w,k)=>w.webContents.setZoomFactor(k),zoom)
      await page.waitForTimeout(280)
      for (const codec of ['ProRes 4444','VP9','QTRLE']) {
        await click(codec)
        const button = panel.getByRole('button',{name:codec,exact:true})
        await button.evaluate(el=>el.closest('.segment-setting').scrollIntoView({block:'center',behavior:'instant'}))
        const problems = await panel.evaluate(root=>[root,...root.querySelectorAll(
          '.segment-setting, .segments, button, .movie-actions, .movie-meta, .movie-note'
        )].filter(n=>n.clientWidth && !n.closest('[inert]') &&
          (n.scrollWidth>n.clientWidth+1 || n.tagName==='BUTTON' && n.scrollHeight>n.clientHeight+2)
        ).map(n=>[n.className,n.textContent.slice(0,18),n.clientWidth,n.scrollWidth]))
        assert.deepEqual(problems,[],(en?'en':'zh')+' '+zoom+' '+codec+' '+JSON.stringify(problems.slice(0,3)))
        const visible = await button.evaluate(el => {
          const row = el.closest('.segment-setting')
          const items = [...row.querySelectorAll('button')]
          const hit = items.every(item => {
            const r = item.getBoundingClientRect()
            return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 &&
              item.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          })
          const y = items.map(item=>item.getBoundingClientRect().y)
          // 允许 ProRes 4444 在空格处折行，不能把任一编码名从单词中间截开。
          const broken = items.filter(item => {
            const label = item.querySelector('.segment-label')
            const range = document.createRange()
            range.selectNodeContents(label)
            return range.getClientRects().length > label.textContent.trim().split(/\s+/).length
          }).map(item => item.textContent)
          return { hit, rows: new Set(y).size, selected:el.getAttribute('aria-pressed'), broken }
        })
        assert.deepEqual(visible,{hit:true,rows:1,selected:'true',broken:[]},(en?'en':'zh')+' '+zoom+' '+codec)
        if (codec==='VP9' && zoom===2 && process.env.LIGHTMUSIC_SHOTS) {
          const png = await win.evaluate(async win => (await win.capturePage()).toPNG().toString('base64'))
          writeFileSync(join(process.env.LIGHTMUSIC_SHOTS,en ? 'movie-vp9-en.png' : 'movie-vp9-zh.png'), Buffer.from(png,'base64'))
        }
      }
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS codec controls at five zoom levels, both languages')
} finally {
  await app?.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
