// Offline fixture. No network media, account or real download directory.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-directory-jobs-'))
const folder = join(profile.path,'test')
mkdirSync(folder)
const tracks = {
  one: {}, two: { remote: { payDown: 1, isVip: 1 } },
  denied: { noDownload: true }, restricted: { restricted: true },
  drm: { remote: { isDrm: 1 } }, clip: { remote: { previewOnly: 1 } },
  video: { video:true, remote:{canDownload:false} },
  episode: { source:'XM', remote:{publicFeed:true,podcastAttachment:false} },
  offline: { missing: true }, suggestion: { source: 'QQ', remote:{suggestion:true} },
  local: { path:join(folder,'local.wav') }
}
const data = Object.fromEntries(Object.entries(tracks).map(([id,patch],i)=>[id,{
  id,title:id,artist:'测试',album:'样本',duration:30,source:'NC',format:'NC',...patch,remote:{id:i+1,...patch.remote}
}]))
writeFileSync(join(profile.path,'library.json'),JSON.stringify({
  version:1,folder,data,lists:[{id:'local',kind:'local',title:'本地音乐',ids:[]}],
  prefs:{autoResume:false,autoCheckUpdates:false,hotSearch:false,onlineLyrics:false,downloadSwitch:false,language:'zh',reduce:true},
  favorites:[{kind:'rank',source:'NC',id:'42',name:'目录验收',by:'测试'}]
}))
const env = {...process.env,LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({env,args:[resolve('.'),'--mute-audio']})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  await w.locator('main').waitFor()
  await app.evaluate(()=>{
    const rows=Array.from({length:63},(_,i)=>({id:i+1,name:'测试'+(i+1),ar:[{name:'演示'}],dt:30000}))
    globalThis.fetch=async input=>{
      const u = new URL(input.url||input)
      if(u.pathname==='/api/v6/playlist/detail') return Response.json({code:200,playlist:{
        id:42,tracks:rows,trackIds:[{},...rows,rows[0],{}],trackCount:68
      }})
      if(u.pathname==='/api/v3/song/detail') return Response.json({code:200,songs:rows})
      return new Response(null,{status:403})
    }
  })
  const jobs=()=>w.evaluate(async()=> (await window.light.initial()).jobs.slice().reverse())
  const dialog=w.locator('dialog.decision[open][data-kind="audio"]')
  const title=dialog.locator('#decision-title')
  const description=dialog.locator('#decision-description')
  const answer=async choice=>{
    await dialog.locator('[data-answer="'+choice+'"]').click()
    await dialog.waitFor({state:'hidden'})
  }
  const start=async ids=>{
    await w.evaluate(ids=>{
      window.testCommand=window.light.send({type:'downloadDirectory',name:'混合目录',destination:'root',ids})
    },ids)
    await title.waitFor()
  }
  const mixed=['one','denied','one','drm','video','clip','restricted','two','episode','offline','suggestion','local']
  await start(mixed)
  assert.equal(await title.textContent(),'确认下载 · 2')
  assert.match(await description.textContent(),/合并重复曲目 · 1/)
  assert.match(await description.textContent(),/不可下载.* · 9/)
  await answer('cancel')
  assert.deepEqual(await jobs(),[])
  await start(mixed)
  await answer('alternate')
  assert.deepEqual((await jobs()).map(j=>j.trackId),['one','two'])
  const submit=ids=>w.evaluate(ids=>window.light.send({type:'downloadDirectory',name:'测试',destination:'root',ids}),ids)
  assert.match(await submit(['one','two']),/已在.*队列/)
  assert.match(await submit(['denied','video','clip']),/没有可下载/)
  assert.equal((await jobs()).length,2)
  console.log('PASS local, blocked, restricted, trial, DRM, prior labels, duplicate and already queued')
  await w.locator('aside .nav').filter({hasText:'我的收藏'}).click()
  const tabs=w.locator('.favorite-tabs')
  const tab=tabs.getByRole('button',{name:'榜单',exact:true})
  if (await tab.isVisible()) await tab.click()
  else {
    await tabs.getByRole('button',{name:'更多分类'}).click()
    await w.getByRole('menuitem',{name:/^榜单 · /}).click()
  }
  const card=w.locator('.favorites-page .tile').filter({hasText:'目录验收'})
  for (const choice of ['保存到单独文件夹','仅放在下载目录']) {
    await card.click({button:'right'})
    await w.getByRole('menuitem',{name:'下载全部'}).hover()
    await w.getByRole('menuitem',{name:choice}).click()
    await title.waitFor()
    assert.equal(await title.textContent(),'确认下载 · 63')
    assert.match(await description.textContent(),/合并重复曲目 · 1/)
    assert.match(await description.textContent(),/缺失.* · 4/)
    await answer(choice==='保存到单独文件夹'?'cancel':'alternate')
  }
  const batch=(await jobs()).slice(2)
  assert.deepEqual(batch.map(j=>j.title),Array.from({length:63},(_,i)=>'测试'+(i+1)))
  assert.ok(batch.every(j=>j.state==='已暂停' && !j.subfolder && !j.bytes))
  console.log('PASS menu destinations, cancel, 63 ordered tracks, 4 missing and 1 duplicate')
  await w.evaluate(()=>window.light.send({type:'settings',patch:{language:'en',downloadSwitch:true}}))
  await start(['denied','one','video'])
  assert.equal(await title.textContent(),'Review downloads · 1')
  assert.match(await description.textContent(),/alternative/i)
  assert.match(await description.textContent(),/Already queued · 1/)
  await answer('cancel')
  assert.deepEqual(readdirSync(folder),[])
  console.log('PASS English preview, explicit automatic matching and no file creation')
} finally {
  await app.close()
}
