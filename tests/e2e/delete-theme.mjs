import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { _electron as electron } from 'playwright'

const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-theme-delete-'))
const profile = join(temp.path, 'profile')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const shots = resolve('.scratch/runs/delete-theme')
mkdirSync(shots, { recursive: true })
const source = join(temp.path, 'sample.lmt')
const builtin = resolve('resources/theme/images/default.png')
const png = readFileSync(builtin)
const manifest = {
  version: 2, nameKey: '海岸', background: '#162136', mode: 'DARK',
  image: 'background.png', colors: { textPrimary: '#ffffff', accent: '#9ec9ff' }
}
const archive = zipSync({ 'theme.json': strToU8(JSON.stringify(manifest)), 'background.png': png })
writeFileSync(source, archive)
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'], env })
const disk = () => JSON.parse(readFileSync(join(profile, 'library.json'), 'utf8'))
const verifyGone = (s, id) => {
  assert(!s.themes.some((t) => t.id === id))
  for (const list of [s.themeArchive, s.themeStars, s.themeRecent]) assert(!list.includes(id))
  assert(!Object.values(s.prefs.songThemes).includes(id))
  assert.notEqual(s.prefs.theme, id)
}

let app
let w
const state = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((command) => window.light.send(command), c)
const snapshot = (name) => w.screenshot({ path: join(shots, name + '.png') })
const button = (name) => w.getByRole('button', { name, exact: true }).first()
const errors = []
async function open() {
  app = await launch()
  w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  w.on('pageerror', (err) => errors.push(err.message))
  await w.waitForSelector('main')
}
try {
  await open()
  await send({ type: 'settings', patch: { reduce: true, followOS: false, appearanceMode: 'theme' } })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, source)
  await send({ type: 'importTheme' })
  const [original] = (await state()).themes
  const image = join(profile, 'themes', original.image)
  const bytes = readFileSync(image)
  const copy = async (id, name) => {
    await send({
      type: 'copyTheme', id, name, image: true, background: manifest.background, mode: 'DARK',
      ...manifest.colors, spectrum: '#89ccff', lyricHighlight: '#72dec5'
    })
    return (await state()).themes.at(-1)
  }
  const sibling = await copy(original.id, '海岸副本')
  assert.equal(sibling.image, original.image)
  await send({ type: 'starTheme', id: original.id })
  await send({ type: 'starTheme', id: sibling.id })
  await send({ type: 'settings', patch: { songThemes: { sample: original.id, keep: sibling.id } } })
  assert(await send({ type: 'deleteTheme', id: 'default' }))
  assert(await send({ type: 'deleteTheme', id: sibling.id }))
  const panel = w.locator('.theme .dialog')
  const remove = panel.locator('button.delete-theme')
  const card = (id) => panel.locator('[data-theme-id="' + id + '"]')
  const prompt = w.locator('dialog.decision[open]')
  const confirm = prompt.locator('[data-answer=confirm]')
  const cancel = prompt.locator('[data-answer=cancel]')
  await button('主题与配色').click()
  await panel.waitFor()
  assert.equal(await remove.count(), 0)
  await card(original.id).click()
  await button('归档').click()
  await panel.waitFor({ state: 'detached' })
  const before = await state()
  assert(before.themeArchive.includes(original.id))
  assert(before.themeStars.includes(original.id))
  assert(before.themeRecent.includes(original.id))
  assert.equal(before.prefs.songThemes.sample, original.id)
  assert.equal(before.prefs.theme, 'default')
  await button('主题与配色').click()
  await button('已归档').click()
  assert(await remove.isDisabled())
  await card(original.id).click()
  assert(await remove.isEnabled())
  const search = panel.getByRole('searchbox')
  await search.fill('no match')
  assert(await remove.isDisabled())
  await search.press('Escape')
  await snapshot('archive')
  await remove.press('Enter')
  await prompt.waitFor()
  assert.match(await prompt.innerText(), /海岸/)
  assert.match(await prompt.innerText(), /无法撤销/)
  assert(await cancel.evaluate((el) => document.activeElement === el))
  await snapshot('confirm')
  await w.keyboard.press('Escape')
  await prompt.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.matches('.delete-theme'))
  await remove.click()
  await cancel.click()
  await prompt.waitFor({ state: 'detached' })
  const afterCancel = await state()
  for (const key of ['themes', 'themeArchive', 'themeRecent', 'themeStars'])
    assert.deepEqual(afterCancel[key], before[key])
  assert.deepEqual(afterCancel.prefs.songThemes, before.prefs.songThemes)
  assert.deepEqual(readFileSync(image), bytes)
  console.log('PASS archive-only selection, filter guard, confirmation, safe focus, Esc and cancel')

  const erase = async (id) => {
    await remove.click()
    await confirm.click()
    await prompt.waitFor({ state: 'detached' })
    await card(id).waitFor({ state: 'detached' })
    verifyGone(await state(), id)
    verifyGone(disk(), id)
  }
  await erase(original.id)
  await panel.locator('.theme-empty').waitFor()
  assert(await remove.isDisabled())
  assert(await search.evaluate((el) => el === document.activeElement))
  const saved = await state()
  assert(saved.themeStars.includes(sibling.id))
  assert(saved.themeRecent.includes(sibling.id))
  assert.equal(saved.prefs.songThemes.keep, sibling.id)
  assert.deepEqual(readFileSync(image), bytes)
  console.log('PASS persisted cleanup, unlinked only matching songs, preserved shared background and other records')
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })

  const builtInCopy = await copy('default', 'Built-in copy')
  assert.equal(builtInCopy.image, 'default.png')
  await send({ type: 'archiveTheme', id: builtInCopy.id })
  await send({ type: 'archiveTheme', id: sibling.id })
  await send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main')).setContentSize(690, 490)
  )
  await button('Themes').click()
  await button('Archive').click()
  await card(sibling.id).click()
  assert.equal(await remove.innerText(), 'Delete permanently')
  assert(await panel.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  const actions = panel.getByRole('group', { name: 'Archive actions' })
  await actions.scrollIntoViewIfNeeded()
  assert(await actions.evaluate((el) => el.firstElementChild.offsetTop === el.lastElementChild.offsetTop))
  await snapshot('compact')
  await remove.click()
  assert.match(await prompt.innerText(), /cannot be undone/)
  await snapshot('confirm-en')
  await cancel.click()
  await erase(sibling.id)
  assert(!existsSync(image))
  assert.deepEqual(readFileSync(source), Buffer.from(archive))
  assert.equal((await state()).prefs.theme, 'day')
  assert(await card(builtInCopy.id).evaluate((el) => document.activeElement === el))
  await card(builtInCopy.id).click()
  await erase(builtInCopy.id)
  assert.deepEqual(readFileSync(builtin), png)
  console.log('PASS English compact window, next focus, last reference removed, original LMT and built-in image intact')

  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await send({ type: 'importTheme' })
  const [usedByScene] = (await state()).themes
  const sceneImage = join(profile, 'themes', usedByScene.image)
  const sceneBytes = readFileSync(sceneImage)
  await send({
    type: 'picture',
    key: 'home',
    value: {
      source: 'custom', image: usedByScene.image, motion: 'still',
      blur: 0, shade: 0, hue: 0, brightness: 100, saturation: 100
    }
  })
  await send({ type: 'archiveTheme', id: usedByScene.id })
  await send({ type: 'settings', patch: { theme: 'day' } })
  await button('Themes').click()
  await button('Archive').click()
  await card(usedByScene.id).click()
  await erase(usedByScene.id)
  assert.deepEqual(readFileSync(sceneImage), sceneBytes)
  console.log('PASS independent home background retained')
  await app.close()
  app = undefined
  await open()
  const reloaded = await state()
  for (const t of [original, sibling, builtInCopy, usedByScene]) verifyGone(reloaded, t.id)
  assert.equal(reloaded.scenes.home.image, usedByScene.image)
  assert.deepEqual(readFileSync(sceneImage), sceneBytes)
  await w.waitForFunction(
    (file) => document.querySelector('main > canvas.ambient')?.dataset.art?.includes(file),
    usedByScene.image
  )
  assert.equal(reloaded.prefs.theme, 'day')
  assert(!existsSync(image))
  assert.deepEqual(errors, [])
  console.log('PASS restart and unrelated active theme')
} catch (error) {
  if (w && !w.isClosed()) await snapshot('failure')
  throw error
} finally {
  await app?.close()
  temp.remove()
}
