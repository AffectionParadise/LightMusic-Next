import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'
import { createHash } from 'node:crypto'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-tools-'))
const id = 'b'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(60))
writeFileSync(join(profile.path, id + '.lrc'), Array.from({ length: 55 }, (_, i) =>
  '[00:' + String(i).padStart(2, '0') + '.00]山谷中的回声 ' + i + '\n等待同步 ' + i).join('\n'))
// 生成实际伴随文件和对应的下载记录，只打开确认框并取消。
const published = {}
const jobs = Array.from({ length: 24 }, (_, i) => {
  const id = 'j' + i
  const title = '回声 ' + i
  const fileName = title + '.wav'
  published[id] = join(profile.path, fileName)
  const audio = guideWave(1)
  writeFileSync(published[id], audio)
  const companion = (suffix, content) => {
    writeFileSync(join(profile.path, title + '.' + suffix), content)
    return { suffix, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') }
  }
  return {
    id, title, kind: 'music', fileName, format: 'wav', bytes: audio.length, total: audio.length, state: '已完成',
    lyricFormat: 'lrc', lyricFiles: [companion('lrc', Buffer.from('[00:00.00]Echo'))],
    coverFile: companion('cover.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
  }
})
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, jobs, published, current: id, queue: [{ id, key: id }],
  data: { [id]: { id, path, title: 'Echo', artist: 'River', format: 'WAV', duration: 60 } },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  deviceEffects: { enabled: false, bindings: Array.from({ length: 16 }, (_, i) => ({
    id: 'browser:offline' + i, label: '未连接的设备 ' + i, settings: { viperBassHz: 60 + i }
  })) },
  prefs: { output: 'browser', autoResume: false, autoCheckUpdates: false, onlineLyrics: false, hotSearch: false,
    suggest: false, language: 'zh', languageSystem: false, followOS: false, followSystemMotion: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const { w, win, errors, check, frame, resize } = await listWindow(app)
const send = cmd => w.evaluate(c => window.light.send(c), cmd)
const open = name => win.evaluate((b, name) => b.webContents.send('track-tool', name), name)
const click = name => w.getByRole('button', { name, exact: true }).first().click()
const close = async () => {
  await w.keyboard.press('Escape')
  await w.locator('.backdrop').first().waitFor({ state: 'hidden' })
}
const pick = file => app.evaluate(({ dialog }, file) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
}, file)
const settle = async selector => {
  await w.locator(selector).waitFor()
  await w.locator(selector).evaluate(async el => {
    const transitions = []
    for (let p = el; p; p = p.parentElement)
      transitions.push(...p.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
    await Promise.allSettled(transitions)
  })
  await frame()
}

const tasks = {
  async filter() {
    await click('筛选音乐')
    await resize(810, 572, 1.25)
    // 键盘定位的滚动内边距不能叠加在末行和回顶键之间。
    await check('.music-panel-filter .music-body', { endGap: 4 })
  },
  async smart() {
    await w.evaluate(() => localStorage.setItem('lightmusic.smart-playlists.v1', JSON.stringify(
      Array.from({ length: 24 }, (_, i) => ({ name: '已保存歌单 ' + i, conditions: {}, query: '', exclude: '', mode: 'all', limit: 0, days: 0, order: 'original' }))
    )))
    await click('智能歌单')
    await w.locator('.smart-saved-row').last().waitFor()
    const checkEdit = async selector => {
      const gap = await w.locator(selector).evaluate(el => {
        const right = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth
        return right - el.querySelector('.smart-heading').getBoundingClientRect().right
      })
      assert.ok(Math.abs(gap - 18) <= 1, selector + ' 规则编辑区右边距 ' + gap)
    }
    await resize(970, 545, 1.2)
    await check('.smart-library', { endGap: 4 })
    await w.locator('.smart-library').evaluate(el => { el.scrollTop = 130 })
    await check('.smart-edit', { keyboard: true })
    await checkEdit('.smart-edit')
    assert.ok(await w.locator('.smart-library').evaluate(el => Math.abs(el.scrollTop - 130) < 1))
    await resize(735, 545, 1.5)
    await check('.music-smart')
    await checkEdit('.music-smart')
    for (const area of ['.smart-library', '.smart-edit'])
      assert.equal(await w.locator(area).evaluate(el => el.hasAttribute('data-return-space')), false)
  },
  async issues() {
    const dir = join(profile.path, 'unreadable')
    mkdirSync(dir)
    for (let i = 0; i < 36; i++) writeFileSync(join(dir, '音频文件-' + i + '.wav'), Buffer.from([0x52, 0x49, 0x46, 0x46, 1]))
    await pick(dir)
    await send({ type: 'musicImport', action: 'start', options: {
      register: false, watch: false, audioOnly: true, recursive: true, minimum: 0
    } })
    const state = JSON.parse(await send({ type: 'musicImport', action: 'status' }))
    assert.equal(state.issues.length, 36)
    await w.reload()
    await w.locator('.local-music').waitFor()
    await click('查看明细')
    await resize(884, 616, 1.25)
    await check('.music-panel-issues .music-body', { endGap: 4 })
  },
  async care() {
    await click('曲库维护')
    await resize(820, 570, 1.5)
    await check('.music-dialog .music-body')
  },
  async history() {
    await click('播放历史')
    await w.locator('.hist-inspect').first().click()
    await resize(876, 582, 1.75)
    await check('.hist-detail', { endGap: 4 })
  },
  async lyrics() {
    await open('settings:lyrics')
    await w.getByLabel('过滤词', { exact: true }).fill('回声')
    await settle('.choice-sample')
    await check('.choice-sample', { keyboard: true })
  },
  async sync() {
    const file = join(profile.path, 'mixed.lrc')
    writeFileSync(file, '[00:01.00]起点\n' + Array.from({ length: 64 }, (_, i) => '等待同步 ' + i).join('\n') + '\n[00:40.00]终点')
    await pick(file)
    await send({ type: 'openLyrics' })
    await w.waitForFunction(async () => (await window.light.initial()).lines.length > 60)
    await send({ type: 'settings', patch: { style: 'sonnet' } })
    await click('打开播放页')
    await w.locator('iframe.folia[data-content=mixed]').waitFor()
    await w.locator('button.folia-status').click()
    await settle('.sync-results')
    await check('.sync-results')
    await close()
    await w.locator('header .collapse').click()
  },
  async playback() {
    await open('playbackTools')
    await resize(900, 580, 1.75)
    const body = '.playback-tools .tool-body'
    await check(body)
    await resize(690, 490, 2)
    await check(body, { keyboard: true })
    // 按可见右边界检查卡片和外层的合计留白，矮窗口不能重复扣除同一个回顶按钮。
    const gaps = await w.locator(body).evaluate(el => {
      const right = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth
      return [...el.querySelectorAll('.tool-section')].map(card =>
        right - card.getBoundingClientRect().right + parseFloat(getComputedStyle(card).paddingRight))
    })
    assert.ok(gaps.length && gaps.every(gap => gap <= 69), '播放工具右边距 ' + gaps)
  },
  async progress() {
    await open('homeLibrary')
    await click('进度与书签')
    await resize(810, 554, 1.75)
    await check('.hub-page')
  },
  async engine() {
    for (let i = 0; i < 8; i++) {
      await send({ type: 'play', ids: [id] })
      await w.waitForFunction(async () => {
        const s = await window.light.initial()
        return s.session === s.startedSession && s.playing
      })
    }
    await send({ type: 'toggle' })
    await open('settings:engine')
    await settle('.engine-events')
    await check('.engine-events')
  },
  async log() {
    await open('settings:developer')
    await w.locator('[data-pref=consoleCapture]').first().waitFor()
    await w.evaluate(() => {
      for (let i = 0; i < 50; i++) console.info('[Library] Index ready ' + i)
    })
    await w.locator('.dev-line').nth(10).waitFor()
    // 让运行日志在测量和回顶期间继续刷新，同时保留真实的轮询与列表排序。
    const timer = await w.evaluate(() => {
      let index = 0
      return setInterval(() => console.info('[Library] Update ' + ++index), 120)
    })
    try {
      await w.locator('.dev-line').filter({ hasText: 'Update ' }).first().waitFor()
      await check('.dev-lines')
    } finally {
      await w.evaluate(timer => clearInterval(timer), timer)
    }
    await w.locator('[data-recording=runtime] .dev-toolbar button').click()
    await resize(820, 570, 1.75)
    await check('.dev-overlay .body')
    // 原地反向时，外层回顶按钮退场不能把输入送入经过它下方的日志列表。
    await resize(760, 510, 1.5)
    const inner = w.locator('.dev-overlay .dev-lines')
    const before = await inner.evaluate(el => el.scrollTop)
    await check('.dev-overlay .body', { keyboard: true })
    assert.equal(await inner.evaluate(el => el.scrollTop), before)
    await w.keyboard.press('Escape')
    await w.locator('.dev-overlay').waitFor({ state: 'detached' })
  },
  async studio() {
    await open('effects')
    await w.locator('.studio-tabs [data-page=viper]').click()
    await resize(920, 615, 1.25)
    await check('.studio-body')
  },
  async devices() {
    await open('effects')
    await w.locator('.studio-tabs [data-page=viper]').click()
    await w.locator('.viper-nav .segments button').nth(7).click()
    await settle('.device-bindings')
    await check('.device-bindings')
    // 缩窗让外层也有回顶键。内层键盘回顶和归还焦点期间，外层滚动位置必须不变。
    await resize(900, 610, 1.25)
    await w.locator('.studio-body[data-return-space]').waitFor()
    await check('.device-bindings', { keyboard: true })
  },
  async impulse() {
    await open('effects')
    await w.locator('.studio-tabs [data-page=viper]').click()
    await w.locator('.viper-nav .segments button').nth(2).click()
    for (let i = 0; i < 9; i++) {
      await w.locator('.ir-action button:enabled').waitFor()
      const buffer = Buffer.from(guideWave(1).subarray(0, 140))
      buffer.fill(0, 44)
      buffer.writeUInt32LE(buffer.length - 8, 4)
      buffer.writeUInt32LE(buffer.length - 44, 40)
      buffer.writeInt16LE(14000, 44)
      buffer.writeInt16LE(8100 + i, 48)
      await w.locator('.viper-ir input[type=file]').setInputFiles({ name: 'Echo' + i + '.irs', mimeType: 'audio/wav', buffer })
      await w.locator('.ir-item').nth(i).waitFor()
    }
    await check('.ir-list')
  },
  async ddc() {
    await open('effects')
    await w.locator('.studio-tabs [data-page=viper]').click()
    await w.locator('.viper-nav .segments button').nth(3).click()
    for (let i = 0; i < 12; i++) {
      const filter = '1,0,0,0.' + (55 + i) + ',0'
      await w.locator('.ddc-actions input').setInputFiles({
        name: '耳机 ' + i + '.vdc', mimeType: 'text/plain', buffer: Buffer.from('SR_44100:' + filter + '\nSR_48000:' + filter)
      })
      await w.locator('.ddc-models button').nth(i).waitFor()
    }
    await check('.ddc-models')
  },
  async decision() {
    await click('下载管理')
    const task = send({ type: 'manageJobs', action: 'remove', jobIds: jobs.map(job => job.id) })
    await w.locator('.decision-items li').last().waitFor()
    await check('.decision-items')
    await w.locator('.decision-choices input').last().check()
    for (const label of [/份歌词/, /查看封面路径/]) {
      const row = w.locator('.decision-lyrics summary').filter({ hasText: label })
      await row.click()
      await settle('.decision-lyrics details[open] ul')
      await check('.decision-lyrics details[open] ul')
      await row.click()
    }
    await w.keyboard.press('Escape')
    await task
    await w.locator('.decision-card').waitFor({ state: 'detached' })
  },
  async transfer() {
    const { code } = JSON.parse(await send({ type: 'transferPrefs', action: 'share', theme: true }))
    const patch = { fontSize: 38, deskSize: 36, subtitleSize: 43 }
    const prefs = await w.evaluate(async () => (await window.light.initial()).prefs)
    for (const key of ['wordByWord', 'simulateLyrics', 'translation', 'romaji', 'furigana', 'deskCountdown', 'deskTitle',
      'desktopIndependent', 'highContrastCaptions', 'staticLyrics', 'foliaAutoHide']) {
      if (typeof prefs[key] === 'boolean') patch[key] = !prefs[key]
    }
    await send({ type: 'settings', patch })
    await open('settings:storage')
    await w.locator('[data-pref="transferPrefs"] button.pill').click()
    await w.getByLabel('轻音分享码', { exact: true }).fill(code)
    await click('预览分享码')
    await w.locator('[data-group=lyrics]').getByRole('button', { name: /查看差异/ }).click()
    await settle('.transfer-changes')
    await resize(860, 560, 1.5)
    await check('.transfer-changes')
  }
}
try {
  w.setDefaultTimeout(6000)
  await w.locator('main').waitFor()
  await send({ type: 'play', ids: [id] })
  // 歌词可能先于本地解码器就绪。等历史收到这首歌的首个播放位置再暂停，单独运行详情用例也有记录。
  await w.waitForFunction(async id => {
    const s = await window.light.initial()
    if (s.lines.length <= 40 || !s.playing || s.startedSession !== s.session) return false
    const event = (await window.light.historyPage(0)).events[0]
    return event?.id === id && event.position > 0
  }, id)
  await send({ type: 'toggle' })
  for (const [name, task] of Object.entries(tasks)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue
    console.log('START', name)
    try {
      await resize(1140, 750)
      await click('本地音乐')
      await task()
      if (await w.locator('.backdrop').first().isVisible()) await close()
    } catch (error) {
      console.log('FAIL', name, error.message.slice(0, 400))
      console.log(await w.locator('[data-list-viewport][data-return-space]').evaluateAll(nodes => nodes.map(el => [el.className, el.scrollTop, el.clientHeight, el.scrollHeight])))
      process.exitCode = 1
      await w.reload()
      await w.locator('main').waitFor()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
