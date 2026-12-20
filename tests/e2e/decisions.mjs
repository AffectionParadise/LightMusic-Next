import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { checkListBox } from '../helpers/list-checkbox.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const systemTrash = process.argv.includes('--system-trash')
const profile = realpathSync.native(mkdtempSync(join(tmpdir(), 'LightMusic-')))
const folder = join(profile, 'Music')
const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/decisions')
mkdirSync(folder)
mkdirSync(out, { recursive: true })
const published = {}
const jobs = ['海岸线', '月光下的车站', '雨后的城市', '山间来信'].map((title, i) => {
  const id = 'j' + i
  const fileName = (systemTrash ? 'LightMusic-test-' : '') + title + '.flac'
  const bytes = (systemTrash ? 128 : 1024 * 1024) * (i + 2)
  if (i !== 2) {
    published[id] = join(folder, fileName)
    writeFileSync(published[id], Buffer.alloc(bytes))
  }
  return { id, title, bytes, total: bytes, fileName, format: 'flac', state: '已完成' }
})
const sidecar = published.j0.replace(/\.flac$/, '.lrc')
writeFileSync(sidecar, '[00:00.00]Test')
jobs[0].lyricFormat = 'lrc'
const legacyExtra = sidecar.replace(/\.lrc$/, '.trans.lrc')
writeFileSync(legacyExtra, '[00:00.00]翻译')
const name = (systemTrash ? 'LightMusic-test-' : '') + '风声 (1)'
const base = join(folder, name)
published.j4 = base + '.mp3'
writeFileSync(published.j4, 'sample')
const companions = ['yrc', 'trans.lrc', 'roma.yrc', 'lrc'].map((suffix) => {
  const content = Buffer.from('[00:00.00]' + suffix)
  writeFileSync(base + '.' + suffix, content)
  return { suffix, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') }
})
const owned = [published.j4, ...companions.map((c) => base + '.' + c.suffix)]
jobs.push({
  id: 'j4',
  kind: 'music',
  title: '风声',
  bytes: 6,
  total: 6,
  fileName: name + '.mp3',
  format: 'mp3',
  state: '已完成',
  lyricFormat: 'yrc',
  lyricFiles: companions
})
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    jobs,
    published,
    data: {},
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
      { id: 'liked', title: '收藏的歌曲', kind: 'collection', ids: [] }
    ],
    prefs: { language: 'zh', followOS: false, theme: 'day', reduce: true },
    searches: ['月光', '海岸']
  })
)
const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(
    ({ shell }, { paths, systemTrash, owned }) => {
      const original = shell.trashItem.bind(shell)
      globalThis.decisionTestMoves = []
      shell.trashItem = async (file) => {
        if (file === paths.j1) throw Error('simulated failure')
        if (file !== paths.j0 && !owned.includes(file)) throw Error('unapproved test file')
        if (systemTrash) await original(file)
        globalThis.decisionTestMoves.push(file)
      }
    },
    { paths: published, systemTrash, owned }
  )
  const state = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const prompt = w.locator('dialog.decision[open]')
  const action = (key) => prompt.locator('[data-answer="' + key + '"]')
  const choice = prompt.getByRole('radio')
  const capture = async (name) => {
    await w.mouse.move(15, 20)
    await w.waitForTimeout(220)
    assert(
      await prompt.evaluate(
        (d) =>
          d.clientWidth >= d.scrollWidth &&
          d.getBoundingClientRect().bottom <= innerHeight &&
          d.querySelector('.decision-actions').getBoundingClientRect().bottom <= innerHeight
      )
    )
    if (!systemTrash) await w.screenshot({ path: join(out, name + '.png') })
  }
  await w.getByRole('button', { name: '下载管理', exact: true }).click()
  const selectAll = w.getByLabel('全选当前任务')
  const items = w.locator('.dl-check input[data-multi]')
  await selectAll.waitFor()
  assert.equal(await items.count(), jobs.length + 1)
  assert.ok(
    await items.evaluateAll((boxes) =>
      boxes.every(
        (el) => el.offsetWidth === el.offsetHeight && getComputedStyle(el, '::after').content === 'none'
      )
    )
  )
  await w
    .getByRole('checkbox', { name: /^选择 / })
    .first()
    .press('Space')
  assert.ok(await selectAll.evaluate((el) => el.indeterminate && !el.checked))
  await checkListBox(selectAll, 'mixed')
  if (!systemTrash)
    await w.locator('.jobs').screenshot({ path: join(out, 'jobs-mixed.png'), animations: 'disabled' })
  await w.emulateMedia({ forcedColors: 'active' })
  assert(
    await selectAll.evaluate(
      (el) =>
        el.indeterminate &&
        getComputedStyle(el).appearance === 'auto' &&
        getComputedStyle(el.nextElementSibling).display === 'none'
    )
  )
  await w.emulateMedia({ forcedColors: 'none' })
  await selectAll.check()
  await checkListBox(selectAll, 'checked')
  assert.ok(await items.evaluateAll((boxes) => boxes.every((el) => el.checked && !el.indeterminate)))
  await selectAll.uncheck()
  assert.ok(await items.evaluateAll((boxes) => boxes.every((el) => !el.checked && !el.indeterminate)))
  const filterJobs = w.getByLabel('搜索下载')
  await filterJobs.fill('no-such-download')
  await w.locator('.jobs .dl-empty').waitFor()
  assert(await selectAll.isDisabled())
  await checkListBox(selectAll, 'empty')
  assert.equal(
    await selectAll.evaluate((el) => getComputedStyle(el.nextElementSibling).borderStyle),
    'dashed'
  )
  await filterJobs.clear()
  await w.locator('.job').first().waitFor()
  assert(await selectAll.isEnabled())
  const isSwitch = (input) =>
    input.evaluate(
      (el) => el.offsetWidth > el.offsetHeight && getComputedStyle(el, '::after').content !== 'none'
    )
  const includeLyrics = prompt.getByRole('checkbox', { name: '一并移除歌词', exact: true })
  const removeGroup = send({ type: 'manageJobs', action: 'remove', jobIds: ['j4'] })
  await prompt.waitFor()
  assert.equal(await includeLyrics.count(), 0)
  await choice.last().check()
  assert(!(await includeLyrics.isChecked()))
  assert.ok(await isSwitch(includeLyrics))
  await includeLyrics.check()
  await prompt.locator('.decision-lyrics summary').click()
  assert.deepEqual(
    await prompt.locator('.decision-lyrics li').evaluateAll((rows) => rows.map((row) => row.dataset.tip)),
    owned.slice(1)
  )
  await capture('download-with-lyrics')
  await choice.first().check()
  await choice.last().check()
  assert(!(await includeLyrics.isChecked()))
  await includeLyrics.check()
  await action('trashLyrics').click()
  assert.match(await removeGroup, /移走 4 份歌词/)
  assert.deepEqual(await app.evaluate(() => globalThis.decisionTestMoves.splice(0)), owned)
  if (systemTrash) assert(owned.every((file) => !existsSync(file)))
  assert.equal((await state()).jobs.length, 4)
  console.log('PASS explicit lyric choice, review, reset and four owned sidecars')
  const row = w.locator('.dl-more').first()
  const removeFirst = async () => {
    await row.click()
    await w.locator('.dl-menu .dl-delete').click()
  }
  await removeFirst()
  await prompt.waitFor()
  assert(await choice.first().isChecked())
  assert(await action('cancel').evaluate((el) => el === document.activeElement))
  assert.match(await prompt.innerText(), /海岸线/)
  await prompt.locator('.decision-mark [data-icon="downloadRemove"]').waitFor()
  await action('confirm').locator('[data-icon="downloadRemove"]').waitFor()
  await capture('download-keep')
  await w.keyboard.press('Enter')
  await prompt.waitFor({ state: 'hidden' })
  assert.equal((await state()).jobs.length, 4)
  await removeFirst()
  await choice.last().check()
  await action('trash').waitFor()
  await prompt.locator('.decision-mark [data-icon="remove"]').waitFor()
  await action('trash').locator('[data-icon="remove"]').waitFor()
  await capture('download-trash')
  await includeLyrics.check()
  const legacy = prompt.getByRole('checkbox', { name: '也移除旧记录旁的同名歌词' })
  assert(!(await legacy.isChecked()))
  await legacy.check()
  await action('trashAllLyrics').waitFor()
  await capture('download-legacy-lyrics')
  await w.keyboard.press('Escape')
  await prompt.waitFor({ state: 'hidden' })
  assert.equal((await state()).jobs.length, 4)
  assert(await row.evaluate((el) => el === document.activeElement))
  const missing = send({ type: 'manageJobs', action: 'remove', jobIds: ['j2'] })
  await prompt.waitFor()
  assert(await choice.last().isDisabled())
  await prompt.getByRole('button', { name: '关闭', exact: true }).click()
  await missing
  const changed = send({ type: 'manageJobs', action: 'remove', jobIds: ['j3'] })
  await prompt.waitFor()
  writeFileSync(published.j3, 'replaced')
  await choice.last().check()
  await action('trash').click()
  assert.match(await changed, /保留/)
  assert.equal((await state()).jobs.length, 4)
  await send({ type: 'settings', patch: { theme: 'default', followOS: false } })
  await w.getByRole('button', { name: '更多下载操作', exact: true }).click()
  await w.getByRole('button', { name: '清理记录', exact: true }).click()
  await prompt.waitFor()
  assert(await choice.first().isChecked())
  await choice.last().check()
  await capture('download-batch')
  await action('trash').click()
  // The OS trash operation can finish several frames after the prompt closes.
  await w.waitForFunction(() => document.querySelectorAll('.job.dl-grid').length === 1)
  assert.deepEqual(
    (await state()).jobs.map((j) => j.id),
    ['j1']
  )
  assert.deepEqual(await app.evaluate(() => globalThis.decisionTestMoves), [published.j0])
  assert.equal(existsSync(published.j0), !systemTrash)
  assert([sidecar, legacyExtra, published.j1, published.j3].every((p) => existsSync(p)))
  if (systemTrash)
    console.log('PASS system trash moved generated files as selected and kept unselected lyrics')
  await send({ type: 'settings', patch: { language: 'en', theme: 'day', followOS: false } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  const remove = send({ type: 'clearJobs' })
  await prompt.waitFor()
  assert(await choice.first().isChecked())
  await capture('download-small')
  await action('confirm').click()
  await remove
  assert.equal((await state()).jobs.length, 0)
  const history = send({ type: 'clearSearch' })
  await prompt.waitFor()
  await capture('history')
  await w.mouse.click(15, 22)
  await history
  assert.equal((await state()).searches.length, 2)
  await send({
    type: 'settings',
    patch: { language: 'zh', close: 'ask', theme: 'default', followOS: false }
  })
  await send({ type: 'close' })
  await prompt.locator('input[value="exit"]').check()
  assert.ok(await isSwitch(prompt.getByRole('checkbox')))
  await capture('window-close')
  await w.keyboard.press('Escape')
  await prompt.waitFor({ state: 'hidden' })
  assert.equal((await state()).prefs.close, 'ask')
  assert.deepEqual(errors, [])
  console.log(
    'PASS single / batch / unavailable / changed / trash failure / English and Chinese / keyboard and focus / history'
  )
} finally {
  await app.close()
}
