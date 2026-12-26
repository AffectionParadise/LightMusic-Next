import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

// Only toggle self-contained switches. Device, network, tray, model,
// update and global shortcut changes need their own integration fixtures.
const isolated = new Set(
  `
filteredQueue startupPlayer keepWordLyrics hideLyricCredits lyricRulesPaused hideAudioProgress
hideAudioTools persistentTransport persistentBack cardOnHome cardInPlayer wallFollow wallBleed
wallSquare wallShortcut tipsTouch preferLossless foliaRandom foliaAutoHide powerSave staticLyrics
stillHome reduceBackground reduceOverlays reduceCollections reduceFeedback reduceSettingsScroll
recursive compact reduceListMotion showTabText showSongPlays annualTabEnabled recommendTabEnabled
rankTabEnabled playlistTabEnabled albumTabEnabled artistTabEnabled radioTabEnabled mvTabEnabled
userTabEnabled smoothPause transcodeFallback shuffleRoundNoRepeat adaptiveMix mixRing mixCard
fadeStop keepEffects deskReturnMotion remaining miniNext miniTextShade miniExpandCover miniLyric
islandLyricOnly islandLyricBackground historyShowSkips replay albumGain smartGain readable
desktopIndependent blendCover coverAccent videoBackdrop savePosition downloadLyrics embedLyrics
downloadLyricTracks verbatimTimeline lyricLrcCopy wordByWord simulateLyrics traditionalLyric
translation romaji furigana lyricReadingFirst lyricHideOriginal fillTitle fillArtist fillAlbum fillCover downloadCompact downloadPreview
autoSwitch autoUpgrade downloadSwitch downloadSwitchAudioOnly skipFailed resumeVideo videoRemaining
separateVideoVolume pipLock pipSnap rememberPip preload autoResume rememberWindow rememberLibraryPage
rememberTabs rememberFilters rememberScroll rememberDetails rememberSettings rememberCommandGroup
rememberSearchText rememberFilterText privateBrowsing showMotto rememberSort rememberSources queueKeepOpen
deskSimulate deskCountdown deskTitle hideDeskVideo immersiveCover coverBounce coverTilt shadow
restoreOutput pauseOnDisconnect memoryReplay lyricMemory mixStretch mixGlide mixVocals mixProtect
mixBass mixLevel mixTail mixSkipIntro mixAlbum videoFocus videoOnly
`
    .trim()
    .split(/\s+/)
)
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-prefs-audit-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: {},
    prefs: {
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      reduce: true,
      diskCache: true,
      volumeMode: 'fixed',
      transition: 'crossfade',
      smoothPause: true,
      fadeStop: true,
      desktopIndependent: true
    }
  })
)
const launch = () => electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const errors = [],
  seen = new Set(),
  changed = new Set(),
  rows = []
