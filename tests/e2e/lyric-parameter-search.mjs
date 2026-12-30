import '../helpers/test-output.mjs'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-parameter-find-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND'], env })
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(6500)
  const win = await app.browserWindow(page)
  await win.evaluate(b => b.setContentSize(1060, 698))
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  const requested = process.argv.slice(2)
  const styles = requested.length ? requested : catalog.styles.map(style => style.id)
  const finder = page.locator('.fx-finder input').first()
  const failures = []
  let checked = 0
  for (const mode of styles) {
    const edit = page.locator('[data-edit="' + mode + '"]')
    await edit.click()
    const panel = page.frameLocator('.fx-parameters iframe[data-ready]')
    const root = panel.locator('.lm-inspector')
    await root.waitFor()
    const hit = root.locator('[data-found]')
    const search = async (word, label) => {
      await finder.fill(word)
      await hit.filter({ hasText: label }).waitFor()
      // 检查实际命中行与裁切容器的四个角，折叠组和条件行不依赖固定的子项序号。
      const result = await hit.evaluate(row => {
        const group = row.closest('.st-card') ?? row
        const style = getComputedStyle(row)
        const card = getComputedStyle(group)
        return {
          corners: ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map(corner => {
            const name = 'border' + corner + 'Radius'
            return [parseFloat(style[name]), parseFloat(card[name])]
          }),
          outline: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
          inset: -parseFloat(style.outlineOffset),
          text: row.innerText.split('\n')[0]
        }
      })
      assert.equal(result.outline, 'solid')
      assert.ok(result.width > 0 && result.inset >= result.width, JSON.stringify(result))
      for (const [actual, outer] of result.corners) assert.ok(actual >= outer, JSON.stringify(result))
      assert.ok(await finder.evaluate(el => document.activeElement === el))
      return result.text
    }
    try {
      const first = mode === 'normal' ? await search('预设', '排版与动效') : await search('画', '画面不透明度')
      const last = mode === 'normal' ? await search('歌词字号', '歌词字号') : await search('缩放', '缩放')
      await finder.fill('')
      await hit.waitFor({ state: 'detached' })
      console.log('PASS', mode, first, last)
      checked++
    } catch (error) {
      failures.push(mode)
      console.error('FAIL', mode, error.message)
    }
    await page.locator('.fx-back').click()
    await edit.waitFor()
  }
  assert.deepEqual(failures, [])
  assert.equal(checked, styles.length)
  console.log('通过歌词参数查找与清除', checked)
} finally {
  await app.close()
}
