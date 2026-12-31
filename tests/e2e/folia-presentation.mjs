import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

const profile = mkdtempDisposableSync(join(tmpdir(), 'light-folia-presentation-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
let app
try {
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false }
  }))
  app = await launch()
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const click = name => w.getByRole('button', { name, exact: true }).first().click()
  const prefs = () => w.evaluate(async () => (await window.light.initial()).prefs)
  const changed = (key, value) => w.waitForFunction(async ([key, value]) =>
    (await window.light.initial()).prefs.foliaDisplay[key] === value, [key, value])
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await click('设置')
  await w.locator('.pref-grid nav button').nth(1).click()
  const panel = w.locator('.folia-groups')
  const heading = name => panel.locator('[data-group="' + name + '"] .folia-group-heading')
  const options = panel.locator('.folia-presentation-fields')
  await heading('backdrop').waitFor()
  assert.equal(await panel.locator('.folia-group-heading').count(), 6)
  const checkInsets = async () => {
    const rows = await panel.locator('.folia-group').evaluateAll(groups => groups.map(group => {
      const heading = group.querySelector('.folia-group-heading')
      const box = heading.getBoundingClientRect()
      const [title, summary, arrow] = Array.from(heading.children, el => el.getBoundingClientRect())
      const card = group.querySelector('.folia-presentation-fields')
      const bounds = group.getBoundingClientRect()
      const end = bounds.bottom - parseFloat(getComputedStyle(group).borderBottomWidth)
      return {
        name: group.dataset.group,
        left: title.left - box.left, right: box.right - arrow.right,
        top: Math.min(title.top, summary.top) - box.top,
        bottom: box.bottom - Math.max(title.bottom, summary.bottom),
        overflow: heading.scrollWidth - heading.clientWidth,
        gap: card && [card.getBoundingClientRect().top - box.bottom, end - card.getBoundingClientRect().bottom],
        indent: card && card.firstElementChild.getBoundingClientRect().left - title.left
      }
    }))
    for (const row of rows) {
      const message = JSON.stringify(row)
      assert.ok(row.left >= 10 && Math.abs(row.left - row.right) < 1, message)
      assert.ok(row.top >= 8 && Math.abs(row.top - row.bottom) < 1 && row.overflow <= 1, message)
      if (row.gap) {
        assert.ok(row.gap[0] >= 6 && Math.abs(row.gap[0] - row.gap[1]) < 1, message)
        assert.ok(Math.abs(row.indent) < 1, message)
      }
    }
  }
  await checkInsets()
  for (const [term, key] of [['座位声场','cinema'], ['BPM 导演','strategy'], ['副轨字体','fonts'],
    ['预告','subtitles'], ['边缘暗角','backdrop'], ['和声底色','lyrics']]) {
    const title = await heading(key).getAttribute('data-setting-label')
    const field = w.locator('.pref-search input')
    await field.fill(term)
    await w.locator('.pref-grid strong').filter({hasText:title}).first().click()
    await w.waitForFunction(key => document.activeElement?.closest('.folia-group')?.dataset.group === key,key)
  }
  await heading('backdrop').press('Enter')
  await options.first().waitFor()
  await heading('backdrop').press('Enter')
  await heading('backdrop').press('Enter')
  for (const id of ['common', 'latent', 'monet', 'nomand', 'sora', 'host']) {
    await options.locator('[data-value="' + id + '"]').click()
    await changed('background', id)
    if (id === 'sora') {
      // 六个选项从一行排成两行再到六行时，末项移动最远。反向时也采样选中标记。
      const win = await app.browserWindow(w)
      const original = await win.evaluate(win => [...win.getContentSize(),win.webContents.getZoomFactor()])
      const group = panel.locator('[data-group=backdrop] .segments')
      let frames = 0
      for (const [x,y,z] of [[690,490,1],[690,490,1.5],[690,490,1],[690,490,2],original]) {
        await win.evaluate((win,[x,y,z])=>{
          win.setContentSize(x,y)
          win.webContents.setZoomFactor(z)
        }, [x,y,z])
        const result = await group.evaluate(async el => {
          const start = performance.now()
          let frames = 0
          let overflow = 0
          const rect = () => {
            const mark = getComputedStyle(el,'::before')
            return [mark.left,mark.top,mark.width,mark.height].map(parseFloat)
          }
          do {
            await new Promise(requestAnimationFrame)
            const [x,y,width,height] = rect()
            overflow = Math.max(overflow, -x, -y, x+width-el.clientWidth, y+height-el.clientHeight,
              el.scrollWidth-el.clientWidth, el.scrollHeight-el.clientHeight)
            frames++
          } while (performance.now()-start < 290)
          await Promise.allSettled(el.getAnimations().map(a=>a.finished))
          const group = el.getBoundingClientRect()
          const b = el.querySelector('[aria-pressed=true]').getBoundingClientRect()
          const target = [b.left-group.left,b.top-group.top,b.width,b.height]
          return { frames, overflow, error: Math.max(...rect().map((value,i)=>Math.abs(target[i]-value))) }
        })
        assert.ok(result.overflow <= 2 && result.error <= 2,JSON.stringify({x,y,z,...result}))
        await checkInsets()
        frames += result.frames
      }
      console.log('PASS segment bounds and alignment across',frames,'frames')
    }
  }
  await heading('lyrics').click()
  for (const [name, key] of [['主题关键词着色', 'keywords'], ['和声底色', 'harmonyShade'], ['显示和声', 'harmony']]) {
    await options.getByRole('checkbox', { name, exact: true }).uncheck()
    await changed(key, false)
  }
  await heading('subtitles').click()
  const subtitles = panel.locator('[data-group=subtitles]')
  const preference = subtitles.getByRole('group',{name:'副轨偏好'})
  await preference.locator('[data-value=romanization]').click()
  await changed('content','romanization')
  await subtitles.locator('[data-value=manual]').click()
  await preference.waitFor({state:'hidden'})
  await changed('rows','current')
  await subtitles.locator('[data-value=translation]').last().click()
  await changed('rows','current+translation')
  await subtitles.locator('[data-value=translation]').first().click()
  await changed('rows','translation+romanization')
  assert.equal(await subtitles.locator('[data-value=translation]').last().isDisabled(),true)
  await subtitles.locator('[data-value=off]').first().click()
  await changed('rows','translation')
  await subtitles.locator('[data-value=auto]').first().click()
  await changed('rows','auto')
  await preference.locator('[data-value=romanization][aria-pressed=true]').waitFor()
  await subtitles.getByRole('checkbox',{name:'缺行时预告后续歌词'}).check()
  await changed('upcoming',true)
  await subtitles.getByRole('checkbox',{name:'模糊预告歌词'}).uncheck()
  await changed('blur',false)
  await subtitles.getByRole('checkbox',{name:'缺行时预告后续歌词'}).uncheck()
  await changed('upcoming',false)
  await subtitles.getByRole('checkbox',{name:'模糊预告歌词'}).waitFor({state:'hidden'})
  await subtitles.locator('[data-value=manual]').click()
  await options.locator('[data-value=current]').click()
  await changed('rows', 'current')
  await options.locator('[data-value=next]').last().click()
  await changed('rows', 'current+next')
  await options.locator('[data-value=romanization]').last().click()
  await changed('rows', 'current+next+romanization')
  await options.getByRole('checkbox',{name:'模糊播放页标题栏背景'}).check()
  await changed('headerBlur',true)
  await heading('cinema').click()
  const hall = options.getByRole('checkbox',{name:'影厅放映'})
  await hall.check()
  await options.locator('[data-value=back]').click()
  await options.locator('[data-value=high]').click()
  await options.getByRole('checkbox',{name:'影厅开灯'}).check()
  await options.getByRole('checkbox',{name:'暂停后落幕'}).uncheck()
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.cinema?.curtainsOnPause===false)
  assert.deepEqual((await prefs()).foliaDisplay.cinema,{
    enabled:true,quality:'high',seat:'back',houseLights:true,curtainsOnPause:false,spatial:false
  })
  await hall.uncheck()
  console.log('PASS cinema settings and exit')
  await heading('fonts').click()
  assert.equal(await panel.locator('label label').count(), 0)
  const mainFace = options.getByLabel('主词字体',{exact:true})
  await mainFace.fill('url(x)')
  await options.getByRole('alert').waitFor()
  await options.getByRole('button',{name:'还原舞台字体'}).click()
  assert.equal(await mainFace.inputValue(),'')
  await mainFace.fill('Face One, Noto Sans')
  await mainFace.press('Enter')
  await options.getByRole('checkbox',{name:'副轨跟随主词字体'}).uncheck()
  const subtitleFace = options.getByLabel('副轨字体',{exact:true})
  await subtitleFace.fill('Face Two')
  await subtitleFace.press('Enter')
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.fonts?.subtitleFontFamily==='Face Two')
  assert.deepEqual((await prefs()).foliaDisplay.fonts, {
    lyricsCustomFontFamily:'Face One',lyricsFontFallbackFamilies:['Noto Sans'],
    subtitleFontInheritsLyrics:false,subtitleFontFamily:'Face Two'
  })
  // 清空输入仅修改草稿，Esc 恢复已应用的主词和副轨字体。
  for (const input of [mainFace, subtitleFace]) {
    const saved = await input.inputValue()
    assert.ok(saved)
    await input.fill('')
    await input.press('Escape')
    assert.equal(await input.inputValue(), saved)
    assert.ok(await input.evaluate(node => node === document.activeElement))
  }
  const weight = panel.locator('.folia-weight input[type=range]').first()
  await weight.press('End')
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.fonts.lyricsFontWeight===900)
  await panel.getByRole('button',{name:'还原主词字重'}).click()
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.fonts.lyricsFontWeight===undefined)
  assert.equal((await prefs()).foliaDisplay.fonts.subtitleFontFamily,'Face Two')
  await options.getByRole('button',{name:'还原舞台字体'}).click()
  await changed('fonts',undefined)
  await checkInsets()
  console.log('PASS header blur, font rejection, separate families and reset')
  await w.keyboard.press('Escape')
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  const buttons = w.locator('.folia-pool-actions')
  await buttons.locator('[aria-expanded]').click()
  const pool = w.locator('.folia-pool')
  const count = catalog.styles.length - 1
  assert.equal(await pool.getByRole('checkbox').count(), count)
  const filter = w.getByLabel('筛选动效',{exact:true})
  await filter.fill('no-result-here')
  assert.equal(await pool.getByRole('checkbox').count(),0)
  await filter.fill('米偌')
  assert.equal(await pool.getByRole('checkbox').count(),1)
  await pool.getByRole('checkbox', { name: '米偌', exact: true }).uncheck()
  await w.waitForFunction(async n => (await window.light.initial()).prefs.foliaDisplay.pool.length === n, count - 1)
  await filter.fill('')
  assert.equal(await pool.getByRole('checkbox').count(),count)
  const before = await prefs()
  assert.ok(!before.foliaDisplay.pool.includes('miro'))
  await buttons.getByRole('button', { name: '全部参与', exact: true }).click()
  await w.waitForFunction(async () => !(await window.light.initial()).prefs.foliaDisplay.pool.length)
  const display = { ...before.foliaDisplay, pool: ['miro', 'still'] }
  await w.evaluate(foliaDisplay => window.light.send({ type: 'settings', patch: { style: 'miro', foliaDisplay } }), display)
  await buttons.getByRole('button', { name: '本曲换一个', exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.style === 'still')
  assert.deepEqual(errors, [])
  await app.close()
  app = await launch()
  const reopened = await app.firstWindow()
  await reopened.locator('main').waitFor()
  const after = await reopened.evaluate(async () => (await window.light.initial()).prefs)
  assert.deepEqual(after.foliaDisplay, display)
  assert.equal(after.style, 'still')
  console.log('PASS', count, 'effects, background selection, independent switches, three rows, shuffle and restart')
} finally {
  await app?.close()
  profile.remove()
}
