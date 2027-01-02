import { clickGlyph } from '../helpers/icon-target.mjs'
import { checkHomeLayout } from '../helpers/home-connection-layout.mjs'
import { listChecks } from '../helpers/list-return.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-dialogs-'))
const track = {
  id: 'QQ-notes',
  title: '风从海上来',
  artist: '轻音',
  album: '夏日',
  duration: 180,
  format: 'QQ',
  source: 'QQ',
  remote: { id: 'notes' },
  playbackNotes: { position: 16, marks: [{ time: 10, label: '开场' }] }
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: { reduce: true, autoUpgrade: false, followOS: false, theme: 'day' },
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [track.id] },
      { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }
    ],
    data: { [track.id]: track }
  })
)
const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  w.setDefaultTimeout(6000)
  await w.waitForSelector('main')
  const progress = join(profile.path, 'progress.json')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file })
    dialog.showOpenDialog = async () => ({ filePaths: [file] })
    const https = process.getBuiltinModule('node:https')
    const dns = process.getBuiltinModule('node:dns/promises')
    const { EventEmitter } = process.getBuiltinModule('node:events')
    const { Readable } = process.getBuiltinModule('node:stream')
    dns.lookup = async (host) => {
      if (host !== 'radio.test') throw Error('Unexpected host')
      return { address: '8.8.8.8', family: 4 }
    }
    let attempt = 0
    https.request = (url, options) => {
      const req = new EventEmitter()
      req.end = () => {
        if (url.hostname !== 'radio.test') return req.emit('error', Error('Unexpected host'))
        if (url.pathname === '/slow') {
          options.signal.addEventListener('abort', () => req.emit('error', options.signal.reason))
          return
        }
        if (url.pathname === '/episode.wav') {
          const wav = Buffer.alloc(44 + 16000 * 12)
          wav.write('RIFF')
          wav.writeUInt32LE(wav.length - 8, 4)
          wav.write('WAVEfmt ', 8)
          wav.writeUInt32LE(16, 16)
          wav.writeUInt16LE(1, 20)
          wav.writeUInt16LE(1, 22)
          wav.writeUInt32LE(8000, 24)
          wav.writeUInt32LE(16000, 28)
          wav.writeUInt16LE(2, 32)
          wav.writeUInt16LE(16, 34)
          wav.write('data', 36)
          wav.writeUInt32LE(wav.length - 44, 40)
          // 先中断响应，再返回长度完整却无法解码的文件。
          attempt++
          if (attempt === 2) wav.fill(0)
          const res = Readable.from([wav])
          res.headers = { 'content-type': 'audio/wav', 'content-length': String(wav.length) }
          res.statusCode = 200
          res.complete = attempt !== 1
          req.emit('response', res)
          return
        }
        const title = [
          '山野电台',
          '一间录音室',
          '环游声音的世界',
          '周末散步指南',
          'An extra long podcast title '.repeat(5)
        ][Number(url.pathname.slice(1))]
        const episodes = [
          '日落以前，听一场海边的音乐会',
          '慢火车上的城市漫游',
          '声音收藏家与他的老唱片',
          '山野之间，寻一处安静角落',
          '从清晨开始的故事'
        ].map(
          (name, i) =>
            '<item><title>' +
            name +
            '</title><pubDate>2026-06-0' +
            (9 - i) +
            '</pubDate><itunes:duration>32:10</itunes:duration><enclosure url="https://radio.test/' +
            i +
            '.mp3"/></item>'
        )
        if (url.pathname === '/1')
          episodes[0] = episodes[0].replace('0.mp3', 'episode.wav').replace('32:10', '00:18')
        if (url.pathname === '/4')
          episodes[0] = episodes[0].replace('日落以前，听一场海边的音乐会', 'LongEpisodeTitle'.repeat(12))
        const body = '<rss><channel><title>' + title + '</title>' + episodes.join('') + '</channel></rss>'
        const res = Readable.from([Buffer.from(body)])
        res.complete = true
        res.headers = { 'content-type': 'application/rss+xml' }
        res.statusCode = 200
        req.emit('response', res)
      }
      return req
    }
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
    globalThis.remoteActions = []
    globalThis.fetch = async (input, init) => {
      const url = new URL(input.url || input)
      const id = 'a'.repeat(32)
      if (url.hostname !== 'library.test') return new Response(null, { status: 403 })
      if (url.pathname === '/Users/Me') return Response.json({ Id: id })
      if (url.pathname === '/Items')
        return Response.json({
          Items: url.searchParams.get('searchTerm')
            ? []
            : ['风从海上来', '星河旅途', '凌晨三点的街角', '等风抵达'].map((Name, i) => ({
                Type: 'Audio',
                Id: String(i).padStart(32, '0'),
                Name,
                Artists: ['轻音'],
                Album: '夏日',
                CanDownload: i !== 1
              }))
        })
      if (url.pathname === '/Sessions' && globalThis.deviceGone) return Response.json([])
      if (url.pathname === '/Sessions')
        return Response.json([
          {
            UserId: 'b'.repeat(32),
            Id: 'c'.repeat(32),
            DeviceName: '其他账户',
            SupportsRemoteControl: true
          },
          {
            UserId: id,
            Id: id,
            DeviceName: '客厅音响',
            SupportsRemoteControl: true,
            NowPlayingItem: { Name: '风从海上来' }
          }
        ])
      if (url.pathname.startsWith('/Sessions/' + id + '/Playing/') && init.method === 'POST') {
        globalThis.remoteActions.push(url.pathname.split('/').at(-1))
        return new Response(null, { status: 204 })
      }
      return new Response(null, { status: 404 })
    }
  }, progress)
  const panel = w.locator('.media-hub')
  const button = (name) => panel.getByRole('button', { name, exact: true })
  async function checkPrimary(name) {
    const action = button(name)
    await action.hover()
    const contrast = await action.evaluate((button) => {
      const ctx = document.createElement('canvas').getContext('2d')
      function luminance(value) {
        ctx.fillStyle = value
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (channel) => {
          const c = channel / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return r * 0.2126 + g * 0.7152 + b * 0.0722
      }
      const { color, backgroundColor } = getComputedStyle(button)
      const bg = luminance(backgroundColor),
        fg = luminance(color)
      return {
        hovered: button.matches(':hover'),
        ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
      }
    })
    assert.ok(contrast.hovered, name)
    console.log(name, 'hover contrast', contrast.ratio.toFixed(2))
    assert.ok(contrast.ratio >= 4.5, name + ' hover contrast ' + contrast.ratio)
  }
  const open = async (name, menu = '主菜单') => {
    await w.getByRole('button', { name: menu, exact: true }).click()
    await w.getByRole('menuitem', { name, exact: true }).click()
    await panel.waitFor()
  }
  const state = () => w.evaluate(() => window.light.initial())
  async function waitForState(check) {
    for (let i = 0; i < 60; i++) {
      if (check(await state())) return
      await w.waitForTimeout(100)
    }
    assert.fail('Expected media state was not reached')
  }
  const shot = async (name) => {
    await waitForState((s) => !s.podcasts.busy && !s.home.busy)
    if (process.env.LIGHTMUSIC_DIALOG_SHOTS) {
      await w.locator('.toast').waitFor({ state: 'detached' })
      mkdirSync(process.env.LIGHTMUSIC_DIALOG_SHOTS, { recursive: true })
      const path = join(process.env.LIGHTMUSIC_DIALOG_SHOTS, name + '.png')
      // 非默认缩放下直接按页面坐标裁切会漏掉右侧的关闭键和窗口下缘。
      const data = await win.evaluate(async ({ webContents }) => {
        if (webContents.getZoomFactor() === 1) return null
        return (await webContents.capturePage()).toPNG().toString('base64')
      })
      if (data) writeFileSync(path, Buffer.from(data, 'base64'))
      else await panel.screenshot({ path })
    }
    const clipped = await panel.evaluate((root) =>
      [
        root,
        ...root.querySelectorAll(
          'button, .hub-intro, .hub-page, .hub-form, .hub-browser, .hub-nav, .hub-tracks'
        )
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => [el.className, el.textContent.slice(0, 24), el.clientWidth, el.scrollWidth])
    )
    assert.deepEqual(clipped, [], name)
    const header = await panel.locator('.hub-header').evaluate(el => {
      const box = el.getBoundingClientRect()
      const close = el.querySelector(':scope > .btn').getBoundingClientRect()
      const nav = el.querySelector('.hub-nav').getBoundingClientRect()
      return {
        right: box.right - close.right,
        gap: nav.top >= close.bottom ? nav.top - close.bottom : close.left - nav.right
      }
    })
    assert.ok(header.right >= 0 && header.right <= 32 && header.gap >= 4,
      name + ' 关闭键位置与导航间距 ' + JSON.stringify(header))
    // 元素没有横向溢出时，仍可能把一个英文单词拆在两行。
    const brokenWords = await panel.locator('.hub-nav').evaluate(nav => {
      const broken = []
      const range = document.createRange()
      const text = document.createTreeWalker(nav, NodeFilter.SHOW_TEXT)
      for (let node = text.nextNode(); node; node = text.nextNode()) {
        for (const word of node.data.matchAll(/[a-z]+/gi)) {
          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          if (new Set([...range.getClientRects()].map(box => box.top)).size > 1) broken.push(word[0])
        }
      }
      return broken
    })
    assert.deepEqual(brokenWords, [], name)
    for (const field of await panel.locator('.hub-field .hub-input').all()) {
      assert.ok(await field.evaluate((el) => {
        const label = el.parentElement
        const columns = getComputedStyle(label).gridTemplateColumns.split(' ')
        if (columns.length === 1) return el.clientWidth >= label.clientWidth - 3
        // 矮窗口下标签与输入框并排。输入框须撑满所在列，并仍占据行内大部分宽度。
        return columns.length === 2 && el.clientWidth >= label.clientWidth * 0.65 &&
          el.clientWidth >= parseFloat(columns[1]) - 3 &&
          Math.abs(el.getBoundingClientRect().right - label.getBoundingClientRect().right) < 1
      }), name)
    }
  }
  await open('播客订阅')
  await shot('podcast')
  await button('我的订阅').click()
  const theme = async (dark) => {
    await w.evaluate(
      (dark) =>
        window.light.send({
          type: 'settings',
          patch: { theme: dark ? 'default' : 'day', appearanceMode: dark ? 'dark' : 'light', reduce: true }
        }),
      dark
    )
  }
  await theme(true)
  await button('添加第一个订阅').hover()
  await shot('empty-dark')
  await checkPrimary('添加第一个订阅')
  await theme(false)
  await checkPrimary('添加第一个订阅')
  await shot('empty-light')
  await button('添加第一个订阅').click()
  await checkPrimary('订阅')
  const validation = w.locator('.control-hint[data-kind="validation"]:popover-open')
  async function checkValidation(field, message) {
    await validation.waitFor()
    assert.equal(await validation.innerText(), message)
    assert.ok(await field.evaluate((el) => el.form.noValidate && el.matches(':invalid:focus')))
    assert.equal(await field.getAttribute('aria-describedby'), await validation.getAttribute('id'))
  }
  const address = panel.getByLabel('RSS / Atom')
  await address.fill('invalid')
  await address.press('Enter')
  await checkValidation(address, '请输入有效的网址。')
  await panel.locator('.hub-input:has(#podcast-address) .field-clear').click()
  assert.ok(await address.evaluate((el) => !el.value && document.activeElement === el))
  await validation.waitFor({ state: 'hidden' })
  await address.fill('http://radio.test/1')
  await button('订阅').click()
  await panel.getByRole('alert').waitFor()
  assert.equal(await address.inputValue(), 'http://radio.test/1')
  await address.fill('https://radio.test/slow')
  await button('订阅').click()
  await button('取消').click()
  await panel.getByRole('status').waitFor({ state: 'detached' })
  assert.equal((await state()).podcasts.feeds.length, 0)
  // 已取消的操作仍可能晚于取消命令拒绝，此时不应再显示失败提示或抢走焦点。
  await win.evaluate(({ webContents }) => {
    const ipc = webContents.ipc
    ipc.handleOnce('command', (_event, command) => {
      if (command.type !== 'podcast' || command.action !== 'add') throw Error('未进入订阅')
      return new Promise((_resolve, reject) => {
        ipc.handleOnce('command', (_event, cancel) => {
          if (cancel.type !== 'podcast' || cancel.action !== 'cancel') throw Error('未进入取消')
          reject(Error('订阅请求已取消'))
        })
      })
    })
  })
  await address.fill('https://radio.test/cancelled')
  await button('订阅').click()
  await button('取消').click()
  await panel.getByRole('status').waitFor({ state: 'detached' })
  assert.equal(await panel.getByRole('alert').count(), 0, '已取消的请求不得再次报告失败')
  for (const i of [0, 1, 2, 3]) {
    await button('添加订阅').click()
    await address.fill('https://radio.test/' + i)
    await button('订阅').click()
    await panel.getByLabel('查找单集').waitFor()
    await panel.locator('.podcast-feed [aria-pressed=true]:focus').waitFor()
  }
  await shot('episodes')
  assert.equal(await panel.getByText(/32:10.*MP3/).count(), 5)
  // 两行标题、日期和下载按钮要能同时出现在最后一行，回顶时外层不能跟着移动。
  const originalSize = await win.evaluate(b => [...b.getContentSize(), b.webContents.getZoomFactor()])
  const lists = listChecks(w, win)
  await lists.resize(690, 490, 2)
  const episodes = '.podcast-split .hub-tracks'
  const episodeList = w.locator(episodes)
  await episodeList.scrollIntoViewIfNeeded()
  await episodeList.evaluate(el => { el.scrollTop = el.scrollHeight })
  await w.locator(episodes + ' + .list-return .back-to-top').waitFor()
  await lists.frame()
  assert.ok(await episodeList.evaluate(el => {
    const list = el.getBoundingClientRect()
    const row = el.querySelector('.hub-entry:last-child')
    const button = row.querySelector('button')
    const rect = button.getBoundingClientRect()
    return row.querySelector('b').getBoundingClientRect().top >= list.top - 1 &&
      row.querySelector('p').getBoundingClientRect().bottom <= list.bottom + 1 &&
      rect.top >= list.top - 1 && rect.bottom <= list.bottom + 1 &&
      button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }), '末集标题或下载按钮被裁切')
  await lists.check(episodes, { keyboard: true })
  await lists.resize(...originalSize)
  await panel.getByLabel('搜索订阅').fill('录音')
  assert.equal(await panel.locator('.podcast-feed').count(), 1)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
  await button('一间录音室').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '取消订阅', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '打开', exact: true }).click()
  await panel.getByRole('heading', { name: '一间录音室' }).waitFor()
  await w.waitForFunction(() =>
    document.getAnimations().some((a) => a.id === 'entity-cover' && a.effect.target.matches('.hub-cover'))
  )
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: true } }))
  await w.waitForFunction(() => !document.querySelector('[data-cover-flight]'))
  assert.equal(await panel.locator('.hub-browser .hub-cover').evaluate((el) => el.style.opacity), '')
  console.log('PASS podcast artwork across panes and mid-flight reduced motion')
  await clickGlyph(w, panel.getByRole('button', { name: '清空搜索', exact: true }))
  assert.equal(await panel.getByLabel('搜索订阅').inputValue(), '')
  const episodeId = (await state()).podcasts.episodes[0].localId
  const metadata = panel.locator('.hub-entry p').first()
  assert.match(await metadata.textContent(), /00:18 · WAV/)
  const title = (await state()).podcasts.episodes[0].title
  await button('下载到本地音乐 · ' + title).press('Shift+F10')
  await w.getByRole('menuitem', { name: '下载', exact: true }).click()
  const retryDownload = button('重试 · ' + title)
  for (let failure = 0; failure < 2; failure++) {
    await retryDownload.waitFor()
    assert.ok(!(await state()).tracks[episodeId])
    assert.deepEqual(readdirSync(join(profile.path, 'podcasts')), [])
    assert.equal(await retryDownload.count(), 1)
    await retryDownload.click()
  }
  await button('播放').click()
  await waitForState(
    (s) =>
      s.queue.find((e) => e.key === s.current)?.id === episodeId && s.playing && s.time > 0.1 && !s.error
  )
  await button('暂停').click()
  await waitForState((s) => !s.playing)
  await button('刷新').click()
  await button('播放').waitFor()
  assert.match(await metadata.textContent(), /00:12 · WAV · 已下载/)
  await shot('downloaded')
  await button('原始顺序').click()
  assert.match(await panel.locator('.hub-entry').first().innerText(), /清晨/)
  await panel.getByLabel('查找单集').fill('唱片')
  assert.equal(await panel.locator('.hub-entry').count(), 1)
  await panel.locator('[data-tip*="取消订阅 · 一间录音室"]').click()
  await w.locator('dialog[open] [data-answer="confirm"]').click()
  await panel.getByText('选择播客查看单集').waitFor()
  await panel.locator('.podcast-feed [aria-pressed]:focus').waitFor()
  assert.equal((await state()).tracks[episodeId].duration, 12)
  await button('下载设置').click()
  await panel.getByRole('checkbox').click()
  await w.locator('dialog[open] [data-answer="confirm"]').click()
  await waitForState((s) => s.podcasts.cleanup && s.podcasts.retentionDays === 7)
  await shot('storage')
  await button('关闭').click()
  await panel.waitFor({ state: 'detached' })
  console.log(
    'PASS subscription, cancellation, filters, order, interrupted and corrupt downloads, retries, playback clock, pause, unsubscribe and retention'
  )

  await open('家庭媒体库')
  await shot('home')
  const pickLibrary = async (name, selector = button('媒体库类型')) => {
    await selector.focus()
    await selector.press('ArrowDown')
    await w.getByRole('menuitemradio', { name, exact: true }).click()
    await waitForState((s) => !s.home.busy)
    assert.equal(await selector.innerText(), name)
    assert.ok(await selector.evaluate((el) => el === document.activeElement))
  }
  const connectionHeight = async () => {
    const { height, fits } = await panel.evaluate((root) => {
      const intro = root.querySelector('.hub-intro')
      const bounds = intro.getBoundingClientRect()
      const bottom = (selector) => intro.querySelector(selector).getBoundingClientRect().bottom
      return {
        height: root.offsetHeight,
        fits:
          root.getBoundingClientRect().bottom <= innerHeight &&
          intro.scrollHeight <= intro.clientHeight + 1 &&
          [...intro.querySelectorAll('.scroll')].every(el => el.scrollHeight <= el.clientHeight + 1) &&
          bottom('button[type=submit]') <= bounds.bottom &&
          bottom('.hub-poster > div') <= bounds.bottom
      }
    })
    assert.ok(fits, 'connection form and poster must fit without scrolling')
    return height
  }
  const shortHeight = await connectionHeight()
  await panel.locator('input[name=url]').fill('https://media.test/')
  await panel.getByLabel('用户令牌').fill('discard-on-switch')
  await panel.locator('input[name=save]').check()
  for (const name of ['Subsonic / Navidrome', 'OpenSubsonic · API Key', 'WebDAV', 'Plex', 'Emby', 'Jellyfin']) {
    await pickLibrary(name)
    const account = /Subsonic|WebDAV|Emby/.test(name)
    assert.equal(await panel.locator('input[name=url]').inputValue(), '')
    assert.equal(await panel.locator('input[name=token]').inputValue(), '')
    assert.equal(await panel.locator('input[name=save]').isChecked(), false)
    assert.equal(await panel.locator('input[name=username]').count(), account ? 1 : 0)
    if (account) assert.equal(await panel.locator('input[name=username]').inputValue(), '')
    const height = await connectionHeight()
    assert.ok(account ? height > shortHeight : height === shortHeight, name)
    await shot('home-' + name.split(' ')[0])
    if (account) await panel.locator('input[name=username]').fill('discard-on-switch')
  }
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
  await w.waitForSelector('main:not(.reduce)')
  for (const name of ['OpenSubsonic · API Key', 'Jellyfin']) {
    const start = await connectionHeight()
    await panel.evaluate((root) => {
      const section = root.querySelector('form .hub-section')
      window.libraryMotion = []
      const sample = () => {
        const intro = root.querySelector('.hub-intro').getBoundingClientRect()
        const submit = root.querySelector('button[type=submit]').getBoundingClientRect()
        window.libraryMotion.push({ height: root.offsetHeight, visible: submit.bottom <= intro.bottom })
        if (section.getAnimations().length) requestAnimationFrame(sample)
      }
      function onHeight(event) {
        if (event.target !== section || event.propertyName !== 'height') return
        section.removeEventListener('transitionstart', onHeight)
        sample()
      }
      section.addEventListener('transitionstart', onHeight)
    })
    await pickLibrary(name)
    await w.waitForFunction(
      () => window.libraryMotion.length && !document.querySelector('form .hub-section').getAnimations().length
    )
    const end = await connectionHeight()
    const frames = await w.evaluate(() => window.libraryMotion)
    assert.ok(frames.every((frame) => frame.visible), 'submit stays in view during the transition')
    assert.ok(frames.some(({ height }) => height > Math.min(start, end) && height < Math.max(start, end)))
  }
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: true } }))
  console.log('PASS media library fitting, animated expansion and collapse, focus and credential reset')
  await checkPrimary('连接服务器')
  await button('遥控设备').click()
  await checkPrimary('前往连接')
  await button('前往连接').click()
  await button('进度与书签').click()
  await button('导出进度').click()
  await waitForState((s) => !s.home.busy)
  const notes = JSON.parse(readFileSync(progress, 'utf8'))
  assert.equal(notes.records[0].position, 16)
  notes.records[0].position = 75
  notes.records[0].marks = [{ time: 55, label: '过门' }]
  writeFileSync(progress, JSON.stringify(notes))
  await button('预览导入').click()
  await button('采用进度并合并书签').waitFor()
  await shot('progress')
  const exportRecord = async (name) => {
    const file = join(profile.path, name + '.json')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = async () => ({ filePath: target })
    }, file)
    await button('导出进度').click()
    await waitForState((s) => !s.home.busy)
    return JSON.parse(readFileSync(file, 'utf8')).records[0]
  }
  assert.equal((await exportRecord('before')).position, 16)
  await button('采用进度并合并书签').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '采用进度并合并书签', exact: true }).click()
  await panel.getByText('没有待合并的差异').waitFor()
  const updated = await exportRecord('after')
  assert.equal(updated.position, 75)
  assert.equal(updated.marks.length, 2)
  await button('关闭预览').click()
  await button('Jellyfin').click()
  const server = panel.getByLabel('服务器地址')
  const token = panel.getByLabel('用户令牌')
  await server.hover()
  await validation.waitFor()
  assert.equal(await validation.innerText(), '请填写此字段。')
  await button('连接服务器').click()
  await checkValidation(server, '请填写此字段。')
  await server.fill('not-a-url')
  await validation.waitFor({ state: 'hidden' })
  assert.equal(await server.getAttribute('aria-describedby'), null)
  await token.fill('test-input')
  await token.press('Enter')
  await checkValidation(server, '请输入有效的网址。')
  assert.equal(await token.inputValue(), 'test-input')
  const clearToken = panel.locator('.hub-input:has(input[name="token"]) .field-clear')
  await token.press('Tab')
  assert.ok(await clearToken.evaluate((el) => el === document.activeElement))
  await clearToken.press('Enter')
  assert.ok(await token.evaluate((el) =>
    el.type === 'password' && !el.value && el === document.activeElement && !new FormData(el.form).get(el.name)
  ))
  assert.ok(await clearToken.isDisabled())
  assert.equal(await server.inputValue(), 'not-a-url')
  await server.fill('https://library.test')
  await server.press('Enter')
  await checkValidation(token, '请填写此字段。')
  await server.fill('https://unavailable.test')
  await token.fill('only-a-test')
  await button('连接服务器').click()
  await panel.getByRole('alert').waitFor()
  assert.equal(await token.inputValue(), '')
  await server.fill('https://library.test')
  await token.fill('only-a-test')
  await button('连接服务器').click()
  const search = panel.getByLabel('搜索家庭媒体库')
  await search.waitFor()
  await shot('connected')
  await checkPrimary('搜索')
  await search.fill('absent')
  await search.press('Enter')
  await button('查看全部').click()
  await panel.getByText('星河旅途', { exact: true }).click({ button: 'right' })
  assert.ok(await w.getByRole('menuitem', { name: '服务器不允许下载' }).isDisabled())
  await w.keyboard.press('Escape')
  await panel.getByText('风从海上来', { exact: true }).click({ button: 'right' })
  assert.ok(await w.getByRole('menuitem', { name: '保存到本地' }).isEnabled())
  await w.keyboard.press('Escape')
  await button('遥控设备').click()
  await button('播放或暂停').waitFor()
  await shot('remote')
  await checkPrimary('播放或暂停')
  assert.equal(await panel.getByText('其他账户').count(), 0)
  const commands = ['PreviousTrack', 'PlayPause', 'NextTrack', 'Stop']
  for (const name of ['上一首', '播放或暂停', '下一首', '停止']) {
    await button(name).click({ button: 'right' })
    await w.getByRole('menuitem', { name, exact: true }).click()
    await waitForState((s) => !s.home.busy)
  }
  assert.deepEqual(await app.evaluate(() => globalThis.remoteActions), commands)
  await app.evaluate(() => {
    globalThis.deviceGone = true
  })
  await button('下一首').click()
  await panel.getByRole('alert').waitFor()
  assert.match(await panel.getByRole('alert').innerText(), /已离线/)
  assert.deepEqual(await app.evaluate(() => globalThis.remoteActions), commands)
  assert.equal((await state()).home.sessions.length, 0, 'a disconnected session must leave the device list')
  assert.equal(await panel.getByText('客厅音响', { exact: true }).count(), 0)
  await app.evaluate(() => {
    globalThis.deviceGone = false
  })
  await button('刷新设备').click()
  await button('播放或暂停').waitFor()
  await button('Jellyfin').click()
  await button('断开').click()
  await server.waitFor()
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  assert.equal(await w.evaluate(() => document.activeElement.getAttribute('aria-label')), '主菜单')
  console.log(
    'PASS export, preview, merge, server error, token reset, search reset, device and Escape focus'
  )

  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'en', theme: 'default', appearanceMode: 'dark', reduce: true }
    })
  )
  await win.evaluate(main => main.setSize(710, 540))
  await open('Home library', 'Main menu')
  await shot('home-small')
  await checkPrimary('Connect')
  await button('Connect').click()
  await checkValidation(panel.getByLabel('Server address'), 'Please fill out this field.')
  assert.ok(await panel.locator('.hub-intro').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await pickLibrary('OpenSubsonic · API Key', button('Library type'))
  await shot('home-small-key')
  await connectionHeight()
  // 保留最长的英文类型名，检查换行断点两侧及返回原尺寸时的真实点击空间。
  const resizeHeader = async width => {
    const contentWidth = await win.evaluate((main, width) => {
      main.setSize(width, 540)
      return main.getContentSize()[0]
    }, width)
    // 分数缩放下系统外框包含不可见的调整区，页面视口与原生内容区才使用同一边界。
    assert.ok(Math.abs(contentWidth - width) < 4, [width, contentWidth].join(' / '))
    await w.waitForFunction(x => Math.abs(innerWidth - x) <= 1, contentWidth)
    await w.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await shot('home-header-' + width)
  }
  for (const width of [690, 702, 770, 790, 842, 710]) await resizeHeader(width)
  await pickLibrary('Jellyfin', button('Library type'))
  await button('Progress & bookmarks').click()
  await shot('transfer-small')
  await button('Close').click()
  await open('Podcasts', 'Main menu')
  assert.equal(await button('Downloads').getAttribute('aria-pressed'), 'true', 'restores the last podcast tab after changing language')
  await button('My shows').click()
  await button('山野电台').click()
  await panel.getByLabel('Find episodes').waitFor()
  await shot('episodes-small')
  await button('Add feed').click()
  await shot('podcast-small')
  await checkPrimary('Subscribe')
  await win.evaluate(main => main.webContents.setZoomFactor(1.25))
  await address.fill('https://radio.test/4')
  await button('Subscribe').click()
  await panel.getByLabel('Find episodes').waitFor()
  await shot('long-title')
  assert.ok(
    await panel
      .locator('.hub-entry b')
      .first()
      .evaluate(
        (el) =>
          el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1 && el.dataset.tip.length > 120
      )
  )
  assert.ok(
    await panel.locator('.podcast-feed [aria-pressed=true]').evaluate((button) => {
      const bounds = button.closest('.podcast-feeds').getBoundingClientRect()
      const selected = button.getBoundingClientRect()
      return selected.top >= bounds.top - 1 && selected.bottom <= bounds.bottom + 1
    })
  )
  await button('Close').click()
  await open('Home library', 'Main menu')
  assert.equal(await button('Progress & bookmarks').getAttribute('aria-pressed'), 'true', 'restores the Home library tab')
  await button('Jellyfin').click()
  await shot('home-zoom')
  assert.ok(
    await button('Connect').evaluate(
      (el) => el.getBoundingClientRect().bottom <= el.closest('.hub-intro').getBoundingClientRect().bottom
    )
  )
  await pickLibrary('OpenSubsonic · API Key', button('Library type'))
  await shot('home-key-zoom')
  assert.ok(await button('Connect').evaluate(
    (el) => el.getBoundingClientRect().bottom <= el.closest('.hub-intro').getBoundingClientRect().bottom
  ))
  await win.evaluate(main => {
    main.setSize(900, 680)
    main.webContents.setZoomFactor(2)
  })
  await w.waitForFunction(() => innerWidth <= 455)
  await shot('home-key-200')
  const focusConnect = async () => {
    await panel.locator('input[name=save]').focus()
    await w.keyboard.press('Tab')
    assert.ok(await button('Connect').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const view = el.closest('.hub-intro').getBoundingClientRect()
      return document.activeElement === el && rect.top >= view.top && rect.bottom <= view.bottom + 1
    }))
  }
  await focusConnect()
  await button('Remote').click()
  await button('Go to connection').click()
  await button('Connect').scrollIntoViewIfNeeded()
  await win.evaluate(main => main.setSize(690, 490))
  await w.waitForFunction(() => innerWidth <= 348 && innerHeight <= 248)
  await focusConnect()
  await shot('home-min-200')
  await button('Remote').click()
  await button('Go to connection').click()
  console.log('PASS English narrow layout, dark mode, long titles and 125% / 200% zoom')
  await checkHomeLayout({ w, panel, win, shot })
} finally {
  await app.close()
  profile.remove()
}
