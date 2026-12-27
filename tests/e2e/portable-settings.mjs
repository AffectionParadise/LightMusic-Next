import { _electron as electron } from 'playwright'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { answerPrompt } from '../helpers/decision.mjs'
import { checkTextarea } from '../helpers/browser-ui.mjs'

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
  const transfer = page.locator('.pref-transfer')
  const shots = process.env.LIGHTMUSIC_SHOTS
  const resize = async (width, height) =>
    app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
  const snap = async (name, focus = transfer) => {
    await focus.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.mouse.move(5, 5)
    assert.deepEqual(
      await transfer
        .locator('section,.transfer-option,.transfer-choice,.transfer-code,.transfer-footer')
        .evaluateAll((nodes) =>
          nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
        ),
      []
    )
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    await page
      .locator('.settings .dialog')
      .screenshot({ path: join(shots, name + '.png'), animations: 'disabled' })
  }
  const memory = page.locator('.memory-details')
  await memory.getByRole('button', { name: /按音源查看/ }).click()
  await memory.getByRole('button', { name: /仅看有记录/ }).click()
  await memory.getByText(/共享记录/).waitFor()
  await memory.getByRole('button', { name: /仅看有记录/, pressed: true }).click()
  await memory.getByRole('button', { name: /仅看有记录/, pressed: false }).waitFor()
  await memory.getByLabel('筛选音源', { exact: true }).fill('impossible-source')
  await memory.getByText('未找到匹配的音源').waitFor()
  assert(await memory.getByRole('button', { name: '清理混音特征' }).isDisabled())
  assert.equal((await prefs()).lyricMemory, false)
  await page.locator('[data-pref="lyricMemory"] input').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.lyricMemory)
  await page.locator('[data-pref="transferPrefs"] button.pill').click()
  await resize(1240, 890)
  await transfer.waitFor()
  const grid = transfer.locator('.transfer-groups')
  const checked = () => grid.locator('input:checked').count()
  assert.equal(await checked(), 6)
  await snap('storage-transfer')
  const rows = await grid
    .locator('label')
    .evaluateAll((labels) => labels.map((l) => Math.round(l.getBoundingClientRect().top)))
  const counts = Object.values(Object.groupBy(rows, (r) => r)).map((group) => group.length)
  assert(counts.every((n) => n === counts[0]) && counts[0] <= 3)
  await transfer.getByRole('button', { name: '取消全选' }).click()
  assert.equal(await checked(), 0)
  assert(await btn('导出所选').isDisabled())
  await grid.locator('[data-group=lyrics] b').click()
  assert.equal(await checked(), 1)
  const keyboard = grid.getByRole('checkbox', { name: '频谱' })
  await keyboard.focus()
  await page.keyboard.press('Space')
  assert.equal(await checked(), 2)
  assert.match(await transfer.locator('.transfer-total').innerText(), /2 \/ 6/)
  await snap('storage-transfer-selected')
  await transfer.getByRole('button', { name: '全选', exact: true }).click()
  await grid.locator('[data-group=shortcuts] b').click()
  assert.equal(await checked(), 5)
  const userCode = page.getByLabel('轻音分享码', { exact: true })
  await userCode.fill('LM1.' + 'a'.repeat(4096))
  await checkTextarea(page, userCode)
  assert.ok(await userCode.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth))
  await btn('清空分享码').click()
  assert.equal(await userCode.inputValue(), '')
  assert.ok(await userCode.evaluate(el => document.activeElement === el))
  await userCode.fill('LM1.invalid')
  await userCode.press('Enter')
  await transfer.getByText(/请检查轻音/).waitFor()
  await userCode.press('Escape')
  assert.equal(await userCode.inputValue(), '')
  await send({type:'settings',patch:{songThemeMode:'custom'}})
  assert.equal((await prefs()).songThemeMode,'custom')
  const incoming =
    'folia-theme://' +
    Buffer.from(JSON.stringify({ sst: !(await prefs()).translation, stp: 'always', stpo:true, lwss:'hatch',
      stas:false, stag:true, tgs:'cover' })).toString('base64')
  await userCode.fill(incoming.slice(0, 20) + '\n' + incoming.slice(20))
  await userCode.press('Enter')
  await transfer.getByText(/来自 Folia/).waitFor()
  const appearance = transfer.locator('[data-group="appearance"]')
  await appearance.getByRole('button', { name:'查看差异' }).click()
  await appearance.getByText(/跟随歌曲，自动从封面配色/).waitFor()
  await appearance.getByText('OBS 歌曲卡片').waitFor()
  await appearance.getByText('信息缝材质').waitFor()
  const linked = appearance.locator('.transfer-linked label')
  await appearance.getByText(/自动生成会同时开启跟随歌曲/).waitFor()
  const warning=appearance.getByText(/应用后将取消固定主题/)
  await warning.waitFor()
  await linked.click()
  await warning.waitFor({state:'detached'})
  await appearance.getByText('保留当前值',{exact:true}).waitFor()
  await linked.click()
  await transfer.getByRole('button', { name: '取消全选' }).click()
  assert(await btn('应用所选').isDisabled())
  await transfer.getByRole('button', { name: '取消', exact: true }).click()
  await page.waitForFunction(() => document.activeElement?.textContent === '预览分享码')
  assert.equal(await checked(), 5)
  assert.equal((await prefs()).cardMode, 'off')
  assert.equal((await prefs()).cardInObs, false)
  const mode = (await prefs()).songThemeMode
  assert.equal(mode,'custom')
  await userCode.fill(incoming)
  await userCode.press('Enter')
  await linked.click()
  await btn('应用所选').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.cardInObs)
  assert.equal((await prefs()).songThemeMode, mode)
  assert.equal((await prefs()).wallStyle, 'hatch')
  console.log('PASS apply appearance while preserving song mode')
  await userCode.fill(incoming)
  await userCode.press('Enter')
  await transfer.getByText(/来自 Folia/).waitFor()
  await btn('应用所选').click()
  await page.waitForFunction(async () => {
    const p = (await window.light.initial()).prefs
    return p.cardInObs && p.wallStyle === 'hatch' && p.songThemeMode === 'auto' && !p.foliaAiEnabled
  })
  console.log('PASS Folia appearance preview, linked theme choice, cancel and apply, no external AI activated')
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
  assert.match(await page.locator('.transfer-changes').innerText(), /歌词字号[\s\S]*38[\s\S]*32/)
  assert.equal(await page.locator('.transfer-changes strong').first().getAttribute('data-tip'), 'fontSize')
  await snap('storage-transfer-preview')
  await btn('应用所选').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.fontSize === 32)
  const file = join(root, 'settings.json')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
  await page.getByRole('button', { name: /^导出所选/ }).click()
  await page.getByText('已保存设置文件。').waitFor()
  assert.match(readFileSync(file, 'utf8'), /fontSize/)
  assert(!Object.hasOwn(JSON.parse(readFileSync(file, 'utf8')).settings, 'keyFull'))
  await send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
  await resize(690, 490)
  const english = transfer.getByRole('button', { name: 'Export selected' })
  await english.waitFor()
  await snap('storage-transfer-narrow-code', transfer.locator('.transfer-share'))
  await snap('storage-transfer-narrow-groups', grid)
  assert(
    (await grid.boundingBox()).height <=
      (await page.locator('.pref-page[data-page=storage]').boundingBox()).height
  )
  await resize(1240, 890)
  await send({ type: 'settings', patch: { language: 'zh', theme: 'default' } })
  await btn('导出所选').waitFor()
  console.log('PASS A9 B5 B11 B12 display-code preview, group transfer, lyric memory and source filters')
  await section('local')
  await pick(folder)
  await btn('登记目录').click()
  await btn('忽略规则').click()
  await btn('.foliaignore').click()
  await checkTextarea(page, page.getByLabel('磁盘忽略规则', { exact: true }))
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
  const child = join(folder, 'Sample')
  mkdirSync(child)
  await pick(root)
  await btn('选择子目录…').click()
  await page.getByText(/请选择此音乐目录内/).waitFor()
  await pick(child)
  await btn('选择子目录…').click()
  await page.getByLabel('磁盘忽略规则', { exact: true }).fill('*.tmp')
  await page.locator('.disk-rules').getByRole('button', { name: '取消', exact: true }).click()
  await answerPrompt(page, 'settings', 'cancel')
  await btn('预览影响').click()
  await btn('仅保存规则').click()
  await answerPrompt(page, 'settings')
  await page.getByText('已写入，下次扫描生效。').waitFor()
  assert.equal(readFileSync(join(child, '.foliaignore'), 'utf8'), '*.tmp')
  console.log('PASS B4 on-disk ignore preview, cancel, write and subfolder scope')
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
