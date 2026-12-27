import assert from 'node:assert/strict'
import { mkdtempDisposableSync,mkdirSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using root=mkdtempDisposableSync(join(tmpdir(),'lm-mini-remote-'))
const env={...process.env,LIGHTMUSIC_PROFILE:root.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio']})
const w=await app.firstWindow()
w.setDefaultTimeout(8000)
const main=await app.browserWindow(w)
const send=c=>w.evaluate(c=>window.light.send(c),c)
const initial=()=>w.evaluate(()=>window.light.initial())
const errors=[]
app.on('window',page=>page.on('pageerror',e=>errors.push(e.message)))
const shot=async(page,name)=>{
  if(!env.LIGHTMUSIC_SHOTS)return
  mkdirSync(env.LIGHTMUSIC_SHOTS,{recursive:true})
  await page.screenshot({path:join(env.LIGHTMUSIC_SHOTS,name+'.png')})
}
let mini
try{
  await w.locator('main').waitFor()
  await main.evaluate(win=>{
    const resize=win.setBounds.bind(win)
    win.setBounds=(bounds,...args)=>{win.requested=bounds;return resize(bounds,...args)}
  })
  for(const en of [false,true]){
    await send({type:'settings',patch:{languageSystem:false,language:en?'en':'zh',
      appearanceMode:en?'light':'dark',reduce:en,miniWidth:en?360:460}})
    const opened=mini||app.waitForEvent('window',{timeout:7500})
    await send({type:'mini'})
    mini=await opened
    mini.setDefaultTimeout(7500)
    await mini.getByRole('button',{name:en?'More actions':'更多操作',exact:true}).click()
    await mini.getByRole('tab',{name:en?'Window':'窗口'}).click()
    const size=mini.locator('.mini-main-size select')
    await size.waitFor()
    await size.click()
    await mini.locator('select:open').waitFor()
    await mini.keyboard.press('Escape')
    await mini.locator('select:open').waitFor({state:'hidden'})
    assert.ok(await size.evaluate(el=>el===document.activeElement&&getComputedStyle(el).appearance==='base-select'))
    const values=await size.locator('option').evaluateAll(opts=>opts.map(o=>o.value))
    assert.equal(values.length,8)
    for(const value of [...values.slice(1),'default',en?'1200':'1040']){
      await size.selectOption(value)
      await mini.waitForFunction(value=>document.querySelector('.mini-main-size select')?.value===value,value)
      assert.equal((await initial()).prefs.windowSize,value)
    }
    const box=await main.evaluate(win=>win.getNormalBounds())
    const area=await app.evaluate(({screen},b)=>screen.getDisplayMatching(b).workArea,box)
    const requested=await main.evaluate(win=>win.requested)
    assert.equal(requested.width,Math.min(Math.max(690,area.width-24),en?1200:1040))
    assert.equal(requested.height,Math.min(Math.max(490,area.height-24),en?750:650))
    // Windows rounds each window edge to physical pixels at fractional DPI.
    const scale=await app.evaluate(({screen},b)=>screen.getDisplayMatching(b).scaleFactor,box)
    for(const axis of ['width','height'])assert.ok(Math.abs(box[axis]-requested[axis])*scale<=2)
    console.log({scale,area,requested,box})
    await shot(mini,'mini-size-'+en)
    const fit=()=>mini.locator('.mini-page').evaluate(el=>el.scrollWidth<=el.clientWidth+1)
    assert.ok(await fit())
    await mini.getByRole('tab',{name:en?'Lyrics':'歌词'}).click()
    const action=mini.getByRole('button',{name:en?'Export lyric video':'导出透明歌词视频'})
    await action.click({trial:true})
    assert.ok(await fit())
    await shot(mini,'mini-movie-'+en)
    await action.click()
    const movie=w.locator('[data-settings-target=movie]')
    await movie.waitFor()
    await w.waitForFunction(()=>{
      const row=document.querySelector('[data-settings-target=movie]')
      return row&&row.getBoundingClientRect().top>=0&&row.getBoundingClientRect().top<innerHeight
    })
    assert.equal((await initial()).mini,false)
    await w.keyboard.press('Escape')
    await movie.waitFor({state:'detached'})
    console.log('PASS',en?'en':'zh',values,box.width,box.height)
  }
  assert.deepEqual(errors,[])
}catch(error){
  console.log((await mini?.locator('.mini').innerText().catch(()=>''))?.slice(-145),
    (await w.locator('main').innerText()).slice(-170),errors)
  throw error
}finally{await app.close()}
