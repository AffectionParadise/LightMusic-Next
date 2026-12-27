import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(),'lm-local-matches-'))
const ids = Array.from({length:4},(_,i)=>String(i+1).repeat(64))
const data = Object.fromEntries(ids.map((id,i)=>[id,{
  id,path:join(profile.path,id+'.wav'),filename:i===3?'Needle.wav':i+'.wav',title:'Item '+i,
  artist:'Voice',album:['First','First','Second','Third'][i],albumArtist:i===3?'Other':'Needle',
  duration:10, format:'WAV',coverChecked:true,qualityChecked:true
}]))
writeFileSync(join(profile.path,'library.json'),JSON.stringify({
  version:1,data,lists:[
    {id:'local',kind:'local',title:'本地音乐',ids},{id:'liked',kind:'collection',title:'我的收藏',ids:[]},
    {id:'first-list',kind:'local',title:'Needle '+ 'Playlist '.repeat(8),ids:ids.slice(1)},
    {id:'last-list',kind:'local',title:'Needle only',ids:[]}
  ],
  prefs:{followOS:false,autoCheckUpdates:false,hotSearch:false,onlineLyrics:false,rememberTabs:false,
    rememberLibraryPage:false,rememberSearch:false,language:'zh',followSystemMotion:false}
}))
const env = {...process.env,LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({env,args:[resolve('.'),'--mute-audio','--disable-audio-output']})
const page=await app.firstWindow()
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(6500)
const win=await app.browserWindow(page)
const album=page.locator('[data-local-match="album"]')
const playlist=page.locator('[data-local-match="playlist"]')
const field=page.locator('.local-music .filter input')
const back=page.locator('.heading .result-back')
const checkReturn=async hit=>{
  await page.locator('[data-local-match]:focus').waitFor()
  assert.equal(await field.inputValue(),'Needle')
  assert.ok(await hit.evaluate(b=>document.activeElement===b))
}
try {
  await page.locator('main').waitFor()
  await field.fill('Needle')
  await album.waitFor()
  assert.equal(await page.locator('.local-music .track-line[data-row]').count(),4)
  assert.match(await album.innerText(),/First/)
  await page.getByRole('button',{name:'下一个专辑'}).click()
  assert.match(await album.innerText(),/Second/)
  await album.press('Enter')
  const returnGroup=page.getByRole('button',{name:'返回搜索结果'})
  await returnGroup.waitFor()
  assert.match(await page.locator('.music-release').innerText(),/Second/)
  assert.equal(await field.inputValue(),'')
  await returnGroup.click()
  await checkReturn(album)
  assert.match(await album.innerText(),/Second/)
  await playlist.click()
  await back.waitFor()
  await page.keyboard.press('Alt+ArrowLeft')
  await checkReturn(playlist)
  await page.getByRole('button',{name:'下一个歌单'}).click()
  await playlist.press('Enter')
  await back.waitFor()
  assert.equal(await page.locator('.heading h1').innerText(),'Needle only')
  await page.keyboard.press('Escape')
  await checkReturn(playlist)
  assert.match(await playlist.innerText(),/Needle only/)
  await field.fill('only')
  await album.waitFor({state:'detached'})
  await playlist.click()
  await back.click()
  await playlist.waitFor()
  assert.equal(await field.inputValue(),'only')
  await field.fill('absent')
  await page.locator('.local-matches').waitFor({state:'detached'})
  await field.fill('Needle')
  await playlist.waitFor()
  console.log('PASS album artist, filename, playlist, empty list, back and keyboard focus')
  for(const en of [true,false]){
    await page.evaluate(en=>window.light.send({type:'settings',patch:{language:en?'en':'zh',languageSystem:false,reduce:en}}),en)
    for(const zoom of [1,1.25,1.5,1.75,2]){
      await win.evaluate((w,z)=>{w.setContentSize(690,490);w.webContents.setZoomFactor(z)},zoom)
      await page.waitForTimeout(350)
      await playlist.click({trial:true})
      const failed=await page.locator('.local-matches,.local-match,.local-match small').evaluateAll(nodes=>
        nodes.filter(node=>node.scrollWidth>node.clientWidth+1).map(n=>[n.className,n.clientWidth,n.scrollWidth]))
      assert.deepEqual(failed,[])
    }
  }
  console.log('PASS both languages and five zoom levels')
  assert.deepEqual(errors,[])
} finally { await app.close() }
