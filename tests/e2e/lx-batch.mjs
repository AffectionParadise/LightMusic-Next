import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  rmdirSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { answerPrompt } from '../helpers/decision.mjs'

// 仅用临时音源库。模拟已入库但初始化失败或挂起的旧脚本，确保回滚与重试经过真实沙箱。
const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-batch-'))
const library = join(profile.path, 'lx-source.json')
const backup = join(profile.path, 'selected.json')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const fixtures = [
  ['青岚', 'wy'],
  ['远山', 'tx'],
  ['听海', 'kw'],
  ['青岚', 'kg'],
  ['云间', 'mg'],
  ['星河', 'qs'],
  ['测试曲库', 'catalog'],
  ['本地扩展', 'manage'],
  ['初始化失败', 'error'],
  ['等待响应', 'hang']
]
const scripts = fixtures.map(([name, key], index) => {
  const version = '1.' + index
  const author = 'Studio ' + (index + 1)
  const extension = ['catalog', 'manage'].includes(key)
    ? {
        name,
        version,
        author,
        description: '',
        format: 'MyGo',
        identity: key,
        resolver: key === 'catalog',
        search: true,
        qualities: []
      }
    : undefined
  const source = ['error', 'hang'].includes(key) ? 'wy' : key
  const rawScript =
    '/** @name ' +
    name +
    ' */\n' +
    (key === 'error'
      ? 'throw Error("fixture")'
      : key === 'hang'
        ? 'void 0'
        : "lx.on('request',()=>Promise.reject(Error()));lx.send('inited',{sources:{" +
          source +
          ":{type:'music',actions:['musicUrl'],qualitys:['320k']}}})")
  return {
    meta: { name, version, author, description: '', homepage: '', extension, rawScript },
    bom: index === 2,
    sources: extension ? {} : { [source]: ['128k'] },
    enabled: index === 0
  }
})
const ids = scripts.map((x) => createHash('sha256').update(x.meta.rawScript).digest('hex'))
writeFileSync(library, JSON.stringify({ version: 2, selected: ids[0], scripts }))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: {},
    queue: [],
    prefs: {
      autoCheckUpdates: false,
      autoResume: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      followOS: false,
      language: 'zh',
      appearanceMode: 'dark'
    }
  })
)
let app
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  const win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, backup)
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  const state = () => w.evaluate(() => window.light.initial())
  const record = () => readFileSync(library, 'utf8')
  const original = record()
  assert.equal((await state()).lxSources.length, scripts.length)
  assert.match(await send({ type: 'lxBatchDelete', active: null, ids: [ids[0]] }), /切换/)
  assert.match(await send({ type: 'lxBatchDelete', active: ids[0], ids: [ids[1], 'f'.repeat(64)] }), /变化/)
  assert.match(await send({ type: 'lxBatchExport', ids: [ids[1], 'f'.repeat(64)] }), /变化/)
  assert.equal(existsSync(backup), false)
  assert.equal(record(), original)

  // 暂存路径不可写时，内存与磁盘都必须维持旧库。
  mkdirSync(library + '.tmp')
  assert.match(await send({ type: 'lxBatchDelete', active: ids[0], ids: [ids[0], ids[2]] }), /无法读写/)
  assert.equal(record(), original)
  assert.equal((await state()).lxSources.find((x) => x.enabled).id, ids[0])
  rmdirSync(library + '.tmp')
  await w.getByRole('button', { name: '主菜单', exact: true }).first().click()
  await w.getByRole('menuitem', { name: '音源配置' }).click()
  const dialog = w.locator('.source-config-dialog')
  const normal = dialog.locator('.lx-panel')
  const entry = normal.locator('.lx-batch-entry')
  const batch = dialog.locator('.lx-batch')
  const rows = batch.locator('.lx-batch-row')
  const checked = rows.locator('input:checked')
  const find = batch.getByRole('searchbox')
  const click = (name) => batch.getByRole('button', { name, exact: true }).click()
  const report = (text) => batch.locator('.lx-batch-report').filter({ hasText: text }).waitFor()
  const review = batch.locator('.lx-batch-review')
  async function capture(name) {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await w.waitForTimeout(350)
    const image = await win.evaluate(async (b) =>
      (await b.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }))
        .toPNG()
        .toString('base64')
    )
    mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
    writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), Buffer.from(image, 'base64'))
  }
  await entry.waitFor()
  await capture('lx-batch-entry')
  await normal.getByRole('textbox', { name: '搜索音源' }).fill('青岚')
  await entry.click()
  await batch.waitFor()
  assert.equal(await rows.count(), 2)
  assert.ok(await batch.locator('.lx-batch-delete').isDisabled())
  await w.keyboard.press('Control+a')
  assert.equal(await checked.count(), 2)
  await click('清空选择')
  await find.press('Control+a')
  assert.equal(await checked.count(), 0)
  await rows.first().click()
  await find.fill('听海')
  await batch.getByRole('checkbox', { name: /全选当前/ }).check()
  assert.match(await review.innerText(), /含筛选外 1 项/)
  await review.click()
  assert.equal(await rows.count(), 2)
  assert.equal(await checked.count(), 2)
  await review.click()
  await click('反选')
  assert.equal(await checked.count(), 0)
  assert.match(await review.innerText(), /已选 1 项/)
  await click('反选')
  await click('导出')
  await report('已导出 2')
  assert.deepEqual(JSON.parse(readFileSync(backup, 'utf8')), {
    format: 'LightMusic-LX-1',
    scripts: [0, 2].map((i) => ({
      name: scripts[i].meta.name,
      text: (i ? '\uFEFF' : '') + scripts[i].meta.rawScript
    }))
  })
  await click('移除')
  const cancelled = await answerPrompt(w, 'remove', 'cancel')
  assert.match(cancelled.detail, /1 项不在当前筛选结果.*内置解析/)
  assert.equal(record(), original)
  await find.fill('')
  await w.keyboard.press('Escape')
  await entry.waitFor()
  assert.ok(await entry.evaluate((b) => document.activeElement === b))
  const normalField = normal.getByRole('textbox', { name: '搜索音源' })
  assert.equal(await normalField.inputValue(), '青岚')
  await normalField.fill('')
  await entry.click()
  await rows.nth(0).click()
  await rows
    .nth(2)
    .locator('input')
    .click({ modifiers: ['Shift'] })
  assert.equal(await checked.count(), 3)
  assert.equal((await state()).lxSources.find((x) => x.enabled).id, ids[0])
  await w.mouse.move(1, 1)
  await capture('lx-batch')

  for (const [width, height, zoom, language] of [
    [1366, 768, 1, 'zh'],
    [1920, 1080, 1.25, 'en'],
    [2560, 1440, 1.5, 'zh'],
    [900, 610, 1.75, 'en'],
    [690, 490, 2, 'en'],
    [690, 490, 1, 'zh'],
    [1200, 800, 1, 'zh']
  ]) {
    await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
    await send({
      type: 'settings',
      patch: { language, appearanceMode: language === 'en' ? 'light' : 'dark' }
    })
    await w.locator(language === 'en' ? 'main.light' : 'main.dark').waitFor()
    await w.waitForTimeout(330)
    await win.evaluate((b, factor) => b.webContents.setZoomFactor(factor), zoom)
    await w.waitForFunction((n) => Math.abs(devicePixelRatio - n) < 0.02, zoom)
    await w.waitForTimeout(260)
    const layout = await dialog.evaluate((el) => {
      const targets = [
        ...el.querySelectorAll(
          '.lx-batch, .lx-batch-body, .lx-batch-filter, .segments, .lx-batch-tools, .lx-batch-actions, .lx-batch-row, .source-login-title, .pill'
        )
      ]
      const bad = targets.filter((x) => x.clientWidth && x.scrollWidth > x.clientWidth + 2)
      return {
        viewport: [innerWidth, innerHeight],
        overflow: bad.map((x) => [x.className, x.clientWidth, x.scrollWidth]),
        bounds: el.getBoundingClientRect().bottom <= innerHeight + 1
      }
    })
    console.log('layout', zoom, language, JSON.stringify(layout))
    if (zoom === 2 || zoom === 1.25) await capture('lx-batch-' + zoom)
    assert.deepEqual(layout.overflow, [])
    assert.ok(layout.bounds)
    assert.ok(
      await batch.locator('.lx-batch-delete').evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return (
          document
            .elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
            ?.closest('button') === el
        )
      }),
      '操作栏应在当前窗口直接可用'
    )
    await rows.last().scrollIntoViewIfNeeded()
    assert.ok(
      await rows.last().evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return (
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('label') ===
          el
        )
      }),
      '最后一行应能滚动至可点击位置'
    )
    await rows.first().scrollIntoViewIfNeeded()
    assert.equal(await checked.count(), 3)
  }

  await click('清空选择')
  await rows.nth(1).click()
  await rows.last().click()
  await click('校验')
  await batch.locator('.lx-batch-progress').filter({ hasText: '等待响应' }).waitFor()
  // 挂起时离开界面也要终止隔离工作线程，不能遗留后台写入。
  await w.keyboard.press('Escape')
  await entry.waitFor()
  assert.equal(record(), original)
  await entry.click()
  await rows.nth(1).click()
  await rows.last().click()
  await click('校验')
  await batch.locator('.lx-batch-progress').filter({ hasText: '等待响应' }).waitFor()
  await click('取消校验')
  await batch.getByRole('status').filter({ hasText: '已取消校验' }).waitFor()
  assert.equal(record(), original)
  await rows.last().click()
  await rows.nth(8).click()
  await click('校验')
  await report('校验通过 1 项，失败 1 项')
  await capture('lx-batch-error')
  const after = JSON.parse(record())
  assert.deepEqual(after.scripts[1].sources, { tx: ['320k'] })
  assert.deepEqual(after.scripts[8], JSON.parse(original).scripts[8])
  assert.equal(after.selected, ids[0])
  await click('重试失败项 · 1')
  await report('校验通过 0 项，失败 1 项')
  assert.equal(await batch.locator('.lx-batch-issue').count(), 1)
  await click('移除')
  assert.doesNotMatch((await answerPrompt(w, 'remove')).detail, /恢复内置解析/)
  await report('已移除 2')
  assert.equal((await state()).lxSources.find((x) => x.enabled).id, ids[0])
  await rows.first().click()
  await rows.nth(1).click()
  await click('移除')
  assert.match((await answerPrompt(w, 'remove')).detail, /恢复内置解析/)
  await report('已移除 2')
  await w.waitForFunction(() => document.querySelectorAll('.lx-batch-row').length === 6)
  assert.ok(!(await state()).lxSources.some((x) => x.enabled))
  assert.equal(JSON.parse(record()).scripts.length, 6)
  await rows.first().locator('input').press('Control+a')
  assert.equal(await checked.count(), 6)
  await click('移除')
  await answerPrompt(w, 'remove')
  await report('已移除 6')
  assert.equal(existsSync(library), false)
  assert.equal((await state()).lxSources.length, 0)
  assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
  await w.keyboard.press('Escape')
  await normal.waitFor()
  assert.equal(await entry.count(), 0)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, backup)
  assert.equal(await send({ type: 'lxImport', activate: false }), '')
  assert.deepEqual(
    (await state()).lxSources.map((x) => x.id),
    [ids[0], ids[2]]
  )
  assert.ok(!(await state()).lxSources.some((x) => x.enabled))
  assert.deepEqual(errors, [])
  console.log('PASS LX 多选、导出、沙箱校验、重试、取消回滚、移除回退和空态')
} finally {
  if (app) await app.close()
  profile.remove()
}
