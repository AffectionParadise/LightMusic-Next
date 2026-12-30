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
    rememberScroll:true,rememberFilterText:true,reduce:false,reduceCollections:false,reduceListMotion:false,
    wallSuite:'grid',barLayout:'covers,queue'}}))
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

  // 第一项和最后一项是同一首歌。电台只在开启隐藏后才按队列键过滤待播项。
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
  // 将当前项移到同一录音的另一次入队之后。改为随机播放时，列表中排在前面的八项仍属待播。
  await w.evaluate(async()=>{
    const state=await window.light.initial()
    await window.light.send({type:'queueEdit',action:'after',keys:['t0'],anchor:'t8',version:state.queueView.version})
    await window.light.send({type:'settings',patch:{mode:104,shuffleRoundNoRepeat:true}})
  })
  await w.locator('.wall-tile[data-entry=t0][aria-posinset="9"]').waitFor()
  await upcoming.click()
  await w.locator('.wall-collection').getByText('1/9',{exact:true}).waitFor()
  assert.equal(await first.getAttribute('aria-setsize'),'1')
  await w.evaluate(()=>window.light.send({type:'settings',patch:{mode:103}}))
  await w.locator('.wall-tile[data-entry=t0][aria-setsize="9"]').waitFor()
  assert.equal(await first.getAttribute('aria-posinset'),'9')
  assert.equal(await upcoming.getAttribute('aria-pressed'),'true')
  console.log('PASS radio hides the scheduled entries after reordering and switching shuffle mode')

  // 在隐藏视图把当前项移到队尾，再显示完整队列，不能恢复拖动前的旧位置。
  await w.evaluate(async ids=>{
    await window.light.send({type:'settings',patch:{wallFollow:true}})
    await window.light.send({type:'append',ids})
    const s=await window.light.initial()
    await window.light.send({type:'queueEdit',action:'release',keys:s.queueView.tail,version:s.queueView.version})
  },Array.from({length:64},(_,i)=>ids[i%ids.length]))
  await w.locator('.wall-collection').getByText('9/73',{exact:true}).waitFor()
  await upcoming.click()
  await w.locator('.wall-locate').click()
  const showsCurrent=()=>w.waitForFunction(()=>{
    const wall=document.querySelector('.cover-wall')
    const rect=wall.querySelector('[data-entry=t0][aria-selected=true]')?.getBoundingClientRect()
    const box=wall.getBoundingClientRect()
    return !wall.dataset.following && rect && rect.top>=box.top-1 && rect.bottom<=box.bottom+1
  })
  await showsCurrent()
  await upcoming.click()
  await w.locator('.wall-collection').getByText('9/73',{exact:true}).waitFor()
  await w.evaluate(async()=>{
    const s=await window.light.initial()
    await window.light.send({type:'queueEdit',action:'after',keys:['t0'],anchor:s.queue.at(-1).key,version:s.queueView.version})
  })
  await w.locator('.wall-tile[data-entry=t0][aria-posinset="73"]').waitFor()
  await showsCurrent()
  await upcoming.click()
  await w.locator('.wall-upcoming[aria-pressed=false]').waitFor()
  await showsCurrent()
  console.log('PASS radio keeps the moved occurrence visible when restoring all covers')

  // 关闭跟随并手动浏览后，切歌再打开隐藏范围，不能跳回前一首留下的队尾位置。
  const wall=w.locator('.cover-wall')
  await w.evaluate(()=>window.light.send({type:'settings',patch:{wallFollow:false}}))
  const manual=await wall.evaluate(async el=>{
    el.scrollTop=213
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return el.scrollTop
  })
  assert(Math.abs(manual-213)<=1)
  await w.evaluate(async()=>{
    const s=await window.light.initial()
    await window.light.send({type:'select',id:s.queue[56].key})
    await window.light.send({type:'toggle'})
  })
  await upcoming.click()
  await w.locator('.wall-collection').getByText('57/73',{exact:true}).waitFor()
  assert(Math.abs(await wall.evaluate(el=>el.scrollTop)-manual)<=1)
  await upcoming.click()
  await w.locator('.wall-upcoming[aria-pressed=false]').waitFor()
  assert(Math.abs(await wall.evaluate(el=>el.scrollTop)-manual)<=1)
  console.log('PASS manual scrolling survives track changes and toggling upcoming entries')

  const moveTo=async y=>wall.evaluate(async(el,y)=>{
    el.scrollTop=y
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return el.scrollTop
  },y)
  const checkTop=async(y,count)=>{
    await wall.locator('[aria-setsize="'+count+'"]').first().waitFor()
    await w.waitForFunction(y=>Math.abs(document.querySelector('.cover-wall').scrollTop-y)<=1,y)
  }
  const layout=name=>w.locator('.wall-choice').getByRole('button',{name,exact:true}).click()
  await upcoming.click()
  await checkTop(manual,57)
  const hidden=await moveTo(337)
  await layout('网格')
  await wall.locator('[aria-setsize="73"]').first().waitFor()
  const grid=await moveTo(153)
  await layout('电台')
  await checkTop(hidden,57)
  const filter=w.locator('.wall-search input')
  await filter.fill('Guest')
  const result=await moveTo(459)
  assert(result>hidden && hidden>manual)
  await layout('网格')
  await moveTo(98)
  await layout('电台')
  await checkTop(result,57)
  await picker.selectOption('mix')
  await picker.selectOption('')
  await checkTop(result,57)
  assert.equal(await filter.inputValue(),'Guest')
  await filter.fill('')
  await checkTop(hidden,57)
  await layout('网格')
  await checkTop(grid,73)
  await layout('电台')
  await checkTop(hidden,57)
  await w.locator('.wall-locate').click()
  await upcoming.click()
  await wall.locator('[aria-posinset="57"][aria-selected=true]').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS separate full, hidden and filtered positions after layout and playlist changes')
}catch(e){
  console.log(errors,await w.evaluate(()=>[document.querySelector('.wall-collection select')?.value,
    document.querySelectorAll('.wall-tile').length,window.gridFrames?.length,window.gridFrames?.[0]?.slice(0,3)]))
  throw e
}finally{await app.close()}
