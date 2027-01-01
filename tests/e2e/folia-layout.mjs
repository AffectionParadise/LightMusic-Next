import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-layout-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE:profile.path, LIGHTMUSIC_TEST_WINDOWS:'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots=env.LIGHTMUSIC_SHOTS
if(shots)mkdirSync(shots,{recursive:true})
const id='a'.repeat(64)
const path=join(profile.path,id+'.wav')
writeFileSync(path,guideWave(80))
writeFileSync(join(profile.path,id+'.lrc'),'[00:00.00]LightMusic\n[00:05.00]Window sample')
writeFileSync(join(profile.path,'library.json'),JSON.stringify({
  version:1,data:{[id]:{id,path,filename:id+'.wav',title:'Layout · narrow window '.repeat(8),duration:80,bpm:112,format:'WAV'}},
  lists:[{id:'local',kind:'local',title:'Test',ids:[id]}],queue:[{id,key:id}],current:id,
  prefs:{style:'classic',foliaRandom:false,autoCheckUpdates:false,onlineLyrics:false,autoResume:false,
    hotSearch:false,output:'browser',mixNeuralAuto:false,followSystemMotion:false,followOS:false,cardMaterial:'liquid'}
}))
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio','--disable-audio-output']})
const page=await app.firstWindow()
page.setDefaultTimeout(8000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const win=await app.browserWindow(page)
const send=cmd=>page.evaluate(c=>window.light.send(c),cmd)
const patch=patch=>send({type:'settings',patch})
const button=name=>page.getByRole('button',{name,exact:true}).first()
const snap=async(name,region)=>{
  if(!shots)return
  await page.mouse.move(0,0)
  await page.waitForTimeout(260)
  const file = join(shots,name+'.png')
  if (name.startsWith('narrow-')) {
    await region.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const bytes=await win.evaluate(async b=>(await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(file,Buffer.from(bytes,'base64'))
  } else await region.screenshot({path:file})
}
const sizes=[[1366,768,1],[1920,1080,1.25],[2560,1440,1.5],[915,644,1.25],[804,611,1.5],
  [690,490,1],[690,490,1.25],[690,490,1.5],[690,490,1.75],[690,490,2]]
const resize=async ([width,height,zoom],en)=>{
  await win.evaluate((b,[width,height,zoom])=>{b.setContentSize(width,height);b.webContents.setZoomFactor(zoom)},[width,height,zoom])
  await patch({language:en?'en':'zh',languageSystem:false,reduce:en,appearanceMode:en?'light':'dark'})
  await page.waitForTimeout(330)
}
const checkInsets = async groups => {
  const insets = await groups.evaluateAll(rows => rows.map(row => {
    const box = row.getBoundingClientRect()
    const buttons = [...row.querySelectorAll(':scope > button')].map(b => b.getBoundingClientRect())
    const gaps = buttons.flatMap(b => [b.top - box.top, box.bottom - b.bottom, b.left - box.left, box.right - b.right])
    if (row.matches('.folia-current')) gaps.push(buttons[1].left - buttons[0].right)
    return { name: row.className, inset: gaps.length ? Math.min(...gaps) : 0 }
  }))
  assert.ok(insets.length)
  assert.deepEqual(insets.filter(row => row.inset < 2), [])
}
const checkMixer = async (handle, en, expanded) => {
  assert.equal(await handle.innerText(), en ? 'Stem mixer' : '分轨调音台')
  assert.equal(await handle.getAttribute('aria-expanded'), String(expanded))
  const arrow = await handle.evaluate(el => {
    const style = getComputedStyle(el, '::after')
    return [style.content !== 'none' && style.maskImage !== 'none', style.rotate]
  })
  assert.deepEqual(arrow, [true, expanded ? '180deg' : 'none'])
  const layout = await handle.evaluate(el => {
    const dialog = el.closest('.dialog')
    const label = dialog.querySelector(':scope > label')
    const text = document.createRange()
    text.selectNodeContents(label.firstChild)
    const gap = label.querySelector('input').getBoundingClientRect().left - text.getBoundingClientRect().right
    const deck = dialog.querySelector('.stem-deck')?.getBoundingClientRect()
    const toggle = el.getBoundingClientRect(), option = label.getBoundingClientRect()
    const columns = getComputedStyle(dialog).display === 'grid'
    return { gap, full: !columns || !deck || (deck.top >= Math.max(toggle.bottom, option.bottom) &&
      deck.left <= toggle.left + 1 && deck.right >= option.right - 1) }
  })
  assert.ok(layout.gap >= 4 && layout.gap <= 12, 'Auto-hide gap ' + layout.gap)
  assert.ok(layout.full, 'Stem mixer should span both columns below the controls')
}
const audit=async (region,name)=>{
  const check=await region.evaluate(root=>{
    const problems=[]
    for(const el of [root,...root.querySelectorAll('button,.segments,.slider-row,.folia-bpm-rule,.folia-bpm-range,.folia-shuffle-toolbar,.folia-strategy,small,.stem-deck,.stem-levels,.folia-pool label,.style-tools')]){
      if(!el.clientWidth || el.closest('[inert]'))continue
      if(el.scrollWidth>el.clientWidth+1||el.tagName==='BUTTON'&&el.scrollHeight>el.clientHeight+2)
        problems.push([el.className,el.textContent.slice(0,20),el.clientWidth,el.scrollWidth,el.clientHeight,el.scrollHeight])
    }
    for(const row of root.querySelectorAll('.folia-bpm-rule,.slider-row')){
      const bounds=Array.from(row.children,n=>n.getBoundingClientRect())
      for(let i=0;i<bounds.length;i++)for(const b of bounds.slice(i+1)){
        const a=bounds[i]
        if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
          problems.push([row.className,'overlap'])
      }
    }
    return {viewport:[innerWidth,innerHeight,devicePixelRatio],problems}
  })
  console.log(name,check.viewport,check.problems.slice(0,4))
  assert.deepEqual(check.problems,[],name)
}
try {
  await page.locator('main').waitFor()
  await send({type:'play',ids:[id]})
  await button('歌词选项').click()
  await page.getByRole('menuitem',{name:'歌词样式'}).click()
  const items=page.locator('.styles .style-item')
  await items.first().locator('button').first().hover()
  await checkInsets(items)
  const panel=page.locator('.folia-director')
  const head=panel.locator('button[aria-expanded]').first()
  await head.click()
  await panel.locator('.segment-setting').waitFor()
  await page.waitForTimeout(400)
  await snap('strategy',panel)
  const separation=await panel.locator('.segment-setting').evaluate(el=>
    el.lastElementChild.getBoundingClientRect().left-el.firstElementChild.getBoundingClientRect().right)
  assert.ok(separation>=0&&separation<48)
  await head.press('Enter')
  const leaving=panel.locator('.reveal-block[aria-hidden=true][inert]')
  await leaving.waitFor({state:'attached'})
  await head.press('Enter')
  await panel.locator('.folia-strategy').waitFor()
  await panel.locator('.folia-pool-actions [aria-expanded]').click()
  await panel.locator('.folia-pool').waitFor()
  await panel.locator('.folia-strategy').waitFor({state:'detached'})
  for (const en of [false,true]) for (const size of [sizes[0],sizes[6],sizes.at(-1)]) {
    await resize(size,en)
    await audit(panel,'pool '+en+' '+size)
    const toolbar = await panel.locator('.folia-shuffle-toolbar button').evaluateAll(buttons =>
      buttons.map(b => [b.offsetTop, b.offsetWidth, getComputedStyle(b, '::after').rotate]))
    assert.equal(toolbar[0][2], 'none')
    assert.equal(toolbar[1][2], '180deg')
    if (size[0] === 690) {
      assert.equal(toolbar[0][1], toolbar[1][1])
      assert.equal(toolbar[2][0], toolbar[3][0])
    }
    await audit(page.locator('.style-tools'),'filters '+en+' '+size)
    await panel.locator('.folia-pool label').last().click({trial:true})
    if(size[2]===2) await snap('narrow-pool-'+en,panel.locator('.folia-pool label').first())
  }
  await resize(sizes[0],false)
  await head.press('Enter')
  await panel.locator('.folia-pool').waitFor({state:'detached'})
  assert.ok(await head.evaluate(el=>document.activeElement===el))
  await panel.getByText('BPM 导演',{exact:true}).last().click()
  const rules=panel.locator('.folia-bpm-rule')
  await rules.first().waitFor()
  await snap('tempo',panel)
  for(const en of [false,true])for(const size of sizes){
    await resize(size,en)
    await rules.first().waitFor()
    await audit(panel,'strategy '+(en?'en ':'zh ')+size)
    await rules.last().locator('button').first().click({trial:true})
    if(size[0]===690 && size[2]===2)await snap('narrow-tempo-'+en,rules.first())
  }
  await resize(sizes[0],false)
  await page.keyboard.press('Escape')
  await page.locator('.styles').waitFor({state:'hidden'})
  await button('打开播放页').click()
  await page.locator('.folia-launch').click()
  const dialog=page.locator('.folia-tools .dialog')
  const handle=dialog.locator('.stem-mixer > button')
  await dialog.locator('.folia-current button:last-child').hover()
  await checkMixer(handle,false,false)
  await handle.click()
  const deck=dialog.locator('.stem-deck')
  await deck.waitFor()
  assert.ok(await deck.evaluate(el=>{
    const css=getComputedStyle(el)
    return css.backgroundImage!=='none' && css.backdropFilter!=='none' && css.boxShadow!=='none' &&
      css.borderRadius===css.getPropertyValue('--card-radius').trim()
  }))
  await snap('mixer',dialog)
  for(const en of [false,true])for(const size of sizes){
    await resize(size,en)
    await checkMixer(handle,en,true)
    await checkInsets(dialog.locator('.folia-current'))
    const labels=en?['Drums','Bass','Other','Vocals']:['鼓组','贝斯','其他伴奏','人声']
    assert.deepEqual(await deck.locator('.slider-row > span:first-child').allTextContents(),labels)
    for(const label of labels)assert.equal(await deck.getByText(label,{exact:true}).count(),1)
    await audit(deck,'mixer '+(en?'en ':'zh ')+size)
    assert.equal(await deck.locator('.stem-presets button:disabled').count(),3)
    await deck.locator('.slider-row').last().scrollIntoViewIfNeeded()
    if(size[0]===690 && size[2]===2)await snap('narrow-mixer-'+en,deck.locator('.slider-row').last())
  }
  await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'})
  await audit(deck,'forced colors')
  await handle.press('Space')
  await deck.waitFor({state:'detached'})
  await checkMixer(handle,true,false)
  assert.ok(await handle.evaluate(el=>el===document.activeElement))
  await page.keyboard.press('Escape')
  await page.locator('.folia-launch:focus').waitFor()
  console.log('PASS disjoint panels, exit/reverse, no duplicate labels, disabled presets, focus and geometry')
  assert.deepEqual(errors,[])
} finally {
  await app.close()
}
