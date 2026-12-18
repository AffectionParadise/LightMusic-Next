import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), '轻音 交互 '))
const executablePath = process.env.PACKAGED_EXE || undefined
const song = {
  id: 'tone',
  title: '交互示例',
  artist: '测试歌手',
  album: '测试专辑',
  source: 'NC',
  format: 'NC',
  duration: 30,
  remote: { id: '123', credits: [{ id: '1122', name: '测试歌手' }], releaseId: '1234' }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: { tone: song, plain: { ...song, id: 'plain', remote: { id: '100' } } }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  executablePath,
  args: [...(executablePath ? [] : [resolve('.')]), '--mute-audio']
})
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  w.setDefaultTimeout(10000)
  if (executablePath) {
    const info = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      name: app.getName(),
      pid: process.pid
    }))
    console.log('Packaged application', info)
    assert.equal(info.packaged, true)
    assert.equal(info.name, 'LightMusic')
    assert.equal(await w.title(), info.name)
    if (process.platform === 'win32') {
      // A GUI process need not have a console. Inspect Windows' own view of the running process.
      const details = JSON.parse(
        execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            `[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-Process -Id ${info.pid} | Select-Object ProcessName,MainWindowTitle,Description | ConvertTo-Json -Compress`
          ],
          { encoding: 'utf8' }
        )
      )
      console.log('Windows', details)
      assert.equal(details.ProcessName, 'LightMusic')
      assert.equal(details.MainWindowTitle, info.name)
      assert.equal(details.Description, info.name)
      const { Data, NtExecutable, NtExecutableResource } = createRequire(import.meta.url)('resedit')
      const ico = Data.IconFile.from(readFileSync('resources/logo.ico'))
      const exe = NtExecutable.from(readFileSync(executablePath), { ignoreCert: true })
      const embedded = NtExecutableResource.from(exe).entries.filter((r) => r.type === 3)
      assert.equal(embedded.length, ico.icons.length)
      for (const { data } of ico.icons) {
        assert.ok(embedded.some((r) => Buffer.from(r.bin).equals(Buffer.from(data.bin))))
      }
      console.log('Windows executable matches all', embedded.length, 'icon sizes')
    }
  }
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  if (process.argv.includes('--live')) {
    await app.evaluate(() => {
      const fetch = globalThis.fetch
      globalThis.fetch = async (url, init) => {
        if (String(url).includes('/eapi/cloudsearch/pc'))
          throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
        return fetch(url, init)
      }
    })
    const count = await w.evaluate(async () => (await window.light.search('晴天', 'NC', 1)).length)
    console.log('NC system transport', count)
    assert.ok(count > 0)
  }
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('Offline fixture')
    }
  })
  await send({ type: 'settings', patch: { reduce: true, showSheetButton: true } })
  await send({ type: 'play', ids: ['tone'] })
  await send({ type: 'toggle' })
  const show = () => w.getByRole('button', { name: 'Now playing' }).click()
  await show()
  for (const visible of [true, false]) {
    await send({ type: 'settings', patch: { showSheetButton: visible } })
    await w.locator('.album-meta .track-more').click()
    await w.locator('.popup-menu').first().waitFor()
    assert.equal(await w.getByRole('menuitem', { name: '曲谱', exact: true }).count(), Number(visible))
    await w.keyboard.press('Escape')
    await w.locator('.popup-menu').first().waitFor({ state: 'detached' })
  }
  for (const [n, kind] of ['artistId', 'albumId', 'artist', 'album'].entries()) {
    if (n === 2) {
      await send({ type: 'play', ids: ['plain'] })
      await send({ type: 'toggle' })
    }
    if (n) await show()
    await w
      .locator('.album-meta .credit')
      .nth(n % 2)
      .click()
    const destination = w.locator('.player-credit-page[data-kind="' + kind + '"]')
    await destination.waitFor()
    assert.equal(await destination.getAttribute('data-term'), ['1122', '1234', '测试歌手', '测试专辑'][n])
    await destination.locator('.entity-detail').waitFor()
    await w.keyboard.press('Alt+ArrowLeft')
    await destination.waitFor({ state: 'detached' })
    if (!n) await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
    const types = w.locator('.search-type select')
    assert.equal(await w.locator('.search-type option').count(), 15)
    assert.equal(await w.locator('.search-type option:not(.id-entry) svg').count(), 0)
    if (n === 0) {
      await types.click()
      await w.locator('.search-type option:not([hidden])').first().waitFor({ state: 'visible' })
      if (process.env.LIGHTMUSIC_SHOTS) {
        await w.waitForTimeout(220)
        await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'search-category-icons.png') })
      }
      await w.keyboard.press('Escape')
    }
    if (kind.endsWith('Id')) {
      await types.selectOption('playlistId')
      await w.locator('.lookup-return').waitFor()
      const tab = w.locator('.lookup-tabs button[data-kind="' + kind + '"]')
      if (await tab.isVisible()) await tab.click()
      else await types.selectOption(kind)
    } else {
      await types.selectOption(kind)
      assert.equal(await types.inputValue(), kind)
    }
    const selected = w.locator('.lookup-tabs button[aria-pressed="true"]')
    assert.equal(await selected.getAttribute('data-kind'), kind)
    assert.ok(await selected.locator('.category-icon').isVisible())
    if (kind.endsWith('Id')) await w.locator('.lookup-return').click()
    assert.equal(await w.locator('.lookup-tabs button .category-icon').count(), 1)
    console.log(kind, 'only the active category has an icon')
  }
  assert.deepEqual(errors, [])
  console.log('PASS Player shortcuts, sheet music preference and search categories')
} finally {
  await app.close()
}
