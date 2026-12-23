import { _electron as electron } from 'playwright'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { answerPrompt } from '../helpers/decision.mjs'

const root = mkdtempSync(join(tmpdir(), 'lightmusic-bridge-'))
const profile = join(root, 'profile'),
  folder = join(root, 'music')
mkdirSync(profile)
mkdirSync(folder)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const id = 'a'.repeat(64)
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: { id, title: 'Piano', artist: 'Muse', duration: 123, format: 'FLAC', album: '' } },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      followOS: false,
      theme: 'default',
      reduce: true,
      fontSize: 32
    }
  })
)
const palette = {
  name: 'Harbor',
  backgroundColor: '#111111',
  primaryColor: '#ffffff',
  secondaryColor: '#cccccc',
  accentColor: '#badaff'
}
const archive = join(root, 'folia.json')
writeFileSync(
  archive,
  JSON.stringify({
    kind: 'folia-sync-export',
    schemaVersion: 1,
    settings: null,
    themes: [
      {
        fingerprint: 'local|piano|muse|125',
        theme: { light: palette, dark: palette },
        updatedAt: new Date().toISOString()
      }
    ]
  })
)
let app
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1']
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const section = (id) => page.locator('.pref-grid nav [data-page="' + id + '"]').click()
  const send = (c) => page.evaluate((c) => window.light.send(c), c)
  const prefs = () => page.evaluate(async () => (await window.light.initial()).prefs)
  const pick = (path) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, path)
  await btn('设置').first().click()
  await section('storage')
  const memory = page.locator('.memory-details')
  await memory.getByRole('button', { name: /按音源查看/ }).click()
  await memory.getByLabel('筛选音源', { exact: true }).fill('impossible-source')
  await memory.getByText('未找到匹配的音源').waitFor()
  assert(await memory.getByRole('button', { name: '清理混音特征' }).isDisabled())
  assert.equal((await prefs()).lyricMemory, false)
  await page.locator('[data-pref="lyricMemory"] input').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.lyricMemory)
  await page.locator('[data-pref="transferPrefs"] button.pill').click()
  // Ask for a code without touching the real system clipboard.
  const { code } = JSON.parse(await send({ type: 'transferPrefs', action: 'share', theme: true }))
  assert(code.startsWith('LM1'))
  await send({ type: 'settings', patch: { fontSize: 38 } })
  await page.getByLabel('轻音分享码', { exact: true }).fill(code)
  await btn('预览分享码').click()
  await page
    .getByRole('button', { name: /查看差异/ })
    .first()
    .click()
  assert.match(await page.locator('.transfer-changes').innerText(), /fontSize/)
  await btn('应用所选').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.fontSize === 32)
  const file = join(root, 'settings.json')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
  await page.getByRole('button', { name: /^导出所选/ }).click()
  await page.getByText('已保存设置文件。').waitFor()
  assert.match(readFileSync(file, 'utf8'), /fontSize/)
  console.log('PASS A9 B5 B11 B12 display-code preview, group transfer, lyric memory and source filters')
  await section('local')
  await pick(folder)
  await btn('登记目录').click()
  await btn('忽略规则').click()
  await btn('.foliaignore').click()
  await page.getByLabel('磁盘忽略规则', { exact: true }).fill('Drafts/')
  await btn('预览影响').click()
  await btn('仅保存规则').click()
  await answerPrompt(page, 'settings', 'cancel')
  const rules = join(folder, '.foliaignore')
  assert(!existsSync(rules))
  await btn('仅保存规则').click()
  await answerPrompt(page, 'settings')
  await page.getByText('已写入，下次扫描生效。').waitFor()
  assert.equal(readFileSync(rules, 'utf8'), 'Drafts/')
  console.log('PASS B4 on-disk ignore preview, cancel and write')
  await section('connections')
  assert(await btn('上传单曲配色').isDisabled())
  await pick(archive)
  await btn('导入同步库').click()
  await answerPrompt(page, 'settings', 'cancel')
  assert.equal((await prefs()).songThemes[id], undefined)
  await btn('导入同步库').click()
  await answerPrompt(page, 'settings')
  await page.waitForFunction(async (key) => !!(await window.light.initial()).prefs.songThemes[key], id)
  const zip = join(root, 'export.zip')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, zip)
  await btn('导出同步库').click()
  await answerPrompt(page, 'settings')
  await page.getByText('已导出同步库。').waitFor()
  assert.equal(readFileSync(zip).subarray(0, 2).toString(), 'PK')
  assert.deepEqual(errors, [])
  console.log('PASS C5 offline JSON import, confirmation and ZIP export')
} finally {
  await app?.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 4 })
}
