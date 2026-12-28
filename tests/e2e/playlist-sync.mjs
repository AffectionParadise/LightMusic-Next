// 用可变模拟来源验证实际目录适配器。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using root=mkdtempDisposableSync(join(tmpdir(),'lm-list-source-'))
const env={...process.env,LIGHTMUSIC_PROFILE:root.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio']})
const w=await app.firstWindow()
const windowHandle=await app.browserWindow(w)
w.setDefaultTimeout(8000)
const errors=[]
w.on('pageerror',error=>errors.push(error.message))
const btn=name=>w.getByRole('button',{name,exact:true})
const action=name=>w.getByRole('menuitem',{name})
const copy=()=>btn('转存或刷新歌单').click()
const state=()=>w.evaluate(()=>window.light.initial())
const linked=async()=>(await state()).lists.find(l=>l.origin)
const zoom=([width,height,factor])=>windowHandle.evaluate((win,[width,height,factor])=>{
  win.setContentSize(width,height)
  win.webContents.setZoomFactor(factor)
},[width,height,factor])
const capture=async(name,locator)=>{
  if(!env.LIGHTMUSIC_SHOTS)return
  mkdirSync(env.LIGHTMUSIC_SHOTS,{recursive:true})
  await locator.screenshot({path:join(env.LIGHTMUSIC_SHOTS,name+'.png'),scale:'css'})
}
try{
  await w.locator('main').waitFor()
  await app.evaluate(()=>{
    globalThis.playlistFixture={version:1,calls:0}
    globalThis.fetch=async(input)=>{
      const url=new URL(input.url||input)
      const provider=globalThis.playlistFixture
      if(url.host!=='music.163.com'||!url.pathname.endsWith('/playlist/detail'))
        return new Response('',{status:503})
      if(url.searchParams.get('n')!=='1')provider.calls++
      const ids=provider.version===1?Array.from({length:32},(_,i)=>i===31?1:i+1):[4,32,33,32]
      return Response.json({code:200,playlist:{
        id:123,name:'涟漪测试',trackCount:ids.length,creator:{nickname:'Test',userId:99},
        tracks:ids.map(id=>({id,name:'示例曲目 '+id,ar:[{id:4,name:'合成样本'}],al:{id:1,name:'唱片'},dt:180000}))
      }})
    }
  })
  await w.locator('aside .nav').filter({hasText:'搜索'}).click()
  await w.getByLabel('搜索类型',{exact:true}).selectOption('playlistId')
  await w.getByLabel('搜索音源',{exact:true}).selectOption('NC')
  const field=w.getByLabel('输入歌单 ID',{exact:true})
  await field.fill('123')
  await field.press('Enter')
  await w.locator('.entity-detail').waitFor()
  await w.locator('.playlist-save').waitFor()
  const modes=[[1366,768,1],[1920,1080,1.25],[2560,1440,1.5],[805,562,1.75],[690,490,2]]
  for(const en of [false,true]){
    await w.evaluate(en=>window.light.send({type:'settings',patch:{languageSystem:false,language:en?'en':'zh',
      reduce:en,appearanceMode:en?'light':'dark'}}),en)
    const trigger=btn(en?'Copy or refresh playlist':'转存或刷新歌单')
    for(const size of modes) {
      await zoom(size)
      await trigger.waitFor()
      const adjacent=await trigger.evaluate(button=>{
        const related=button.previousElementSibling
        if(!related?.matches('.artist-related'))return false
        const a=related.getBoundingClientRect(),b=button.getBoundingClientRect()
        return b.left>=a.right && Math.abs(a.top+a.height/2-b.top-b.height/2)<1 && b.right<=innerWidth+1
      })
      assert.ok(adjacent,'Copy must stay to the right of similar playlists at '+size)
      await trigger.click()
      const first=action(en?/Keep original source/:/按原音源转存/)
      await first.waitFor()
      await first.click({trial:true})
      const ok=await first.evaluate(el=>{
        const b=el.getBoundingClientRect(), panel=el.closest('.popup-menu')
        return b.left>=-1&&b.top>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1&&
          panel.scrollWidth<=panel.clientWidth+1&&el.scrollWidth<=el.clientWidth+1
      })
      assert.ok(ok,String([en,...size]))
      await w.keyboard.press('Escape')
      await w.waitForFunction(()=>document.activeElement?.querySelector('[data-icon="playlistLink"]'))
    }
  }
  console.log('PASS detail actions, popup focus and five scales in Chinese and English')
  await zoom(modes[0])
  await w.evaluate(()=>window.light.send({type:'settings',patch:{language:'zh'}}))
  await copy()
  await action(/按原音源转存/).click()
  await btn('转存并关联').waitFor()
  await capture('playlist-source',w.getByRole('dialog').filter({has:btn('转存并关联')}))
  await w.keyboard.press('Escape')
  assert.ok(!(await linked()))
  await copy()
  await action(/按原音源转存/).click()
  await btn('转存并关联').click()
  await w.waitForFunction(async()=>!!(await window.light.initial()).lists.find(l=>l.origin))
  const list=await linked()
  assert.equal(list.ids.length,31)
  assert.deepEqual(list.origin,{source:'NC',id:'123',target:'NC'})
  assert.ok(await app.evaluate(()=>globalThis.playlistFixture.calls>=5))
  await app.evaluate(()=>{globalThis.playlistFixture.version=2})
  await copy()
  await action(/刷新转存歌单/).click()
  await btn('追加新曲目').click()
  await w.waitForFunction(async()=>(await window.light.initial()).lists.find(l=>l.origin)?.ids.length===33)
  const after=await linked()
  assert.deepEqual(after.ids.slice(0,31),list.ids)
  const nav=w.locator('aside .nav').filter({hasText:list.title})
  await nav.click({button:'right'})
  await action('从原歌单刷新').click()
  await w.getByText('新增 · 0',{exact:true}).waitFor()
  await w.keyboard.press('Escape')
  assert.deepEqual((await linked()).ids,after.ids)
  await nav.click({button:'right'})
  await action('解除来源关联').click()
  await btn('解除关联').click()
  await w.waitForFunction(async()=>!(await window.light.initial()).lists.some(l=>l.origin))
  assert.deepEqual((await state()).lists.find(l=>l.id===list.id).ids,after.ids)
  assert.deepEqual(errors,[])
  console.log('PASS preview, cancel, two-page copy, repeated source rows, incremental refresh twice and unlink')
}catch(error){
  console.log('test view', (await w.locator('main').innerText()).slice(-440),errors,await app.evaluate(()=>globalThis.playlistFixture))
  throw error
}finally{await app.close()}
