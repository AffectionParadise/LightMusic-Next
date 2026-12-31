import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { build } from 'esbuild'

const profile = mkdtempDisposableSync(join(tmpdir(), 'light-folium-storage-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const id = 'visualizer-prompt'
const style = 'mod:' + id + ':prompt'
const code = (await build({ entryPoints: ['src/folia/modStorage.ts'], bundle:true, write:false,
  format:'iife', globalName:'testStorage' })).outputFiles[0].text
let app
try {
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, style, foliaProfiles:{ [style]:{scale:1.2} } }
  }))
  const open = async () => {
    app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    const w = await app.firstWindow()
    w.setDefaultTimeout(12000)
    await w.locator('main').waitFor()
    await w.keyboard.press('Escape')
    const click = name => w.getByRole('button', {name,exact:true}).first().click()
    await click('设置')
    await w.locator('.pref-side [data-page="lyrics"]').click()
    await click('样式与参数')
    await w.locator('[data-edit="'+style+'"]').click()
    const element = w.locator('.fx-parameters iframe[data-ready]')
    await element.waitFor()
    const frame = await (await element.elementHandle()).contentFrame()
    await frame.waitForSelector('[data-storage=data]')
    await frame.evaluate(code + ';window.testMod=testStorage.modStorage')
    return { frame, prefs: () => w.evaluate(async () => (await window.light.initial()).prefs) }
  }
  const one = await open()
  const previous = (await one.prefs()).foliaProfiles
  assert.equal(previous[style].scale,1.2)
  // 每条记录都小于配额、合计超限时，工程与偏好必须一起保留原版本。
  assert.deepEqual(await one.frame.evaluate(async () => {
    const { data } = window.testMod('visualizer-kinetic', true)
    await data.setBatch([['song', { seed: 7 }], ['prefs', { fps: 30 }]])
    const big = '字'.repeat(180000)
    const [result] = await Promise.allSettled([data.setBatch([['song', big], ['prefs', big]])])
    return [result.status, await data.api.get('song'), await data.api.get('prefs'), 'setBatch' in data.api]
  }), ['rejected', { seed: 7 }, { fps: 30 }, false])
  assert.deepEqual(await one.frame.evaluate(async id => {
    const { data, cache } = window.testMod(id, true)
    const api = data.api
    const copy = { value: '示例' }
    const pending = api.set('a', copy)
    copy.value = ''
    await Promise.all([pending,api.set('b',false),api.set('__proto__',3),cache.api.set('a','cache'),
      window.testMod('huajian', true).data.api.set('a','other')])
    await api.delete('b')
    const failures = await Promise.allSettled([api.set('a','字'.repeat(360000)), api.set('', 5),
      api.set('x', undefined), window.testMod('another',false).data.api.get('a')])
    return [await api.has('b'),(await api.keys()).sort(),await api.get('a'),failures.map(x=>x.status)]
  },id),[false,['__proto__','a'],{value:'示例'},Array(4).fill('rejected')])
  await app.close()
  app = null
  const {frame, prefs} = await open()
  const row = frame.locator('.st-row').filter({has:frame.locator('[data-storage=data]')})
  const clear = row.locator('button:not(.setting-info)')
  await frame.waitForFunction(()=> parseInt(document.querySelector('[data-storage=data]').textContent)>0)
  await clear.click()
  await clear.press('Escape')
  assert.ok((await clear.textContent()).includes('清除') && !(await clear.textContent()).includes('确认'))
  await clear.click()
  await clear.click()
  await frame.waitForFunction(()=> document.querySelector('[data-storage=data]').textContent.startsWith('0 B'))
  assert.deepEqual(await frame.evaluate(async id => {
    const { data,cache }=window.testMod(id,true)
    return [await data.size(),await cache.api.get('a'),await window.testMod('huajian',true).data.api.get('a')]
  }, id), [0,'cache','other'])
  assert.equal((await prefs()).style,style)
  assert.deepEqual((await prefs()).foliaProfiles, previous)
  console.log('F033: isolated data/cache, denied, abort, concurrent edits, restart, cancel, clear and preferences passed')
} finally {
  await app?.close()
  profile.remove()
}
