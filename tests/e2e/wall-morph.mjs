import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {_electron as electron} from 'playwright'
import {guideWave} from '../helpers/guide-wave.mjs'

using profile=mkdtempDisposableSync(join(tmpdir(),'lm-cover-morph-'))
const ids=['a','b','c','d','e','f','g','h']
const data=Object.fromEntries(ids.map((id,i)=>{
  const path=join(profile.path,id+'.wav')
  writeFileSync(path,guideWave(3))
  return [id,{id,title:'Track '+i,artist:'Guest',album:'Test',duration:3,path,format:'WAV',
    qualityChecked:true,coverChecked:true}]
}))
const queue=[...ids,'a'].map((id,i)=>({id,key:'t'+i}))
const lists=[
  {id:'local',kind:'local',title:'本地音乐',ids},
  {id:'liked',kind:'collection',title:'我的收藏',ids:[]},
  {id:'mix',kind:'playlist',title:'Mix',ids:['d','c','b','a','a','g','h']},
  {id:'copy',kind:'playlist',title:'Copy',ids:['a','c','f','b','a','d','h','g']}
]
writeFileSync(join(profile.path,'library.json'),JSON.stringify({version:1,data,lists,queue,current:'t0',
  prefs:{hotSearch:false,autoCheckUpdates:false,wallFollow:false,wallRemember:true,wallFinite:true,
    reduce:false,reduceCollections:false,reduceListMotion:false,wallSuite:'grid',barLayout:'covers,queue'}}))
const env={...process.env,LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app=await electron.launch({args:[resolve('.'),'--mute-audio'],env})
const w=await app.firstWindow()
w.setDefaultTimeout(7000)
const errors=[]
w.on('pageerror',e=>errors.push(e.message))
const size=await app.browserWindow(w)
try {
  await w.getByRole('button',{name:'选歌',exact:true}).first().click()
  const picker=w.locator('.wall-collection select')
  await w.locator('.wall-tile').first().waitFor()
  await w.evaluate(()=>{
    const animations=()=>document.getAnimations().filter(anim=>anim.id==='wall-recording'||anim.id==='wall-arrival')
    window.gridFrames=[]
    function sample(){
      const data=animations().map(a=>[a.id,a.effect.getComputedTiming().progress,a.effect.target.dataset.recording])
      if(data.length)window.gridFrames.push(data)
      requestAnimationFrame(sample)
    }
    sample()
  })
  for(const [width,height,scale] of [[1366,768,1],[1100,740,1.25],[1920,1080,1.5],[1240,850,1.75],[1380,980,2]]){
    await size.evaluate((win,[a,b,f])=>{win.setContentSize(a,b);win.webContents.setZoomFactor(f)},[width,height,scale])
    await w.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{window.gridFrames=[];resolve()}))))
    await picker.selectOption('mix')
    await w.waitForFunction(()=>window.gridFrames.some(row=>row.filter(([id,p])=>id==='wall-recording'&&p>0&&p<1).length>=2))
    await picker.selectOption('copy')
    await w.locator('.wall-tile[aria-setsize="8"]').first().waitFor()
    await picker.selectOption('')
    await w.locator('.wall-tile[aria-setsize="9"]').first().waitFor()
    await w.waitForFunction(()=>!document.getAnimations().some(a=>a.id.startsWith('wall-')))
    assert.equal(await w.locator('.wall-tile').count(),9)
    console.log('PASS',scale,await w.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio,gridFrames.length]))
  }
  await w.emulateMedia({reducedMotion:'reduce'})
  await w.evaluate(()=>{window.gridFrames=[]})
  await picker.selectOption('mix')
  await w.locator('.wall-tile[aria-setsize="7"]').first().waitFor()
  await w.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.equal(await w.evaluate(()=>window.gridFrames.length),0)
  console.log('PASS interrupted multi-cover return, cleanup and reduced motion')

  // 第一项和最后一项是同一首歌。电台只在用户开启隐藏后才按当前队列键截断。
  await w.locator('.wall-choice').getByRole('button',{name:'电台',exact:true}).click()
  await w.locator('.cover-browser[data-suite=radio]').waitFor()
  await picker.selectOption('')
  const first=w.locator('.wall-tile[data-entry=t0][aria-selected=true]')
  const upcoming=w.getByRole('button',{name:'隐藏待播曲目',exact:true})
  await first.waitFor()
  assert.equal(await first.getAttribute('aria-setsize'),'9')
  await upcoming.click()
  await w.locator('.wall-collection').getByText('1/9',{exact:true}).waitFor()
  assert.equal(await first.getAttribute('aria-setsize'),'1')
  await picker.selectOption('mix')
  await upcoming.waitFor({state:'hidden'})
  await w.locator('.wall-tile[aria-setsize="7"]').first().waitFor()
  await picker.selectOption('')
  await upcoming.click()
  await w.locator('.wall-tile[data-entry=t0][aria-setsize="9"]').waitFor()
  assert.equal(await first.getAttribute('aria-setsize'),'9')
  assert.deepEqual(errors,[])
  console.log('PASS radio starts with all nine entries, limits the queue only and restores all entries')
}catch(e){
  console.log(errors,await w.evaluate(()=>[document.querySelector('.wall-collection select')?.value,
    document.querySelectorAll('.wall-tile').length,window.gridFrames?.length,window.gridFrames?.[0]?.slice(0,3)]))
  throw e
}finally{await app.close()}
