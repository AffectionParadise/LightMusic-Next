// 从项目根目录运行。可传入音源代号或「音源:分类」缩小复核范围，--extra 追加特殊编号。
// 独立资料、公开目录、无媒体播放。部分资料、访问限制和图片解码失败均单列，不记作完整成功。
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync } from 'node:fs'
using profile = mkdtempDisposableSync(join(tmpdir(), 'light-search-id-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const samples = {
  playlist: {
    NC: '2829816518',
    KG: 'collection_3_1863870844_4_0',
    QQ: '8075336924',
    KW: '3701313176',
    MG: '215612900',
    ME: '9489543',
    BI: 'ml1052622027',
    QI: '309519',
    YY: '7098204220213551104',
    FS: '79682469_6b31c2340946825fb36fd8bd',
    QS: '7031084035898050568'
  },
  rank: {
    NC: '3778678',
    KG: '195303',
    QQ: '26',
    KW: '16',
    MG: '83048887',
    ME: '203087',
    BI: '1_461',
    QI: '257851',
    QS: '7036274230471712007'
  },
  album: {
    NC: '18905',
    KG: '973001',
    QQ: '0009X9bw1QZqFy',
    KW: '1293',
    MG: '600927015009001083',
    LZ: '2025-kuala-lumpur-dvd-live',
    DT: '57246439',
    QI: 'P10004480978',
    QS: '7686037160599848987'
  },
  artist: {
    NC: '6452',
    KG: '6539',
    QQ: '4558',
    KW: '336',
    MG: '112',
    ME: '1013',
    DB: '1048026',
    QI: 'A10047663',
    QS: '6681166129722824706'
  },
  user: {
    NC: '639943',
    QQ: 'owvP7KnP7e6q',
    ME: '38606627',
    BI: '8047632',
    GG: '1',
    HF: 'singer_19',
    DB: '4767034',
    DT: '543909',
    XM: '34916737',
    HK: '1607486455288241',
    FS: '2434846'
  },
  radio: {
    NC: '972022490',
    QQ: '567',
    MG: '22063663',
    ME: '98303',
    DB: '1292052',
    XM: '291718'
  }
}
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  let faults = 0
  w.on('pageerror', () => faults++)
  await w.locator('main').waitFor()
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: {
        hotSearch: false,
        suggest: false,
        rememberSources: false,
        reduce: true,
        autoCheckUpdates: false,
        language: 'zh',
        languageSystem: false
      }
    })
  )
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1270, 790)
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const p = w.locator('.search-page'),
    input = p.locator('.lookup-field input'),
    source = p.locator('.source-picker select')
  await source.selectOption('NC')
  const choose = async (k) => {
    const b = p.locator('[data-kind="' + k + '"]')
    if (await b.isVisible()) await b.click()
    else await p.locator('.lookup-more select').selectOption(k)
  }
  await choose('playlistId')
  const filters = process.argv.slice(2).filter((x) => x !== '--extra')
  let failed = 0,
    tested = 0
  const checked = new Set()
  const back = async () => {
    await p.locator('.result-back').click()
    await input.waitFor()
  }
  const cases = Object.entries(samples).flatMap(([kind, group]) =>
    Object.entries(group).map(([s, value]) => [kind, s, value])
  )
  if (process.argv.includes('--extra'))
    cases.push(
      ['artist', 'DB', 'https://m.douban.com/personage/27253787/'],
      ['radio', 'DB', 'book_1084336'],
      ['radio', 'DB', 'game_35184766'],
      ['user', 'HK', '1648822174575252'],
      ['radio', 'QQ', '101']
    )
  for (const [kind, s, value] of cases) {
    const test = s + ':' + kind
    if (filters.length && !filters.includes(test) && !filters.includes(s) && !filters.includes(kind))
      continue
    const t = Date.now()
    const record = { test, value }
    tested++
    try {
      await choose(kind + 'Id')
      if (!checked.has(kind)) {
        const available = await source.locator('option').evaluateAll((options) =>
          options
            .filter((o) => o.value !== 'manage-account')
            .map((o) => o.value)
            .sort()
        )
        if (available.join(',') !== Object.keys(samples[kind]).sort().join(',')) {
          faults++
          console.log({ kind, available })
        }
        checked.add(kind)
      }
      await source.selectOption(s)
      await input.fill(value)
      await input.press('Enter')
      const list = p.locator('.catalogue-scroll[aria-busy=false]')
      await list.waitFor({ timeout: 30000 })
      await w.waitForFunction(
        () => !document.querySelector('.search-page .playlist-busy,.search-page .lookup-id-state[inert]')
      )
      const photo = list.locator('.photo-grid button').first()
      const imageReady = async (selector) =>
        w
          .waitForFunction(
            (selector) => {
              const img = document.querySelector(selector)
              return img?.naturalWidth > 0 && img.complete
            },
            selector,
            { timeout: 8000 }
          )
          .then(
            () => true,
            () => false
          )
      if (await photo.isVisible()) {
        record.tile = await imageReady('.search-page .photo-grid img')
        await photo.click()
        await w.locator('.photo-view').waitFor()
        record.viewer = await imageReady('.photo-view img')
        await w.keyboard.press('Escape')
        await w.locator('.photo-view').waitFor({ state: 'hidden' })
      }
      if (s === 'DB' && kind !== 'user' && (await list.locator('.playlist-cover').count())) {
        record.cover = await imageReady('.search-page .playlist-cover[src^="light:"]')
      }
      Object.assign(
        record,
        await list.evaluate((el) => ({
          error: el.querySelector('.lookup-id-reason')?.textContent,
          rows: Array.from(el.querySelectorAll('.resource-song,.tile,.photo-grid button')).filter(
            (i) => i.getClientRects().length
          ).length,
          id: el.querySelector('.playlist-id')?.textContent?.replace(/^ID /, ''),
          partial: !!el.querySelector('.lookup-notice,.detail-feedback,.playlist-retry'),
          retry: !!el.querySelector('.lookup-id-card .primary,.lookup-notice button,.playlist-retry')
        }))
      )
      const expected =
        value === '4558' && s === 'QQ' && kind === 'artist'
          ? '0025NhlN2yWrP4'
          : value.startsWith('https:')
            ? 'personage_27253787'
            : value
      record.identity = record.id === expected
      if (record.error || record.partial) {
        const actions = list.locator('.lookup-id-card .primary,.lookup-notice button,.playlist-retry')
        record.retry = await actions
          .first()
          .isEnabled({ timeout: 1500 })
          .catch(() => false)
      }
      await back()
      record.restore =
        (await input.inputValue()) === value &&
        (await input.evaluate((el) => el === document.activeElement))
    } catch (e) {
      record.failure = e.name
      if (await p.locator('.result-back').isVisible()) await back()
    }
    if (
      record.failure ||
      !record.restore ||
      !record.identity ||
      record.error ||
      record.partial ||
      !record.rows ||
      record.tile === false ||
      record.viewer === false ||
      record.cover === false
    )
      failed++
    console.log(JSON.stringify({ ...record, ms: Date.now() - t }))
  }
  console.log({ tested, failed, faults })
  if (failed || !tested || faults) process.exitCode = 1
} finally {
  await app.close()
}
