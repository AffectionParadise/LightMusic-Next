import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve,join } from 'node:path'
using profile=mkdtempDisposableSync(join(tmpdir(),'lm-kg-mixes-'))
const env={...process.env,LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio']})
const w=await app.firstWindow()
w.setDefaultTimeout(6500)
const errors=[]
w.on('pageerror',e=>errors.push(e.message))
const codes=['3006','3001','3004','3014','3101','3005']
const panel=w.locator('.account-content')
const choose=name=>panel.getByRole('button',{name,exact:true}).first().click()
try{
  await w.locator('main').waitFor()
  const win=await app.browserWindow(w)
  await app.evaluate(({ipcMain},codes)=>{
    ipcMain.removeHandler('source-account')
    globalThis.feedbackCount=0
    const accounts=[{source:'KG',phase:'active',revision:1,name:'Guest',checked:Date.now(),feeds:['recommended','fm','dailyHistory']}]
    const song=key=>({key,identity:key,title:'Sample '+key,subtitle:'Studio',duration:30,kind:'song'})
    ipcMain.handle('source-account',(_,q)=>{
      if(q.op==='feed'){
        if(q.variant && globalThis.failVariants?.delete(q.variant))return {accounts,error:'network'}
        if(q.feed==='dailyHistory')return {accounts,page:{
          items:[song(q.variant||'latest')],group:q.variant||'Recent',more:false,
          selectedVariant:q.variant,variants:['2026-04-09','2026-01-07'].map(id=>({id,name:id}))}}
        if(q.feed==='fm')return {accounts,page:{items:[{...song('radio'),feedback:'fm'}],more:false}}
        return {accounts,page:{items:[song(q.variant||'base')],more:false,selectedVariant:q.variant,
          variants:codes.map(id=>({id,name:'分类 '+id}))}}
      }
      if(q.op==='dislike'){
        globalThis.feedbackCount++
        return {accounts,page:{items:[song('new')],more:false}}
      }
      return {accounts}
    })
  },codes)
  for(const en of [false,true]){
    await app.evaluate(()=>{globalThis.failVariants=new Set(['3006','2026-04-09'])})
    await win.evaluate((win,en)=>win.setContentSize(...(en?[815,580]:[1366,768])),en)
    await w.evaluate(en=>window.light.send({type:'settings',patch:{languageSystem:false,language:en?'en':'zh',
      reduce:en,appearanceMode:en?'light':'dark'}}),en)
    await w.reload()
    await w.locator('.account-nav[data-source=KG]').first().click()
    await choose(en?'Style mix':'风格推荐')
    const trigger=panel.locator('.account-tools').getByRole('button',{name:en?'Mix category':'推荐类型'})
    for(const [i,code] of codes.entries()){
      await trigger.click()
      const menu=w.locator('.popup-menu').last()
      const name=en?['VIP picks','Made for you','Hidden gems','Similar listeners','Concept picks','Trending now'][i]:'分类 '+code
      await menu.getByText(name,{exact:true}).click()
      if(!i){
        const retry=panel.locator('.account-recovery button').last()
        await retry.waitFor()
        assert.equal(await trigger.count(),1)
        assert.equal(await trigger.textContent(),name)
        assert.equal(await panel.locator('[data-item]').count(),0)
        await retry.click()
      }
      await panel.getByText('Sample '+code,{exact:true}).waitFor()
      assert.ok(await trigger.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    }
    await choose(en?'Past daily mixes':'历史日推')
    const dates=panel.getByRole('button',{name:en?'Choose date':'选择日期'})
    await dates.click()
    await w.locator('.popup-menu').getByText('2026-04-09',{exact:true}).click()
    await panel.locator('.account-recovery button').last().waitFor()
    assert.equal(await dates.textContent(),'2026-04-09')
    await dates.click()
    await w.locator('.popup-menu').getByText('2026-01-07',{exact:true}).click()
    await panel.getByText('Sample 2026-01-07',{exact:true}).waitFor()
    assert.ok(await dates.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await dates.click()
    await w.locator('.popup-menu').getByText(en?'All dates':'全部日期',{exact:true}).click()
    await panel.getByText('Sample latest',{exact:true}).waitFor()
    await choose(en?'Personal radio':'私人 FM')
    await panel.getByText('Sample radio',{exact:true}).waitFor()
    assert.equal(await dates.count(),0)
    for(const confirm of [false,true]){
      await panel.getByRole('button',{name:en?'More actions':'更多操作',exact:true}).last().click()
      await w.locator('.popup-menu').getByText(en?'Not interested':'不感兴趣',{exact:true}).click()
      await w.getByRole('dialog').getByRole('button',{name:confirm?(en?'Recommend less like this':'减少此类推荐'):(en?'Cancel':'取消'),exact:true}).click()
      await panel.getByText('Sample '+(confirm?'new':'radio'),{exact:true}).waitFor()
    }
    assert.equal(await panel.getByText('Sample radio',{exact:true}).count(),0)
    console.log('PASS',en?'en':'zh','six mix categories, history date and reset, radio feedback confirmation, cancel, replacement')
  }
  assert.equal(await app.evaluate(()=>globalThis.feedbackCount),2)
  assert.deepEqual(errors,[])
}catch(e){
  console.log((await panel.innerText().catch(()=>'')).slice(0,210),errors)
  throw e
}finally{await app.close()}
