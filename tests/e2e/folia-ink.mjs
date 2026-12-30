import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'light-ink-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE:profile.path, LIGHTMUSIC_TEST_WINDOWS:'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path,'library.json'), JSON.stringify({
  version:1, lists:[], data:{}, prefs:{autoCheckUpdates:false, hotSearch:false, onlineLyrics:false, translation:true}
}))
const app = await electron.launch({ args:[resolve('.'),'--mute-audio','--disable-audio-output'],env })
try {
  const page = await app.firstWindow()
  const issues = []
  page.setDefaultTimeout(12000)
  page.on('pageerror',err=>issues.push(err.message))
  await page.locator('main').waitFor()
  await page.context().addInitScript(() => {
    // 只观察演示中 Miro 的实际字形布局，不改尺寸、帧时序、绘制操作或歌词数据。
    const proto = CanvasRenderingContext2D.prototype
    const measure = proto.measureText
    const write = proto.fillText
    const events = window.inkEvents = { paper:0, translated:0, original:0, missing:0 }
    proto.measureText = function (text) {
      if (this.font.includes('100px')) {
        if (text === '轻') events.translated++
        if (text === 'L') events.original++
        if (text === '夜') events.missing++
      }
      return measure.apply(this,arguments)
    }
    proto.fillText = function (text) {
      if (text === 'FOLIA   /   MIRO') events.paper++
      return write.apply(this,arguments)
    }
  })
  const click = name=>page.getByRole('button',{name,exact:true}).first().click()
  await page.keyboard.press('Escape')
  await click('歌词选项')
  await page.getByRole('menuitem',{name:'歌词样式'}).click()
  for(const mode of ['miro','classic','cadenza','fume','nebbia']) {
    const entry = page.locator('[data-edit="'+mode+'"]')
    await entry.click()
    const frame = page.frameLocator('.fx-parameters iframe')
    const preview = page.locator('.fx-screen iframe[data-stage-state=ready]')
    await preview.waitFor()
    const host = await (await preview.elementHandle()).contentFrame()
    await host.waitForFunction(m=>document.querySelector('#stage')?.dataset.mode===m,mode)
    const toggle = name=>frame.getByRole('switch',{name,exact:true})
    if (mode==='miro') {
      await page.locator('.fx-screen canvas.ambient[data-scene=visual]').waitFor()
      assert.equal(await preview.evaluate(el => getComputedStyle(el).mixBlendMode), 'normal')
      await host.waitForFunction(()=>window.inkEvents.paper>=2 && window.inkEvents.original>0)
      const swap = toggle('主歌词与译文互换')
      await swap.check()
      await host.waitForFunction(()=>window.inkEvents.translated>0 && window.inkEvents.missing>0)
      const transparent = toggle('背景透明')
      const snow = toggle('雾笺 · 雪夜街道')
      await transparent.check()
      await snow.check()
      assert.equal(await transparent.isChecked(),false)
      await host.waitForFunction(()=>document.querySelectorAll('#stage canvas').length>=3)
      await transparent.check()
      assert.equal(await snow.isChecked(),false)
      await host.waitForFunction(()=>document.querySelectorAll('#stage canvas').length===1)
      await transparent.uncheck()
      const last = await host.evaluate(()=>window.inkEvents.paper)
      await host.waitForFunction(n=>window.inkEvents.paper>n,last)
      console.log('PASS Miro paper, translated glyph, original fallback, snow, transparency and return')
    } else {
      const sw = toggle(mode==='nebbia'?'直接手写':'手写笔画')
      await sw.check()
      assert.ok(await sw.isChecked())
      await sw.uncheck()
      assert.equal(await sw.isChecked(),false)
      await sw.check()
    }
    await click('仅保存')
    const key = mode==='miro'?'swapTranslation':mode==='nebbia'?'directWrite':'handwriting'
    await page.waitForFunction(async ([m,k])=>{
      const s = await window.light.initial()
      return s.prefs.foliaProfiles[m]?.tuning?.[k]===true
    },[mode,key])
    await entry.waitFor()
    console.log('PASS '+mode+' stage, parameter and saved profile')
  }
  assert.deepEqual(issues,[])
} finally { await app.close() }
