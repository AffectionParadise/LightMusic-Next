// Exercise every independent composition through the real preferences IPC,
// real local playback and the isolated Canvas renderer. No external audio.
import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { layouts, posters, entries } from '../../src/folia/motion/motionSettings.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(),'lm-motion-parity-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const id = 'a'.repeat(64), path = join(profile.path,id + '.wav')
const duration = 90
writeFileSync(path,guideWave(duration))
writeFileSync(join(profile.path,id + '.lrc'),[
  '[00:00.00]LightMusic Test',
  '[00:03.00]Test One Two Three Four Five',
  '[00:10.00]Five 甲乙 丙丁 戊己 Seven',
  '[00:45.00]Seven Rain Eight Nine Ten',
  '[01:00.00]Test One Two Three Four Five'
].join('\n'))
const custom = 'mod:lyrics-motion-custom:custom'
const simple = 'mod:lyrics-motion-picker:picker'
writeFileSync(join(profile.path,'library.json'),JSON.stringify({
  version:1, data: { [id]: { id,path,title:'Motion check',artist:'Local',format:'WAV',duration,qualityChecked:true } },
  lists:[{id:'local',kind:'local',title:'Test',ids:[id]}],
  prefs:{ autoCheckUpdates:false,onlineLyrics:false,autoResume:false,hotSearch:false,suggest:false,
    output:'browser',followSystemMotion:false,followOS:false,style:custom,visualizerFps:30 }
}))
const app = await electron.launch({ args:[resolve('.'),'--mute-audio'],env })
const errors = []
const output = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/folium-motion')
mkdirSync(output,{recursive:true})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(12000)
  page.on('pageerror',error => errors.push(error.message))
  page.on('console', msg => {
    if (msg.type() === 'error' || /stage recreated|stage renderer failed/i.test(msg.text())) errors.push(msg.text().slice(0,100))
  })
  await page.context().route(/^https?:/i,route => { errors.push('unexpected network'); return route.abort() })
  const send = cmd => page.evaluate(c => window.light.send(c),cmd)
  const read = () => page.evaluate(() => window.light.initial())
  await page.waitForSelector('main')
  await page.context().addInitScript(() => {
    window.addEventListener('message',event => {
      if (event.source !== parent || event.data !== 'lightmusic-stage') return
      event.ports[0].addEventListener('message',({data}) => {
        if (typeof data.time !== 'number') return
        const power = data.bins?.some(value => value > 0) || Object.values(data.bands ?? {}).some(value => value > 0)
        if (data.paused) {
          window.pausedTime = data.time
          if (power) window.pausedPower = true
        } else if (power) window.playingPower = true
      })
    })
  })
  await send({type:'play',ids:[id]})
  await page.waitForFunction(() => +document.querySelector('#audio-system')?.dataset.clock > 0.3)
  const {session} = await read()
  await page.getByRole('button',{name:'打开播放页',exact:true}).click()
  await page.mouse.move(1,1)
  const host = page.frameLocator('main > iframe.folia')
  const stage = host.locator('canvas[data-motion=custom]')
  await stage.waitFor()
  const frame = await (await page.locator('main > iframe.folia').elementHandle()).contentFrame()
  await frame.waitForFunction(() => window.playingPower)
  await send({type:'toggle'})
  assert.equal((await read()).playing,false)
  const configure = async (mode,params) => {
    const result = await send({type:'effectProfile', mode, payload:JSON.stringify({params})})
    assert.ok(!result,result)
  }
  const fingerprint = async (selector, collect = false) => {
    const canvas = host.locator(selector)
    await canvas.waitFor()
    return canvas.evaluate(async (c, collect) => {
      await new Promise(requestAnimationFrame)
      const {width,height} = c
      const ctx = c.getContext('2d')
      const pixels = ctx.getImageData(0,0,width,height).data
      let painted = 0, sum = 0, edge = 0
      for (let i=3; i<pixels.length; i+=16) if (pixels[i] > 80) {
        painted++
        const y = Math.floor(i / (4 * width))
        if (y <= height * 0.025 + 1 || y >= height * 0.84 - 2) edge++
        sum = (Math.imul(sum,31) + i + pixels[i-3]) >>> 0
      }
      let image
      if (collect) {
        const thumb = document.createElement('canvas')
        thumb.width = 240
        thumb.height = 144
        const copy = thumb.getContext('2d')
        copy.fillStyle = '#1b182b'
        copy.fillRect(0,0,240,144)
        const ratio = Math.min(240/width,144/height)
        copy.drawImage(c,(240-width*ratio)/2,(144-height*ratio)/2,width*ratio,height*ratio)
        image = thumb.toDataURL()
      }
      return {painted,sum,image,edge}
    },collect)
  }
  // Freeze the line at an exact lyric time, not at an arbitrary wall-clock frame.
  const seek = async time => {
    await send({type:'seek',session,time})
    await frame.waitForFunction(t => Math.abs(window.pausedTime - t) < 0.025,time)
    assert.equal(await frame.evaluate(() => !!window.pausedPower),false,'paused stage received stale spectrum')
  }
  const report = []
  for (const [key,pool] of [['layout',layouts],['poster',posters],['entrance',entries]]) {
    const shapes = new Map()
    let settled
    const cells = []
    await seek(key === 'layout' ? 6 : 3.22)
    for (const [value,zh] of pool) {
      const params = { camera:'follow',ambient:0,layout:'0',poster:'none',entrance:'6',[key]:value }
      await configure(custom,params)
      const design = [params.layout,params.poster === 'none' ? -1 : params.poster,params.entrance].join('/')
      const shot = await fingerprint('canvas[data-motion="custom"][data-design="' + design + '"]',true)
      assert.ok(shot.painted > 20,zh + ' no visible type')
      if (key === 'layout') assert.equal(shot.edge,0,zh + ' touches a crop edge')
      if (shapes.has(shot.sum)) console.log('Same frame',shapes.get(shot.sum),zh)
      if (key !== 'layout') {
        await seek(6)
        const end = await fingerprint('canvas[data-motion="custom"]')
        assert.ok(end.painted > 20,zh + ' missing final frame')
        assert.equal(end.edge,0,zh + ' final frame touches a crop edge')
        if (key === 'entrance') {
          settled ??= end.sum
          assert.equal(end.sum,settled,zh + ' fails to return to the baseline')
        }
        await seek(3.22)
        const replay = await fingerprint('canvas[data-motion="custom"]')
        assert.equal(replay.sum,shot.sum,zh + ' cannot reproduce the same frame on seek')
      }
      shapes.set(shot.sum,zh)
      cells.push({ image:shot.image, label:(Number(value)+1)+'  '+zh })
      report.push({ key, value, zh, painted:shot.painted, sum:shot.sum })
    }
    console.log('PASS',key,pool.length,'rendered, distinct frame checksums',shapes.size)
    const image = await page.evaluate(async items => {
      const sheet = document.createElement('canvas')
      sheet.width = 5 * 244
      sheet.height = Math.ceil(items.length / 5) * 176
      const ctx = sheet.getContext('2d')
      ctx.fillStyle = '#100f1b'
      ctx.fillRect(0,0,sheet.width,sheet.height)
      ctx.font = '14px sans-serif'
      ctx.fillStyle = '#faf4ec'
      for (const [i,cell] of items.entries()) {
        const img = new Image()
        img.src = cell.image
        await img.decode()
        const x = i % 5 * 244 + 2
        const y = Math.floor(i / 5) * 176 + 2
        ctx.drawImage(img,x,y)
        ctx.fillText(cell.label,x+8,y+163)
      }
      return sheet.toDataURL()
    },cells)
    writeFileSync(join(output,key + '.png'), Buffer.from(image.split(',')[1],'base64'))
    assert.equal(shapes.size,pool.length,'duplicate frames in ' + key)
  }
  for (const mode of [custom,simple]) {
    await send({type:'settings',patch:{style:mode}})
    await send({type:'seek',session,time:11.5})
    const cameras = mode === simple ? ['continuous','follow'] : ['continuous','follow','quiet','pulse','auto','still']
    for (const camera of cameras) {
      await configure(mode,{camera,ambient:0,upper:true,showSong:true,face:'serif',horizontal:20,vertical:-20})
      const shot = await fingerprint('canvas[data-motion="' + mode.split(':')[2] + '"][data-camera="' + camera + '"]')
      assert.ok(shot.painted > 20,camera)
    }
    console.log('PASS',mode,'cameras',cameras.length)
  }
  assert.equal(report.length,75)
  writeFileSync(join(output,'frames.json'),JSON.stringify(report,null,2))
  assert.equal((await read()).session,session)
  assert.deepEqual(errors,[])
} finally {
  await app.close()
}
