import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using root=mkdtempDisposableSync(join(tmpdir(),'lm-display-'))
const env={...process.env,LIGHTMUSIC_PROFILE:root.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const path=join(root.path,'Fixture.wav'), original=guideWave(90)
writeFileSync(path,original)
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio']})
const w=await app.firstWindow()
const win=await app.browserWindow(w)
w.setDefaultTimeout(8000)
const errors=[]
w.on('pageerror',e=>errors.push(e.message))
const send=c=>w.evaluate(command=>window.light.send(command),c)
const panel=w.locator('.tag-editor')
const field=name=>panel.locator('#display-'+name)
const zoom=(width,height,factor)=>win.evaluate((win,[a,b,f])=>{
  win.setContentSize(a,b)
  win.webContents.setZoomFactor(f)
},[width,height,factor])
const capture=async name=>{
  if(!env.LIGHTMUSIC_SHOTS)return
  mkdirSync(env.LIGHTMUSIC_SHOTS,{recursive:true})
  await w.screenshot({path:join(env.LIGHTMUSIC_SHOTS,name+'.png'),scale:'css'})
}
const open=async en=>{
  await w.locator('.local-music [data-track]').first().click({button:'right'})
  await w.getByRole('menuitem',{name:en?'Edit file tags':'编辑文件标签'}).click()
  if(!en){
    const bpm=panel.locator('#tag-input-bpm')
    await bpm.focus()
    await bpm.evaluate(el=>el.scrollIntoView({block:'end'}))
    const ime=await w.context().newCDPSession(w)
    const compose=text=>ime.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length})
    try {
      // 预编辑不可变成待保存的标签或数值错误，取消后仍保留原值。
      const original=await bpm.inputValue()
      await compose('n')
      assert.ok((await bpm.inputValue()).includes('n'))
      assert.equal(await panel.locator('#tag-range-bpm').count(),0)
      assert.ok(await panel.getByRole('button',{name:'保存标签'}).isDisabled())
      await compose('')
      assert.equal(await bpm.inputValue(),original)
      await compose('n')
      const clear=bpm.locator('..').locator('.field-clear')
      await clear.click()
      assert.ok(await bpm.evaluate(el=>!el.value && el===document.activeElement))
      assert.equal(await panel.locator('#tag-range-bpm').count(),0)
    } finally {
      await ime.detach()
    }
  }
  await panel.getByRole('tab').first().press('End')
  await field('title').waitFor()
}
try{
  await w.locator('main').waitFor()
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]})},path)
  await send({type:'files'})
  const [id]=await w.evaluate(async()=>(await window.light.initial()).lists.find(l=>l.id==='local').ids)
  for(const en of [false,true]){
    await zoom(1366,768,1)
    await send({type:'settings',patch:{languageSystem:false,language:en?'en':'zh',appearanceMode:en?'light':'dark',reduce:en}})
    await w.locator('aside .nav[aria-label="'+(en?'Local music':'本地音乐')+'"]').click()
    await open(en)
    await field('title').fill('Display')
    // 组字结束那一帧有些输入法只返回 229，不能将取消候选误当成关闭编辑器。
    await field('title').evaluate(el => {
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:229,bubbles:true,cancelable:true}))
    })
    assert.ok(await field('title').evaluate(el=>el.value==='Display' && el===document.activeElement))
    await field('title').press('Tab')
    const clear=field('title').locator('..').locator('.field-clear')
    assert.ok(await clear.evaluate(el=>el===document.activeElement))
    await clear.press('Enter')
    assert.ok(await field('title').evaluate(el=>!el.value && el===document.activeElement))
    // 外置候选窗可能完全不发组字事件。按下清空键时需让编辑焦点离开一次，松开后再归还。
    await field('title').fill('候选')
    await clear.hover()
    await w.mouse.down()
    try {
      assert.ok(await clear.evaluate(el=>el===document.activeElement))
    } finally {
      await w.mouse.up()
    }
    assert.ok(await field('title').evaluate(el=>!el.value && el===document.activeElement))
    await field('title').fill('Display')
    await field('artist').fill('Test artist')
    await field('album').fill('Album')
    const save=panel.getByRole('button',{name:en?'Save display':'保存显示'})
    for(const size of [[1366,768,1],[1920,1080,1.25],[2560,1440,1.5],[805,562,1.75],[690,490,2]]){
      await zoom(...size)
      await field('album').click()
      if(!en)await save.click({trial:true})
      const info=await panel.evaluate(el=>{
        const r=el.getBoundingClientRect(),body=el.querySelector('.body')
        const extra=[...el.querySelectorAll('.tag-tabs,.body,.tag-display,.end,button')].filter(b=>b.scrollWidth>b.clientWidth+1)
          .map(b=>[b.className,b.scrollWidth,b.clientWidth])
        return [innerWidth,innerHeight,body.clientHeight,extra,r.left,r.top,r.right,r.bottom]
      })
      console.log(en,size,info)
      if(size[2]===2||size[2]===1)await capture('display-'+en+'-'+size[2])
      const [width,height,space,extra,x,y,right,bottom]=info
      assert.ok(space>=80&&x>=-1&&y>=-1&&right<=width+1&&bottom<=height+1&&!extra.length)
    }
    await zoom(1366,768,1)
    if(!en){
      const buffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z9sAAAAASUVORK5CYII=','base64')
      await panel.locator('input[type=file]').setInputFiles({name:'cover.png',mimeType:'image/png',buffer})
      await panel.locator('img').waitFor()
      await save.click()
      await panel.getByRole('alert').waitFor()
      assert.equal(await field('title').inputValue(),'Display')
      const image=await w.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1])
      await panel.locator('input[type=file]').setInputFiles({name:'valid.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')})
      await panel.getByRole('alert').waitFor({state:'detached'})
      await save.click()
      await panel.waitFor({state:'detached'})
      const track=await w.evaluate(async id=>(await window.light.initial()).tracks[id],id)
      assert.equal(track.coverSource,'manual')
      assert.deepEqual([track.title,track.artist,track.album],['Display','Test artist','Album'])
    }else{
      for(const key of ['title','artist','album'])await field(key).fill('')
      await panel.getByRole('button',{name:'Clear override'}).click()
      await save.click()
      await panel.waitFor({state:'detached'})
      assert.equal(await w.evaluate(async id=>(await window.light.initial()).tracks[id].displayFields,id),undefined)
    }
    await panel.waitFor({state:'detached'})
  }
  assert.ok(readFileSync(path).equals(original))
  assert.deepEqual(errors,[])
  console.log('PASS display and reset, no file writes, 10 language/scale checks')
}catch(error){
  console.log('view', (await w.locator('main').innerText()).slice(-155),errors,
    await w.evaluate(async()=>Object.values((await window.light.initial()).tracks).map(t=>[t.title,t.coverSource,t.displayFields])))
  throw error
}finally{await app.close()}
