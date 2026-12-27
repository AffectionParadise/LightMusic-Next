// Windows native flags, simulated cursor coordinates. Do not move the user's pointer.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'
import { guideWave } from '../helpers/guide-wave.mjs'

assert.equal(process.platform,'win32')
using profile = mkdtempDisposableSync(join(tmpdir(),'lm-click-through-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE:profile.path, LIGHTMUSIC_TEST_WINDOWS:'visible' }
delete env.ELECTRON_RUN_AS_NODE
const data = {}, ids=['a'.repeat(64),'b'.repeat(64)]
for (const id of ids) {
  const path = join(profile.path,id+'.wav')
  writeFileSync(path,guideWave(80))
  data[id]={id,path,filename:id+'.wav',title:'Test '+id[0],duration:80,format:'WAV'}
}
writeFileSync(join(profile.path,'library.json'),JSON.stringify({
  version:1,data,lists:[{id:'local',kind:'local',title:'Test',ids}],queue:ids.map(id=>({id,key:id})),current:ids[0],
  prefs:{autoCheckUpdates:false,onlineLyrics:false,autoResume:false,output:'browser',hotSearch:false,
    languageSystem:false,language:'zh',followSystemMotion:false,reduce:false,mode:'sequence'}
}))
const flags=koffi.load('user32.dll').func('int __stdcall GetWindowLongW(intptr_t,int)')
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio','--disable-audio-output']})
try {
  const page=await app.firstWindow()
  page.setDefaultTimeout(6000)
  await page.locator('main').waitFor()
  const win=await app.browserWindow(page)
  const hwnd=await win.evaluate(w=>Number(w.getNativeWindowHandle().readBigUInt64LE()))
  const state=()=>page.evaluate(()=>window.light.initial())
  const send=c=>page.evaluate(c=>window.light.send(c),c)
  const lock=()=>send({type:'mainClickThrough',enabled:true})
  const row=page.locator('.main-unlock [role="group"]')
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  async function ignored(value) {
    for(let i=0;i<30;i++){
      if (!!(flags(hwnd,-20)&32)===value) return
      await delay(25)
    }
    assert.fail('Expected WS_EX_TRANSPARENT = '+value)
  }
  const point=async (x,y)=>app.evaluate(({screen,BrowserWindow},{x,y})=>{
    const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#main'))
    const b=w.getContentBounds(), z=w.webContents.getZoomFactor()
    globalThis.probePoint={x:Math.round(b.x+x*z),y:Math.round(b.y+y*z)}
    screen.getCursorScreenPoint=()=>globalThis.probePoint
  },{x,y})
  const center=async button=>{
    const rect=await button.boundingBox()
    assert.ok(rect)
    await point(rect.x+rect.width/2,rect.y+rect.height/2)
    await ignored(false)
  }
  assert.equal((await state()).windowing.tray,true)
  await app.evaluate(({screen})=>{globalThis.originalCursor=screen.getCursorScreenPoint.bind(screen)})
  await point(120,180)
  const menu=page.getByRole('button',{name:'主菜单',exact:true})
  await menu.click()
  await page.getByRole('menuitem',{name:'主窗口点击穿透'}).click()
  await row.waitFor()
  await ignored(true)
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='解锁主窗口')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'下一首')
  await page.keyboard.press('Escape')
  await row.waitFor({state:'detached'})
  await ignored(false)
  assert.ok(await menu.evaluate(el=>el===document.activeElement))
  console.log('PASS main menu, keyboard, Escape, focus and native unlock')
  const buttons=row.getByRole('button')
  for (const z of [1,1.25,1.5,1.75,2]) {
    await win.evaluate((w,z)=>{w.setContentSize(763,551);w.webContents.setZoomFactor(z)},z)
    await point(120,180)
    await lock()
    await row.waitFor()
    await ignored(true)
    await row.evaluate(el=>Promise.all(el.parentElement.getAnimations().map(a=>a.finished)))
    assert.equal(await buttons.count(),4)
    if (z===1 && env.LIGHTMUSIC_SHOTS)
      await row.screenshot({path:join(env.LIGHTMUSIC_SHOTS,'main-unlock.png')})
    assert.ok(await row.evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect()
      return x>=0&&Math.abs(2*x+width-innerWidth)<=1&&y===0&&height<=innerHeight &&
        el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight
    }))
    assert.ok(Math.abs(await win.evaluate(w=>w.webContents.getZoomFactor()) - z) <= Number.EPSILON * z)
    for(let i=0;i<4;i++) {
      await center(buttons.nth(i))
      await buttons.nth(i).click({trial:true})
      await point(5,120)
      await ignored(true)
    }
    if(z===1) {
      for (const [index,target] of [[3,ids[1]],[1,ids[0]]]) {
        await center(buttons.nth(index))
        await buttons.nth(index).click()
        await page.waitForFunction(async id=>(await window.light.initial()).current===id,target)
        assert.ok((await state()).mainClickThrough)
      }
      if ((await state()).playing) {
        await center(buttons.nth(2))
        await buttons.nth(2).click()
        await page.waitForFunction(async () => !(await window.light.initial()).playing)
      }
    }
    await center(buttons.first())
    await buttons.first().click()
    await row.waitFor({state:'detached'})
    await ignored(false)
    console.log('PASS native hit region, media controls and unlock at zoom',z)
  }
  await win.evaluate(w=>w.webContents.setZoomFactor(1))
  await point(4,130)
  await lock()
  await ignored(true)
  await win.evaluate(w=>w.hide())
  await ignored(false)
  assert.ok(!(await state()).mainClickThrough)
  await win.evaluate(w=>w.show())
  await app.evaluate(({Tray,screen})=>{
    screen.getCursorScreenPoint=globalThis.originalCursor
    const tip=Tray.prototype.setToolTip
    Tray.prototype.setToolTip=function(text) {
      globalThis.testTray=this
      Tray.prototype.setToolTip=tip
      return tip.call(this,text)
    }
  })
  await send({type:'settings',patch:{language:'en',reduce:true}})
  await lock()
  await row.getByRole('button',{name:'Unlock main window'}).waitFor()
  // Tray popups intentionally dismiss if the foreground changes while loading.
  await page.waitForFunction(()=>document.hasFocus())
  const opened=app.waitForEvent('window',{timeout:6000})
  await app.evaluate(()=>globalThis.testTray.emit('right-click',{}))
  const tray=await opened
  await tray.waitForURL(/#tray$/)
  await tray.waitForFunction(()=>document.hasFocus(),undefined,{timeout:5000})
  await tray.getByRole('button',{name:'Unlock main window'}).click({timeout:5000})
  await row.waitFor({state:'detached'})
  await ignored(false)
  await lock()
  await row.waitFor()
  await page.reload()
  await page.locator('main').waitFor()
  await ignored(false)
  assert.ok(!(await state()).mainClickThrough)
  assert.deepEqual(errors,[])
  console.log('PASS hide, tray rescue, reduced motion, English and reload')
} finally {
  await app.close()
}