let app
const endpoint = 'https://example.com/' + 'a'.repeat(492)
let step = 'open'
try {
  app = await launch()
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
  await w.getByRole('button', { name: '设置', exact: true }).click()
  const tabs = w.locator('.pref-grid nav [data-page]')
  await tabs.first().waitFor()
  const ids = await tabs.evaluateAll((nodes) => nodes.map((n) => n.dataset.page))
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  for (const [language, advanced] of [
    ['zh', false],
    ['en', false],
    ['zh', true],
    ['en', true]
  ]) {
    await send({
      type: 'settings',
      patch: {
        language,
        theme: language === 'en' ? 'day' : 'default',
        followOS: false,
        ...(advanced
          ? {
              transition: 'automix',
              mixSuspend: true,
              autoRate: false,
              cardMode: 'timed',
              scratchHandle: 'dot',
              wallShortcut: true,
              miniNext: true,
              miniEdge: 'left',
              islandLyricOnly: true,
              crossLyrics: 'best',
              romaji: true,
              translation: true,
              deskBackground: 'soft',
              rememberLibraryPage: false,
              smartGain: true,
              replay: true,
              memoryMonitor: true,
              material: 'acrylic'
            }
          : {})
      }
    })
    if (language === 'en') {
      await w.getByRole('navigation', { name: 'Settings categories' }).waitFor()
    }
    for (const page of ids) {
      step = language + ' ' + page
      await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
      const panel = w.locator('.pref-page[data-page="' + page + '"]')
      await panel.waitFor()
      const info = await panel.evaluate(async (panel) => {
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const entries = [...panel.querySelectorAll('.explained-setting[data-pref]')].flatMap((row) => {
          const button = row.querySelector(':scope > .setting-line .setting-info')
          if (!button?.getClientRects().length || button.closest('[inert]')) return []
          return [{ row, button, text: document.getElementById(button.getAttribute('aria-controls')) }]
        })
        for (const { button } of entries) button.click()
        await frame()
        const checks = entries.map(({ row, button, text }) => ({
          key: row.dataset.pref,
          title: row.dataset.settingLabel,
          open:
            button.getAttribute('aria-expanded') === 'true' &&
            text?.getAttribute('aria-hidden') === 'false' &&
            row.contains(text) &&
            text.offsetHeight > 0,
          copy: text?.textContent
        }))
        for (const { button } of entries) button.click()
        await frame()
        return checks.map((r, i) => ({
          ...r,
          closed:
            entries[i].button.getAttribute('aria-expanded') === 'false' &&
            entries[i].text?.getAttribute('aria-hidden') === 'true'
        }))
      })
      for (const { key, title, open, closed, copy } of info) {
        assert.ok(open && closed && title, step + ' ' + key + ' failed disclosure')
        assert.match(copy, language === 'zh' ? /[一-龥]/ : /[a-z]/i, step + ' ' + key)
        rows.push({ language, page, key, title })
        seen.add(key)
      }
      if (language !== 'zh') continue
      const values = await w.evaluate(async () => (await window.light.initial()).prefs)
      const controls = await panel
        .locator('.explained-setting[data-pref] input[type=checkbox]:enabled:visible')
        .evaluateAll((nodes) => nodes.map((n) => n.closest('[data-pref]').dataset.pref))
      for (const key of new Set(controls)) {
        if (!isolated.has(key) || changed.has(key)) continue
        step = page + ' ' + key
        const box = panel.locator('[data-pref="' + key + '"] input[type=checkbox]:enabled:visible')
        const before = values[key]
        assert.equal(await box.isChecked(), before, step)
        for (const value of [!before, before]) {
          await box.click()
          await w.waitForFunction(
            async ({ key, value }) => (await window.light.initial()).prefs[key] === value,
            { key, value }
          )
          assert.equal(await box.isChecked(), value, step)
        }
        changed.add(key)
      }
    }
  }
  assert.ok(ids.length >= 20 && changed.size >= 100 && seen.size >= 300, 'Missing preference sections')
  for (const language of ['zh', 'en']) {
    assert.deepEqual(new Set(rows.filter((row) => row.language === language).map((row) => row.key)), seen)
  }
  console.log(
    'PASS',
    ids.length,
    'pages,',
    seen.size,
    'distinct help keys,',
    rows.length,
    'open/close checks,',
    changed.size,
    'switches toggled and restored'
  )
  if (process.env.LIGHTMUSIC_AUDIT)
    writeFileSync(process.env.LIGHTMUSIC_AUDIT, JSON.stringify({ rows, changed: [...changed] }))
  step = 'AI restart'
  await send({
    type: 'foliaAiConfigure',
    endpoint,
    model: 'sample',
    enabled: false,
    provider: 'gemini',
    dailyLimit: 1000
  })
  const read = (win) =>
    win.evaluate(async () => JSON.parse(await window.light.send({ type: 'foliaAiStatus' })))
  assert.equal((await read(w)).dailyLimit, 1000)
  await app.close()
  app = await launch()
  const win = await app.firstWindow()
  await win.locator('main').waitFor()
  const status = await read(win)
  assert.equal(status.dailyLimit, 1000)
  assert.equal(status.provider, 'gemini')
  assert.equal(status.endpoint, endpoint)
  assert.equal(status.hasKey, false)
  assert.deepEqual(errors, [])
  console.log('PASS daily limit 1000, 512-character AI endpoint and protocol after restart')
} catch (e) {
  console.error('FAIL', step)
  throw e
} finally {
  await app?.close()
  profile.remove()
}
