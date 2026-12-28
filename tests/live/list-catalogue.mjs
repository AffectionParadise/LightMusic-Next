import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'

// 只检查在线目录、版本和候选元数据，不请求音频试听、曲谱内容或更新包。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-net-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs: { autoResume: false, autoCheckUpdates: false, preload: false,
    onlineLyrics: false, suggest: false, hotSearch: false, language: 'zh', languageSystem: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const { w, win, errors, check, resize } = await listWindow(app)
const open = name => win.evaluate((b, name) => b.webContents.send('track-tool', name), name)
const nav = name => w.locator('aside .nav').filter({ hasText: name }).first().click()
const query = async () => {
  await nav('搜索')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('KG')
  const field = w.locator('.search-page .lookup-field input')
  await field.fill('海阔天空')
  await field.press('Enter')
  const row = w.locator('.search-page .track.item').filter({ hasText: /Beyond/i }).first()
  await row.waitFor()
  return row
}
const tasks = {
  async kugou() {
    const row = await query()
    await row.click({ button: 'right' })
    await w.getByRole('menuitem', { name: '相关推荐', exact: true }).click()
    for (const name of ['音乐指数趋势', '上榜记录']) {
      const trigger = w.locator('.kg-extras summary').filter({ hasText: name })
      await trigger.click()
      await check('.kg-extras details[open] .kg-history', { shot: name, compact: true })
      await trigger.click()
    }
    await w.locator('.result-back').first().click()
    await row.waitFor()
  },
  async score() {
    await app.evaluate(() => {
      const fetch = globalThis.fetch
      globalThis.fetch = (url, init) => {
        if (String(url).startsWith('https://opern.kugou.com/v1/qupu/musicxml_clip'))
          return Promise.reject(Error('只检查版本目录'))
        return fetch(url, init)
      }
    })
    const row = await query()
    await row.click({ button: 'right' })
    await w.getByRole('menuitem', { name: '查看曲谱', exact: true }).click()
    await w.locator('.score-editions button').first().waitFor()
    console.log('editions', await w.locator('.score-editions button').count())
    await resize(980, 540)
    await check('.score-editions', { compact: true })
  },
  async video() {
    const row = await query()
    await row.click({ button: 'right' })
    await w.getByRole('menuitem', { name: '查找 MV', exact: true }).click()
    await w.locator('.song-tools .tool-row').first().waitFor()
    await check('.song-tools > .body')
  },
  async radio() {
    await nav('推荐')
    await w.getByLabel('推荐音源', { exact: true }).selectOption('XM')
    await recommendationTab(w, 'FM 直播电台')
    await w.locator('.xm-panel').getByLabel('分类', { exact: true }).selectOption('14_0_0')
    await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
    await w.locator('.tile[data-result-id*="fm_"] > button').first().click()
    await w.locator('.xm-live ol li').first().waitFor()
    await check('.xm-live ol')
  },
  async amll() {
    await open('foliaSegmentation')
    const box = w.locator('.fia-offline')
    await box.locator('button[aria-expanded]').first().click()
    await box.locator('input').first().fill('love')
    await box.getByRole('button', { name: '联网查找', exact: true }).click()
    await box.locator('.fia-results button').first().waitFor()
    await check('.fia-results')
  },
  async releaseDialog() {
    // 当前可能已是最新版。用应用实际取得的公开发行说明触发原生确认窗口，不安装或修改更新状态。
    const entries = JSON.parse(await w.evaluate(() => window.light.send({ type: 'updateAction', action: 'history' })))
    const release = entries.find(r => r.notes.length > 800)
    assert.ok(release)
    await win.evaluate((b, release) => b.webContents.send('decision', {
      token: crypto.randomUUID(), decision: {
        kind: 'update', title: '轻音 ' + release.version, description: '更新说明',
        release: { version: release.version, notes: release.notes, size: 0 }
      }
    }), release)
    await w.locator('.decision .release-notes > :nth-child(2)').waitFor()
    await check('.decision .release-notes', { keyboard: true })
    await w.keyboard.press('Escape')
    await w.locator('.decision-card').waitFor({ state: 'detached' })
  },
  async updates() {
    await open('settings:about')
    await w.locator('.update-tools button[aria-expanded]').click()
    await w.locator('.update-history .release-notes > :nth-child(2)').first().waitFor()
    await check('.update-history .release-notes')
  }
}
try {
  await w.locator('main').waitFor()
  w.setDefaultTimeout(18000)
  for (const [name, task] of Object.entries(tasks)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue
    console.log('START', name)
    try {
      await resize(1120, 742)
      await task()
    } catch (error) {
      console.log('FAIL', name, error.message.split('\n').slice(0, 3).join(' ').slice(0, 350))
      console.log(await w.locator('[data-list-viewport]').evaluateAll(nodes => nodes.map(el => [el.className, el.scrollTop, el.clientHeight, el.scrollHeight])))
      process.exitCode = 1
    } finally {
      await w.reload()
      await w.locator('main').waitFor()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
