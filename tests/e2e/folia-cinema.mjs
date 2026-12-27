// Cinema projects one existing style. No audio, user files or external API.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-cinema-'))
const id = 'c'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(90))
writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]晚风吹过山岗\n[00:10.00]秋日回声')
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: { [id]: { id, path, filename: id + '.wav', format: 'WAV', title: '示例', duration: 90 } },
  lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
  queue: [{ id, key: id }],
  current: id,
  prefs: { autoCheckUpdates: false, autoResume: false, onlineLyrics: false, style: 'sonnet', followOS: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const app = await electron.launch({
  env, args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (err) => errors.push(err.name))
  const win = await app.browserWindow(w)
  await w.locator('main').waitFor()
  await w.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), id)
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
  const frame = w.frameLocator('main > .folia')
  const stage = frame.locator('#stage')
  const hall = frame.locator('.lm-hall')
  const patch = change=>w.evaluate(async c=>{
    const {prefs}=await window.light.initial()
    await window.light.send({type:'settings',patch:{foliaDisplay:{...prefs.foliaDisplay,...c}}})
  },change)
  const option={enabled:true,quality:'low',seat:'middle',houseLights:false,curtainsOnPause:true,spatial:true}
  const configure=async change=>{Object.assign(option,change);await patch({cinema:option})}
  const shot=async id=>{
    if(!shots)return
    const data=await win.evaluate(async b=>(await b.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(shots,id+'.png'),Buffer.from(data,'base64'))
  }
  const toggle=()=>w.evaluate(()=>window.light.send({type:'toggle'}))
  const projection=()=>stage.evaluate(el=>el.style.transform)
  await w.evaluate(()=>{
    const create=AudioContext.prototype.createConvolver
    window.testHallNodes=[]
    AudioContext.prototype.createConvolver=function(){
      const node=create.call(this)
      const disconnect=node.disconnect.bind(node)
      const entry={node}
      node.disconnect=(...args)=>{entry.done=true;return disconnect(...args)}
      window.testHallNodes.push(entry)
      return node
    }
  })
  const response=()=>w.evaluate(()=>window.testHallNodes.filter(e=>!e.done && !e.node.normalize)
    .map(({node})=>Array.from(node.buffer.getChannelData(0), (v,i)=>v?[i,v]:null).filter(Boolean)))
  await configure({})
  await frame.locator('.lm-hall[data-shutter=open]').waitFor({timeout:15000})
  assert.equal(await stage.getAttribute('data-mode'),'sonnet')
  const seat=await hall.getAttribute('data-seat')
  const start=await projection()
  await w.waitForFunction(()=>window.testHallNodes.some(e=>!e.done&&e.node.buffer))
  const first=await response()
  assert.equal(first.length,1)
  assert.ok(first[0].length>0 && first[0].length<=24)
  assert.match(start,/^matrix3d/)
  assert.ok(seat)
  await shot('open')
  const width=await hall.locator('canvas').evaluate(el=>el.width)
  await configure({seat:'back',quality:'medium'})
  await frame.locator('.lm-hall[data-quality="1.25"]').waitFor()
  await w.waitForTimeout(400)
  assert.notEqual(await hall.getAttribute('data-seat'),seat)
  assert.notDeepEqual(first,await response())
  await configure({spatial:false})
  await w.waitForFunction(()=>window.testHallNodes.every(e=>e.done))
  await configure({spatial:true})
  await w.waitForFunction(()=>window.testHallNodes.some(e=>!e.done))
  console.log('PASS real stereo convolution, seat change and bypass')
  assert.notEqual(await projection(),start)
  assert.ok(Math.abs(await hall.locator('canvas').evaluate(el=>el.width)-1.25*width)<2)
  await configure({quality:'high',houseLights:true})
  await frame.locator('.lm-hall[data-quality="1.5"][data-lights=true]').waitFor()
  await w.waitForTimeout(550)
  await shot('lights')
  const back=await projection()
  const rect=await w.locator('main > .folia').boundingBox()
  const x=rect.x+rect.width*.5,y=rect.y+rect.height*.5
  await w.mouse.move(x,y)
  await w.mouse.down()
  await w.mouse.move(x+65,y+23,{steps:5})
  await w.mouse.up()
  await w.waitForTimeout(360)
  assert.notEqual(await projection(),back)
  await shot('turned')
  await w.mouse.dblclick(x,y)
  await w.waitForTimeout(360)
  assert.equal(await projection(),back)
  console.log('PASS 3D projection, drag/reset, seats and live resolution')
  await configure({quality:'low',houseLights:false,seat:'front'})
  for(const background of ['common','monet','host']){
    await patch({background})
    await w.waitForTimeout(580)
    assert.equal(await stage.getAttribute('data-mode'),'sonnet')
    assert.equal(await hall.locator('canvas').count(),1)
    await shot(background)
  }
  await toggle()
  await w.waitForTimeout(480)
  await toggle()
  await w.waitForTimeout(320)
  assert.equal(await hall.getAttribute('data-shutter'),'open')
  await toggle()
  await frame.locator('.lm-hall[data-shutter=closed]').waitFor({timeout:15000})
  assert.equal(await stage.evaluate(el=>el.style.visibility),'hidden')
  await w.waitForTimeout(1500)
  await shot('closed')
  await toggle()
  await frame.locator('.lm-hall[data-shutter=open]').waitFor()
  assert.equal(await stage.evaluate(el=>el.style.visibility),'visible')
  await toggle()
  await w.evaluate(()=>window.light.send({type:'settings',patch:{reduce:true}}))
  await w.waitForTimeout(4700)
  assert.equal(await hall.getAttribute('data-shutter'),'open')
  console.log('PASS pause/reverse, close, reopen, reduced motion and background switching')
  await configure({enabled:false})
  await hall.waitFor({state:'detached'})
  await w.waitForFunction(()=>window.testHallNodes.every(e=>e.done))
  assert.equal(await projection(),'')
  assert.equal(await stage.evaluate(el=>el.style.visibility),'')
  await configure({enabled:true})
  await frame.locator('.lm-hall[data-shutter=open]').waitFor({timeout:15000})
  await hall.locator('canvas').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await hall.waitFor({state:'detached'})
  assert.equal(await projection(),'')
  assert.equal(await stage.getAttribute('data-mode'),'sonnet')
  assert.deepEqual(errors,[])
  console.log('PASS detach, re-entry, WebGL loss and flat fallback')
} finally {
  await app.close()
}
