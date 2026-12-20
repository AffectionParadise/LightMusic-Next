import { answerPrompt } from '../helpers/decision.mjs'
import '../helpers/test-output.mjs'
import { sample } from '../helpers/hls-sample.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import assert from 'node:assert/strict'
const temp = mkdtempSync(join(tmpdir(), '轻音 数据 '))
const app = await electron.launch({
  executablePath: process.env.PACKAGED_EXE || undefined,
  args: [...(process.env.PACKAGED_EXE ? [] : [resolve('.')]), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: temp }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  await w.waitForSelector('main', { timeout: 30000 })
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  await w.getByRole('button',{name:'主菜单',exact:true}).click()
  await w.getByText('播客订阅',{exact:true}).click()
  const feedPanel=w.getByRole('dialog',{name:'播客订阅'})
  await feedPanel.getByLabel('RSS / Atom').waitFor()
  assert.ok(await send({type:'podcast',action:'add',id:'https://127.0.0.1/rss'}))
  await feedPanel.locator('[data-tip="关闭"]').click()
  const choose = (path) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
    }, path)
  assert.match(await send({ type: 'restore' }), /尚无导入前备份/)
  const file = join(temp, '主题.lmt')
  await choose(file)
  assert.equal(await send({ type: 'exportTheme' }), '')
  assert.equal(await send({ type: 'importTheme' }), '')
  assert.equal((await read()).themes.length, 1)
  await choose(temp)
  await send({ type: 'exportFolder' })
  assert.match(await send({ type: 'themeFolder' }), /导入 1 个主题/)
  assert.equal((await read()).themes.length, 2)
  console.log('LMT + custom folder roundtrip OK')
  const button = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await button('主题与配色')
  const backgroundOutput = join(temp, 'theme-background.png')
  await choose(backgroundOutput)
  await button('导出主题背景')
  await w.locator('[data-tip="图片已保存"]').first().waitFor()
  assert.equal(readFileSync(backgroundOutput).subarray(1, 4).toString(), 'PNG')
  console.log('PASS active theme artwork saved as PNG')
  await button('复制并编辑')
  await w.getByLabel('主题名称').fill('沿岸测试')
  await w.locator('[data-color="accent"]').click()
  await w.getByLabel('HEX', { exact: true }).fill('#c8b9f8')
  await button('选定颜色')
  await w.waitForFunction(
    () => document.querySelector('main').style.getPropertyValue('--accent') === '#c8b9f8'
  )
  await button('保存并应用')
  await w.waitForFunction(async () => (await window.light.initial()).themes.length === 3)
  const copied = (await read()).prefs.theme
  assert.equal((await read()).themes.find((t) => t.id === copied).zh, '沿岸测试')
  await send({ type: 'starTheme', id: copied })
  await send({ type: 'archiveTheme', id: copied })
  assert.equal((await read()).prefs.theme, 'default')
  await send({ type: 'archiveTheme', id: copied })
  assert.deepEqual((await read()).themeArchive, [])
  assert.ok((await read()).themeStars.includes(copied))
  console.log('Theme preview, editing, favorites and restore OK')
  const config = join(temp, 'config.lmd')
  const fixture = {
    playMode: 104,
    volume: 34,
    localPlaylists: [
      {
        localPlaylistIsDefault: true,
        localPlaylistName: '本地',
        localPlaylistMusicList: [
          join(temp, 'missing.flac'),
          { source: 0, id: '10000000000000000', name: '示例' }
        ]
      }
    ]
  }
  writeFileSync(config, Buffer.from('damaged'))
  writeFileSync(config + '.bak', deflateSync(JSON.stringify(fixture)))
  await choose(config)
  for (let i = 0; i < 2; i++) {
    const merging = send({ type: 'legacy' })
    await answerPrompt(w, 'backup')
    assert.match(await merging, /已导入/)
  }
  assert.equal((await read()).lists[0].ids.length, 2)
  assert.equal((await read()).prefs.mode, 104)
  const audit = send({ type: 'checkFiles' })
  await answerPrompt(w, 'warning', 'cancel')
  assert.equal(await audit, '')
  const audited = await read()
  assert.equal(audited.lists[0].ids.length, 2)
  const missing = audited.lists[0].ids[0]
  assert.ok(audited.tracks[missing].missing)
  const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots')
  mkdirSync(shots, { recursive: true })
  await send({ type: 'play', ids: [missing, missing] })
  await w.waitForFunction(
    (session) =>
      Number(document.querySelector('#audio-system').dataset.session) >= session + 2 &&
      document.querySelector('.popup-layer:not([inert]) .toast[data-kind="playback"]'),
    audited.session
  )
  const toast = w.locator('.toast[data-kind="playback"]')
  await toast.locator('.toast-icon svg').waitFor()
  // The first timer would have elapsed by now. The second identical error gets its own timer.
  await w.waitForTimeout(2100)
  const stopped = await read()
  assert.equal(stopped.playing, false)
  assert.equal(stopped.current, stopped.queue[1].key)
  assert.ok(stopped.error)
  assert.ok(await toast.isVisible())
  assert.equal(await toast.textContent(), stopped.error)
  assert.ok(
    await toast.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <
        document.querySelector('.playback-bar').getBoundingClientRect().top
    )
  )
  await w.screenshot({ path: join(shots, 'playback-error.png') })
  await toast.waitFor({ state: 'detached', timeout: 3000 })
  assert.equal((await read()).session, stopped.session)
  assert.equal((await read()).error, stopped.error)
  await send({ type: 'settings', patch: { skipFailed: false } })
  await w.waitForTimeout(300)
  assert.equal(await w.locator('.toast').count(), 0)
  await send({ type: 'toggle' })
  await toast.waitFor()
  assert.ok((await read()).session > stopped.session)
  await send({ type: 'clear' })
  await send({ type: 'undo' })
  await send({ type: 'settings', patch: { skipFailed: stopped.prefs.skipFailed } })
  await toast.waitFor({ state: 'detached', timeout: 1500 })
  assert.equal((await read()).playing, false)
  console.log('Missing backup, file audit, bounded failure, toast expiry, retry and undo OK')
  const lists = join(temp, 'lists.json')
  await choose(lists)
  await send({ type: 'backup' })
  assert.equal(
    JSON.parse(readFileSync(lists, 'utf8')).localPlaylists[0].localPlaylistMusicList[1].id,
    '10000000000000000'
  )
  assert.equal(readFileSync(config, 'utf8'), 'damaged')
  console.log('Damaged config backup, repeat import and export OK')
  const video = await w.evaluate(async (src) => {
    const cover = new Image()
    cover.src = 'data:image/jpeg;base64,' + src
    await cover.decode()
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 540
    const g = c.getContext('2d')
    const stream = c.captureStream(20)
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const pieces = []
    rec.ondataavailable = (e) => pieces.push(e.data)
    const end = new Promise((resolve) => (rec.onstop = resolve))
    rec.start()
    for (let i = 0; i < 42; i++) {
      g.drawImage(cover, 0, 0, c.width, c.height)
      for (let point = 0; point < 35; point++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.45 + 0.4 * Math.sin(i / 6 + point)) + ')'
        g.beginPath()
        g.arc((point * 251) % 960, (point * 41) % 175, 1.5, 0, Math.PI * 2)
        g.fill()
      }
      await new Promise((r) => setTimeout(r, 60))
    }
    rec.stop()
    await end
    stream.getTracks().forEach((x) => x.stop())
    return Array.from(new Uint8Array(await new Blob(pieces).arrayBuffer()))
  }, readFileSync('resources/theme/images/night.jpg').toString('base64'))
  const film = join(temp, '星河入梦.webm')
  writeFileSync(film, Buffer.from(video))
  await choose(film)
  assert.match(await send({ type: 'files' }), /已添加/)
  async function checkVideoQueue(mode) {
    await clickGlyph(w, w.locator('.video .queue-trigger'))
    const queue = w.locator('.queue-panel')
    await queue.waitFor()
    await w.waitForTimeout(300)
    const geometry = await queue.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return {
        inBounds: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
        fullscreen: !!el.closest(':fullscreen'),
        list: el.querySelector('.queue-list').clientHeight,
        fits: el.scrollWidth <= el.clientWidth
      }
    })
    await w.screenshot({ path: join(shots, 'video-queue-' + mode + '.png') })
    assert.ok(geometry.inBounds && geometry.fits && geometry.list > 80, JSON.stringify(geometry))
    assert.equal(geometry.fullscreen, mode === 'full')
    await queue.locator('[data-tip*="关闭队列"]').click()
    await queue.waitFor({ state: 'detached' })
    console.log('Video queue', mode, geometry)
  }
  const captions = join(temp, 'captions.srt')
  writeFileSync(captions, '1\n00:00:00,000 --> 00:00:08,000\n我们在同一片星空下\n')
  await choose(captions)
  await w.locator('[data-track="星河入梦"]').dblclick()
  await w.waitForFunction(() => document.querySelector('video')?.currentTime > 0.12)
  await w.locator('[data-tip*="加载字幕"]').click()
  await w.waitForSelector('.subtitle')
  await w.locator('[data-tip="暂停"]').click()
  await w.waitForFunction(() => document.querySelector('video').paused)
  await w.mouse.move(20, 20)
  await w.waitForTimeout(320)
  await w.screenshot({ path: join(shots, 'video.png') })
  assert.equal(await w.locator('footer.playback-bar').count(), 0)
  const tools = w.getByRole('dialog',{name:'播放工具'})
  const toolButton=w.locator('.movie-settings').locator('[data-tip*="播放工具"]')
  const sub2 = join(temp, 'extra-subtitle-track-with-a-long-filename.sub')
  writeFileSync(sub2,'{1}{1}25.00\n{0}{250}Extra subtitles\n' +
    Array.from({length:12}, (_, i) => '{' + (501+i*25) + '}{' + (525+i*25) + '}Cue ' + (i+2)).join('\n'))
  await choose(sub2)
  await toolButton.click()
  const field = (key) => tools.locator('[data-pref="' + key + '"] .lm-spinner')
  const skew = field('captionOffset')
  await skew.locator('button').last().click()
  await w.waitForFunction(async () => (await window.light.initial()).tools.notes.offset === -0.1)
  await skew.locator('input').press('ArrowUp')
  await w.waitForFunction(async () => (await window.light.initial()).tools.notes.offset === 0)
  const fps = field('captionFps').locator('input')
  await fps.fill('23.976')
  await fps.press('Enter')
  await w.waitForFunction(async () => (await window.light.initial()).tools.notes.fps === 23.976)
  await fps.fill('50')
  await fps.press('Escape')
  assert.equal(await fps.inputValue(), '23.976')
  await tools.locator('[data-pref="highContrastCaptions"] .setting-info').click()
  assert.equal((await read()).prefs.highContrastCaptions, false)
  await tools.getByRole('button', { name: '添加副字幕', exact: true }).click()
  await w.locator('.secondary-caption').getByText('Extra subtitles').waitFor()
  const secondary = tools.locator('[data-pref="captionSecondary"] select')
  assert.ok(await secondary.evaluate((el) => el.scrollWidth <= el.clientWidth), 'long subtitle name fits')
  await secondary.click()
  await tools.locator('select:open').waitFor()
  await w.keyboard.press('Escape')
  await tools.locator('select:open').waitFor({ state: 'hidden' })
  assert.equal(await secondary.inputValue(), '1')
  await tools.getByRole('checkbox', { name: '高对比字幕' }).check()
  await w.locator('.strong-captions').waitFor()
  await tools.locator('[data-pref="highContrastCaptions"]').evaluate((el) =>
    Promise.allSettled(el.getAnimations({ subtree: true }).map((animation) => animation.finished))
  )
  await w.screenshot({path:join(shots,'media-subtitles.png')})
  await tools.getByText('校对',{exact:true}).click()
  const review = tools.getByLabel('校对轨道', {exact:true})
  await review.getByText('副字幕').click()
  const cues = tools.locator('.caption-edit')
  await cues.nth(9).waitFor()
  assert.equal(await tools.getByRole('button', { name: /上一页|下一页/ }).count(), 0)
  await tools.locator('.tool-body').evaluate(el => {el.scrollTop = el.scrollHeight})
  await cues.nth(12).waitFor()
  assert.equal(await cues.first().locator('textarea').inputValue(), 'Extra subtitles')
  assert.equal(await cues.last().locator('textarea').inputValue(), 'Cue 13')
  await review.getByText('主字幕').click()
  const firstCue = tools.locator('.caption-edit').first()
  assert.equal(await firstCue.locator('.lm-spinner').count(), 2)
  const end = firstCue.locator('[name="end"]')
  const seconds = Number(await end.inputValue())
  await end.press('ArrowUp')
  assert.ok(Math.abs(Number(await end.inputValue()) - seconds - 0.1) < 1e-7)
  await end.press('ArrowDown')
  await w.screenshot({ path: join(shots, 'media-edit.png') })
  await tools.getByLabel('正文',{exact:true}).first().fill('新校对文本')
  await tools.getByText('应用',{exact:true}).first().click()
  await w.locator('.subtitle').getByText('新校对文本').waitFor()
  const exported=join(temp,'review.vtt')
  await choose(exported)
  const snapshot=await read()
  const save={type:'playbackTools',session:snapshot.session,action:'saveTranscript',label:'vtt'}
  assert.equal(await send(save),'')
  assert.match(readFileSync(exported,'utf8'),/WEBVTT[\s\S]*新校对文本/)
  assert.ok(await send(save),'never overwrite the original')
  await tools.getByText(/撤销 · 1/).click()
  await w.locator('.subtitle').getByText('我们在同一片星空下').waitFor()
  await tools.getByText('循环与书签').click()
  await tools.getByPlaceholder('书签名称').fill('开场')
  await tools.getByText('添加书签',{exact:false}).click()
  await tools.locator('.media-mark').getByText('开场').waitFor()
  const current=await read()
  const setTool=(action,value)=>send({type:'playbackTools',session:current.session,action,value})
  await setTool('a',0.1)
  assert.ok(await setTool('b',0.2))
  await setTool('b',0.7)
  await tools.locator('[data-tip="关闭"]').click()
  await send({type:'seek',time:0.1,session:current.session})
  await send({type:'toggle'})
  await w.waitForFunction(()=>document.querySelector('video')?.currentTime>0.44)
  await w.waitForFunction(()=>document.querySelector('video')?.currentTime<0.33)
  await send({type:'toggle'})
  await setTool('clearLoop')
  await setTool('secondaryOffset',10)
  await w.locator('.secondary-caption').waitFor({state:'hidden'})
  await setTool('secondaryOffset',0)
  await setTool('contrast',0)
  await w.locator('.secondary-caption').waitFor()
  await setTool('secondary',-1)
  assert.equal((await read()).tools.notes.marks[0].label,'开场')
  console.log('PASS simultaneous sidecars, per-track calibration, high contrast, bookmarks and A-B playback')
  await checkVideoQueue('normal')
  const videoCommand = async (name) => {
    await w.locator('.video .video-close').focus()
    await w.keyboard.press(process.platform==='darwin'?'Meta+k':'Control+k')
    const palette = w.locator('dialog.command-palette')
    await palette.getByRole('combobox').fill(name)
    await w.keyboard.press('Enter')
    await palette.waitFor({state:'detached'})
  }
  await videoCommand('video-fit')
  await w.locator('.video.crop').waitFor()
  await videoCommand('video-fit')
  await w.locator('.video:not(.crop)').waitFor()
  await videoCommand('video-stats')
  await w.locator('.video-stats').waitFor()
  await videoCommand('video-stats')
  await w.locator('.video-stats').waitFor({state:'hidden'})
  await videoCommand('caption-earlier')
  assert.equal((await read()).prefs.subtitleOffset,0.1)
  await videoCommand('caption-reset')
  assert.equal((await read()).prefs.subtitleOffset,0)
  console.log('PASS video framing, playback statistics and caption adjustment from palette')
  await button('裁剪填满')
  assert.equal(await w.locator('video').evaluate((el) => getComputedStyle(el).objectFit), 'cover')
  await button('完整显示')
  await w.locator('.movie-settings').getByRole('button', { name: '全屏', exact: true }).click()
  await w.waitForFunction(() => document.fullscreenElement?.matches('.video'))
  await checkVideoQueue('full')
  await toolButton.click()
  await tools.waitFor()
  assert.ok(await tools.evaluate(el=>!!el.closest(':fullscreen')))
  await tools.locator('[data-pref="captionFiles"] .setting-info').press('Tab')
  assert.ok(await tools.getByRole('button', { name: '加载主字幕', exact: true }).evaluate((el) => el === document.activeElement))
  await w.locator(':fullscreen [role="tooltip"]').filter({ hasText: '字幕文件' }).waitFor()
  await w.screenshot({ path: join(shots, 'media-tools-fullscreen.png') })
  await tools.locator('[data-tip="关闭"]').click()
  await button('播放速度')
  await w.locator('.video .popup-menu').getByText('1.25×').click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.videoSpeed === 1.25)
  await w.locator('.movie-settings').getByRole('button', { name: '退出全屏', exact: true }).click()
  await w.waitForFunction(() => !document.fullscreenElement)
  await send({ type: 'settings', patch: { videoSpeed: 1 } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await w.waitForTimeout(360)
  await w.screenshot({ path: join(shots, 'video-small.png') })
  await checkVideoQueue('small')
  await toolButton.click()
  await tools.waitFor()
  await tools.locator('[data-pref="captionOffset"] .setting-info').click()
  await tools.locator('[data-pref="captionOffset"] .setting-description').evaluate((el) =>
    Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
  )
  assert.ok(await tools.locator('.tool-body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await w.screenshot({ path: join(shots, 'media-tools-small.png') })
  const { language, theme, followOS } = (await read()).prefs
  await send({ type: 'settings', patch: { language: 'en', theme: 'day', followOS: false } })
  const english = w.getByRole('dialog', { name: 'Playback tools' })
  await english.getByRole('button', { name: 'Hide help for Offset (s)' }).waitFor()
  for (const tab of ['Subtitles', 'Edit', 'Practice', 'Chapters', 'Playback']) {
    await english.locator('nav').getByRole('button', { name: tab, exact: true }).click()
    assert.ok(await english.locator('.tool-body').evaluate((el) => el.scrollWidth <= el.clientWidth), tab)
    if (tab === 'Subtitles') await w.screenshot({ path: join(shots, 'media-tools-light.png') })
  }
  await send({ type: 'settings', patch: { language, theme, followOS } })
  await tools.locator('[data-tip="关闭"]').click()
  assert.ok(
    await w
      .locator('.video')
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.querySelector('.subtitle').getBoundingClientRect().bottom <
            el.querySelector('.progress').getBoundingClientRect().top
      )
  )
  const previous = (await read()).prefs
  const volumePrefs = {
    volume: previous.volume,
    videoVolume: previous.videoVolume,
    mute: previous.mute,
    separateVideoVolume: previous.separateVideoVolume
  }
  await send({ type: 'settings', patch: { volume: 0.35, videoVolume: 0.65, separateVideoVolume: true } })
  await w.waitForFunction(() => document.querySelector('input[aria-label="Volume"]')?.value === '0.65')
  await w.keyboard.press('Control+ArrowUp')
  await w.waitForFunction(
    async () => Math.abs((await window.light.initial()).prefs.videoVolume - 0.7) < 0.001
  )
  assert.equal((await read()).prefs.volume, 0.35)
  await send({ type: 'settings', patch: { separateVideoVolume: false } })
  const shared = await read()
  assert.equal(shared.prefs.separateVideoVolume, false)
  assert.ok(Math.abs(shared.prefs.videoVolume - 0.7) < 0.001, 'unexpected independent level ' + shared.prefs.videoVolume + ' after volume link')
  await w.waitForFunction(() => document.querySelector('input[aria-label="Volume"]')?.value === '0.35')
  await w.keyboard.press('Control+ArrowDown')
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).prefs.volume - 0.3) < 0.001)
  const afterVolume = (await read()).prefs.videoVolume
  assert.ok(Math.abs(afterVolume - 0.7) < 0.001, 'video level ' + afterVolume)
  await send({ type: 'settings', patch: volumePrefs })
  const styledFile=join(temp,'styled.ass')
  writeFileSync(styledFile,String.raw`[Script Info]
ScriptType: v4.00+
PlayResX: 960
PlayResY: 540
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,54,&H0000FF00,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,5,10,10,10,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:05.00,Default,,0,0,0,,{\move(180,250,740,250,0,1500)\t(0,1500,\frz18)}动效字幕 ASS
`)
  await choose(styledFile)
  const movie=await read()
  const movieId=movie.queue.find(e=>e.key===movie.current).id
  assert.equal(await send({type:'subtitle',id:movieId}),'')
  const layer=w.locator('.ass-plane[data-render="ready"] canvas')
  await layer.waitFor({timeout:17000})
  async function greenAt(time){
    await send({type:'seek',session:movie.session,time})
    await w.waitForFunction(t=>Math.abs(document.querySelector('video').currentTime-t)<.06&&!document.querySelector('video').seeking,time)
    await w.waitForTimeout(350)
    const bounds=await layer.boundingBox()
    const shot=await w.screenshot({path:resolve(shots,'ass-'+time+'.png')})
    return app.evaluate(({nativeImage},{png,bounds})=>{
      const img=nativeImage.createFromBuffer(Buffer.from(png,'base64')).resize({width:640})
      const pixels=img.toBitmap()
      let sum=0,count=0
      for(let i=0;i<pixels.length;i+=4)if(pixels[i+1]>155&&pixels[i+2]<100&&pixels[i]<100){sum+=(i/4)%640;count++}
      return {count,x:sum/count,bounds}
    },{png:shot.toString('base64'),bounds})
  }
  const left=await greenAt(.15),right=await greenAt(1.35)
  console.log('ASS movement',left,right)
  const copy=join(temp,'original-style.ass')
  await choose(copy)
  assert.equal(await send({type:'playbackTools',session:movie.session,action:'saveTranscript',label:'ass'}),'')
  assert.equal(readFileSync(copy,'utf8').trim(),readFileSync(styledFile,'utf8').trim())
  assert.ok(left.count>20&&right.count>20&&right.x-left.x>65)
  await send({type:'playbackTools',session:movie.session,action:'plainAss'})
  await w.locator('.subtitle').getByText('动效字幕 ASS').waitFor()
  await send({type:'playbackTools',session:movie.session,action:'plainAss'})
  const vertical=join(temp,'vertical.vtt')
  writeFileSync(vertical,'WEBVTT\n\n00:00.000 --> 00:05.000 vertical:rl line:12% position:20% align:start\n<v 山海>试<00:04.200>唱</v>\n')
  await choose(vertical)
  assert.equal(await send({type:'subtitle',id:movieId}),'')
  await w.locator('.cue-plane .cue-future').waitFor()
  assert.equal(await w.locator('.cue-plane').evaluate(el=>getComputedStyle(el).writingMode),'vertical-rl')
  assert.ok((await w.locator('.cue-plane').innerText()).includes('山海'))
  console.log('PASS vertical WebVTT with timed syllables and speaker')
  if(process.env.LIGHTMUSIC_TEST_MKV){
    await choose(resolve(process.env.LIGHTMUSIC_TEST_MKV))
    const state=await read()
    const id=state.queue.find(e=>e.key===state.current).id
    assert.equal(await send({type:'subtitle',id}),'')
    const tracks=(await read()).tools
    assert.equal(tracks.captionLabels.length,2)
    assert.ok(tracks.captionLabels.every(t=>t.includes('S_TEXT')))
    console.log('MKV tracks',tracks.captionLabels)
  }
  console.log('WebM playback, shared / separate video volume & subtitles OK')
  await w.locator('[data-tip*="关闭视频"]').click()
  const bad = join(temp, 'invalid.webm')
  writeFileSync(bad, 'invalid')
  await choose(bad)
  await send({ type: 'files' })
  const former = await read()
  await w.locator('[data-track="invalid"]').dblclick()
  await w.getByText('视频不可用，原播放状态已保留').waitFor()
  assert.equal((await read()).session, former.session)
  console.log('Invalid video kept prior session')
  await choose(sample(temp))
  await send({ type: 'files' })
  const failedSegments=[]
  w.on('response',response=>{
    if(response.status()<400)return
    const url=new URL(response.url())
    if(url.protocol!=='light:')return
    if(url.host==='hls')failedSegments.push(response.status())
    console.log('Media response',url.host,response.status(),url.pathname.includes(missing)?'missing test file':'other resource')
  })
  w.on('console', (m) => {
    if (m.type() === 'error') {
      const resource=m.location().url||''
      console.log(m.text().slice(0, 160),resource.includes(missing)?'missing test file':URL.parse(resource)?.host||'')
    }
  })
  await send({ type: 'settings', patch: { videoHideMs: 350 } })
  await w.locator('[data-track="stream"]').dblclick()
  await w.waitForFunction(
    () =>
      document.querySelector('video')?.videoWidth === 320 &&
      document.querySelector('video')?.currentTime > 0.12
  )
  await w.locator('video').hover()
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.videoActions')).opacity === '0')
  await w.mouse.move(200, 150)
  await w.locator('[data-tip="暂停"]').click()
  await w.waitForFunction(() => document.querySelector('video').paused)
  await w.waitForTimeout(520)
  assert.equal(await w.locator('.videoActions').evaluate((el) => getComputedStyle(el).opacity), '1')
  await w.screenshot({ path: join(shots, 'hls.png') })
  await send({ type: 'settings', patch: { videoOnly: true } })
  await w.locator('.video-title').waitFor({ state: 'hidden' })
  await w.locator('.movie-transport').waitFor()
  await w.locator('.video-top [aria-label="视频专注模式"]').click()
  await w.locator('.video-focus').waitFor()
  await w.locator('.video-top [aria-label="播放统计与循环"]').click()
  await w
    .getByText(/320 × /)
    .first()
    .waitFor()
  await w.locator('.video-stats').getByText('当前阶段').waitFor()
  await w.locator('.video-stats').getByText('引擎重试').waitFor()
  const stats=w.locator('.video-stats')
  await stats.getByText('前向缓冲').waitFor()
  await stats.getByText('源帧率').waitFor()
  const presented=stats.locator('dl div').filter({hasText:'实际绘制帧率'}).locator('dd')
  assert.equal(await presented.textContent(),'—')
  await send({type:'toggle'})
  await stats.getByText(/^\d+\.\d fps$/).first().waitFor({timeout:6000})
  assert.match(await presented.textContent(),/^[1-9]\d*\.\d fps$/)
  assert.equal(await stats.locator('[aria-label^="复制"]').count(), 0)
  assert.equal(await stats.locator('dl').evaluate(el => getComputedStyle(el).userSelect), 'text')
  await send({type:'toggle'})
  await w.waitForFunction(()=>document.querySelector('video').paused)
  await w.waitForFunction(()=>Array.from(document.querySelectorAll('.video-stats dl div')).some(e=>e.innerText.includes('实际绘制帧率')&&e.querySelector('dd').textContent==='—'))
  await w.locator('.video-stats').getByText('单条循环').click()
  await w
    .locator('.video-stats button[aria-pressed=true]')
    .getByText('单条循环')
    .or(w.locator('.video-stats button[aria-pressed=true]').filter({ hasText: '单条循环' }))
    .first()
    .waitFor()
  await w.locator('.video-stats').getByText('停止').click()
  await w.locator('.video-stats [aria-label="关闭统计"]').click()
  await w.locator('.video-top [aria-label="视频专注模式"]').click()
  await w.locator('.video-focus').waitFor({ state: 'hidden' })
  console.log('PASS HLS playback, focus, measured resolution and video repeat controls')
  await send({ type: 'closeVideo' })
  await send({ type: 'settings', patch: { language: 'en' } })
  await w.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await w.locator('.pref-grid nav [data-page="shortcuts"]').click()
  await w.getByText('Reset shortcuts', { exact: true }).waitFor()
  await send({ type: 'settings', patch: { language: 'zh' } })
  await w.getByText('恢复默认快捷键', { exact: true }).waitFor()
  assert.deepEqual(failedSegments,[])
  console.log('Chinese and English switch without restart')
} finally {
  await app.close()
}
