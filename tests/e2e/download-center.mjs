import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkDisclosure } from '../helpers/disclosure.mjs'
if (process.env.GITHUB_ACTIONS) {
  process.on('uncaughtExceptionMonitor', (error) => {
    const line = error.stack?.match(/download-center\.mjs:(\d+):/)?.[1] || 1
    const message = String(error.message)
      .split('\n')[0]
      .replace(/[^ a-zA-Z0-9.()<>_=-]/g, ' ')
      .slice(0, 120)
    console.error(
      '::error file=tests/e2e/download-center.mjs,line=' +
        line +
        '::' +
        process.platform +
        ' ' +
        message +
        ' at line ' +
        line
    )
  })
}
const profile = mkdtempSync(join(tmpdir(), 'lightmusic-center-'))
const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/parity-next')
mkdirSync(out, { recursive: true })
const jobs = [
  ['星河 - 夏日的回声.flac', '已完成', 'NC', 'FLAC · 880 kbps', 28373348],
  ['白昼飞行 · 现场版', '失败', 'QQ', '', 0, '连接超时，请稍后重试'],
  ['晚风 - 城市灯火.mp4', '已完成', 'KG', '', 61852160],
  ['风的方向.lrc', '已完成', 'KW', '', 3100],
  ['远山 - 沿途的风景 (Acoustic Session).m4a', '中断', 'QS', 'AAC', 1804523, '下载中断，可重试'],
  ['凌晨四点', '已跳过', 'MG', '', 0, '文件已存在'],
  ...Array.from({ length: 130 }, (_, i) => [
    '电台选集 ' + (i + 1) + '.mp3',
    '已完成',
    'NC',
    'MP3 · 320 kbps',
    9833319
  ])
].map(([title, state, actualSource, actualQuality, bytes, reason], i) => ({
  id: (i + 1).toString(16).padStart(64, '0'),
  state,
  actualQuality,
  higherPlaybackQuality: i === 6 ? 'FLAC · ≈618 kbps' : undefined,
  actualSource,
  title,
  bytes,
  total: bytes,
  reason,
  kind: i === 2 ? 'video' : i === 3 ? 'lyrics' : 'music',
  fileName: state === '已完成' ? title : undefined
}))
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    jobs,
    folder: profile,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    prefs: {
      javaResolvers: false,
      autoSwitch: false,
      downloadSwitch: false,
      mediaTimeout: 60,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio', '--force-device-scale-factor=1'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5500)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await app.evaluate(() => {
    globalThis.fetch = async (input, init) => {
      const { hostname: host, pathname, searchParams } = new URL(input)
      if (host === 'songsearch.kugou.com')
        return Response.json({
          data: {
            lists: [
              { ID: 123, SongName: '海岸线', SingerName: '深蓝', Duration: 240, FileHash: '1'.repeat(32) },
              {
                ID: 124,
                SongName: '海岸线 II',
                SingerName: '深蓝',
                Duration: 240,
                FileHash: '2'.repeat(32)
              }
            ]
          }
        })
      if (host === 'gateway.kugou.com' && pathname === '/v5/url' && searchParams.get('behavior') === 'download')
        return Response.json({
          status: 1,
          bitRate: 320,
          timeLength: 240,
          url: 'https://demo.kugou.com/a.mp3'
        })
      if (host === 'demo.kugou.com')
        return new Response(
          new ReadableStream({
            start(controller) {
              const b = Buffer.alloc(3145728)
              b.write('ID3')
              controller.enqueue(b)
              init.signal.addEventListener('abort', () => controller.close(), { once: true })
            }
          }),
          { headers: { 'content-type': 'audio/mpeg', 'content-length': '8388608' } }
        )
      throw Error('offline fixture')
    }
  })
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const click = async (name) => {
    const target = w.getByRole('button', { name, exact: true }).filter({ visible: true }).first()
    try {
      await target.click()
    } catch (error) {
      const code = Array.from(name)
        .map((c) => c.codePointAt(0).toString(16))
        .join('.')
      throw new Error(
        'button ' + code + ' visible ' + (await target.count()) + ' ' + error.message.split('\n')[0],
        { cause: error }
      )
    }
  }
  const shot = async (name) => {
    await w.waitForTimeout(350)
    await w.screenshot({ path: join(out, name + '.png') })
  }
  const checkFolders = async (en = false) => {
    const trigger = w.getByRole('button', { name: en ? 'Download folders' : '下载目录', exact: true })
    await trigger.click()
    const menu = w.locator('.popup-menu.dl-folders')
    await menu.getByRole('menuitem', { name: en ? /Audio and lyrics/ : /音频与歌词/ }).waitFor()
    const video = menu.getByRole('menuitem', { name: en ? /Music videos/ : /MV 视频/ })
    await video.waitFor()
    const { padding, gap, fits } = await menu.evaluate((node) => {
      const items = [...node.querySelectorAll('button')]
      return {
        padding: items.map(item => item.offsetHeight - item.querySelector('small').parentElement.offsetHeight),
        gap: items[1].offsetTop - items[0].offsetTop - items[0].offsetHeight,
        fits: node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
      }
    })
    assert.ok(padding.every(space => space >= 16) && gap >= 3 && fits, 'Folder labels need space inside and between rows')
    await w.keyboard.press('End')
    assert.ok(await video.evaluate(item => item === document.activeElement))
    await w.keyboard.press('Escape')
    assert.ok(await trigger.evaluate(item => item === document.activeElement))
  }
  const id = await w.evaluate(async () => (await window.light.search('海岸线', 'KG', 1))[0].id)
  await click('下载管理')
  await checkFolders()
  const pair = await w.evaluate(async () => (await window.light.search('海岸线', 'KG', 1)).map((t) => t.id))
  await send({ type: 'settings', patch: { downloadPreview: true } })
  const implicit = send({ type: 'queueDownloads', ids: pair, name: '自动预览' })
  await w.locator('dialog.decision [data-answer="cancel"]').click()
  await implicit
  assert.equal(await w.getByText('自动预览', { exact: true }).count(), 0)
  await send({ type: 'settings', patch: { downloadPreview: false } })
  const preview = send({ type: 'queueDownloads', ids: pair, name: '批次一', preview: true })
  await w.locator('dialog.decision [data-answer="alternate"]').click()
  await preview
  const batch = w.locator('.dl-group')
  await batch.getByText('批次一').click()
  assert.equal(await w.locator('.job[data-state="active"]').count(), 0)
  await batch.getByText('批次一').click()
  await batch.locator('[data-icon=selectGroup]').waitFor()
  await batch.getByText('批次一').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '收起分组', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '选择整组', exact: true }).click()
  await w.locator('.dl-slot:has(.dl-group) .job:focus').waitFor()
  await w.keyboard.press('Delete')
  assert.equal(await w.getByRole('button', { name: '移除选中记录', exact: true }).count(), 0)
  assert.equal(await w.locator('dialog.decision[open]').count(), 0)
  await w
    .getByRole('button', { name: '继续所选', exact: true })
    .locator('[data-icon=resumeSelection]')
    .waitFor()
  await click('继续所选')
  await w.waitForFunction(async (ids) => {
    const jobs = (await window.light.initial()).jobs.filter((j) => ids.includes(j.id))
    return jobs.length === ids.length && jobs.every((j) => ['等待中', '下载中'].includes(j.state))
  }, pair)
  await click('暂停所选')
  await w.waitForFunction(async (ids) => {
    const jobs = (await window.light.initial()).jobs.filter((j) => ids.includes(j.id))
    return jobs.length === ids.length && jobs.every((j) => !j.busy && j.state === '已暂停')
  }, pair)
  assert.equal(await w.locator('.job input:checked').count(), 2)
  console.log('PASS direct batch resume and pause retain both selected jobs')
  await click('更多批量操作')
  await w.getByRole('menuitem', { name: /定时开始/ }).click()
  const date = w.getByRole('button', { name: /^开始日期 / })
  await date.click()
  await w.keyboard.press('Escape')
  assert.ok(await date.evaluate((el) => document.activeElement === el))
  await date.click()
  await w.getByLabel('输入日期').click()
  const jump = w.getByLabel('定位日期')
  await jump.fill('2090-02-29')
  assert.equal(await jump.getAttribute('aria-invalid'), 'true')
  await jump.fill('2090-09-01')
  await jump.press('Enter')
  await w.getByLabel('小时', { exact: true }).selectOption('09')
  assert.ok(await w.locator('.dl-schedule [type=submit]').isDisabled())
  await w.getByLabel('分钟', { exact: true }).selectOption('30')
  await shot('downloads-schedule')
  await w.locator('.dl-schedule [type=submit]').click()
  await w.waitForFunction(
    async () =>
      (await window.light.initial()).jobs.filter((j) => j.startAt === Date.parse('2090-09-01T09:30'))
        .length === 2
  )
  assert.equal(await w.locator('.job input:checked').count(), 0)
  await click('紧凑列表')
  await w.locator('.download-center[data-compact=true]').waitFor()
  assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.downloadCompact), true)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const title = w.locator('.dl-open').first()
  const card = w.locator('.dl-detail')
  await checkDisclosure(w.locator('.dl-slot').first(), '.dl-open', '.dl-detail-reveal')
  const spacing = async (gap) => {
    await w.waitForFunction(() => {
      const reveal = document.querySelector('.dl-detail-reveal:not([inert])')
      return reveal && !reveal.getAnimations().length
    })
    const layout = await title.evaluate((button) => {
      const row = button.closest('.job')
      const detail = document.getElementById(button.getAttribute('aria-controls'))
      const next = row.closest('.dl-slot').nextElementSibling.querySelector('.job')
      const box = detail.getBoundingClientRect()
      return [
        Math.round(box.top - row.getBoundingClientRect().bottom),
        Math.round(next.getBoundingClientRect().top - box.bottom)
      ]
    })
    assert.deepEqual(layout, [gap, gap])
  }
  await title.click()
  await w.locator('.dl-detail').getByText('计划开始').waitFor()
  await w.locator('.dl-detail-actions').getByRole('button', { name: '取消下载' }).waitFor()
  await spacing(10)
  await shot('downloads-details')
  await title.press('Space')
  await card.waitFor({ state: 'detached' })
  assert.ok(await title.evaluate((el) => el === document.activeElement))
  await click('舒适列表')
  await w.locator('.download-center[data-compact=false]').waitFor()
  assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.downloadCompact), false)
  await title.press('Enter')
  await spacing(12)
  await shot('downloads-details-comfortable')
  await title.click()
  await card.waitFor({ state: 'detached' })
  console.log('PASS compact and comfortable download details, spacing, keyboard focus and close')
  await w.locator('.dl-more').nth(1).click()
  await w.getByRole('menuitem', { name: '移到队首' }).click()
  await w.waitForFunction(() => document.querySelector('.dl-open strong')?.textContent === '海岸线 II')
  const grips = w.locator('.job .dl-grip')
  const dragGrip = async (from, to, expected, cancel = false) => {
    const source = grips.nth(from),
      target = grips.nth(to)
    await source.scrollIntoViewIfNeeded()
    // Ensure the sticky column labels are clear of both grips after the menu
    // has closed and the virtual list has committed its new measurements.
    await w.locator('.jobs').evaluate(async (list) => {
      list.scrollTop = 0
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    const center = async (grip) =>
      grip.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const x = box.left + box.width / 2,
          y = box.top + box.height / 2
        const hit = document.elementFromPoint(x, y)
        if (!box.width || !box.height || !el.contains(hit))
          throw Error(
            'Grip obstructed at ' +
              [Math.round(x), Math.round(y), hit?.tagName, hit?.classList[0]].join(' ')
          )
        return { x, y }
      })
    const start = await center(source),
      end = await center(target)
    await w.mouse.move(start.x, start.y)
    await w.mouse.down()
    try {
      await w.locator('.jobs[data-moving]').waitFor()
      await w.mouse.move(end.x, end.y, { steps: 10 })
      await w.locator('.dl-slot[data-over]').waitFor()
      if (cancel) await w.keyboard.press('Escape')
    } catch (error) {
      const info = await w.evaluate(() => {
        const list = document.querySelector('.jobs')
        return [
          list.dataset.moving || 'idle',
          list.scrollTop,
          ...Array.from(list.querySelectorAll('.dl-grip'), (el) => el.getBoundingClientRect().top)
        ]
      })
      throw Error(
        [
          'Drag',
          from,
          to,
          cancel,
          Math.round(start.y),
          Math.round(end.y),
          ...info,
          String(error.message).split('\n')[0]
        ].join(' ')
      )
    } finally {
      await w.mouse.up()
    }
    await w.waitForFunction(
      (text) => document.querySelector('.dl-open strong')?.textContent === text,
      expected
    )
    await w.locator('.dl-slot[data-over],.jobs[data-moving]').waitFor({ state: 'detached' })
  }
  await dragGrip(1, 0, '海岸线 II', true)
  await dragGrip(1, 0, '海岸线')
  await dragGrip(0, 1, '海岸线 II')
  // End where the following cancellation and offline playback checks expect us.
  await dragGrip(1, 0, '海岸线')
  console.log('PASS pointer capture, Escape and both reorder directions')
  const second = pair.find((k) => k !== id)
  await send({ type: 'cancel', id: second })
  const remove = send({ type: 'manageJobs', action: 'remove', jobIds: [second] })
  await w.locator('dialog.decision [data-answer="confirm"]').click()
  await remove
  await send({ type: 'downloadCenter', operation: 'unschedule', jobIds: [id] })
  await w.locator('.job progress').first().waitFor()
  await w.locator('.job .dl-primary').first().click()
  await w.getByRole('button', { name: '继续下载', exact: true }).locator('[data-icon=taskResume]').waitFor()
  await w.getByRole('button', { name: '继续下载', exact: true }).click()
  if (process.platform === 'win32') {
    await app.evaluate(({ Tray }) => {
      const original = Tray.prototype.setToolTip
      Tray.prototype.setToolTip = function (tip) {
        globalThis.downloadTestTray = this
        Tray.prototype.setToolTip = original
        return original.call(this, tip)
      }
    })
    await send({ type: 'settings', patch: { language: 'en' } })
    await send({ type: 'settings', patch: { language: 'zh' } })
    const ready = app.waitForEvent('window', { timeout: 6000 })
    await app.evaluate(() => globalThis.downloadTestTray.emit('right-click', {}))
    const panel = await ready
    panel.setDefaultTimeout(5500)
    await panel.waitForURL(/#tray$/)
    await panel.getByRole('button', { name: '暂停全部下载' }).click()
    await w.waitForFunction(async () => (await window.light.initial()).jobs[0].state === '已暂停')
    await panel.getByRole('button', { name: '继续全部下载' }).click()
    await w.waitForFunction(async () => (await window.light.initial()).jobs[0].state === '下载中')
    await panel.keyboard.press('Escape')
    console.log('PASS Windows tray pause and resume')
  }
  console.log(
    'PASS preview, paused batch, collapse, scheduled start, compact details, priority and pause/resume'
  )
  await w.locator('.job progress').first().waitFor()
  await w.waitForTimeout(550)
  await shot('downloads-list')
  const artwork = w.locator('.dl-track button.dl-art').first()
  const coverExit = await watchHover(artwork, { part: '.dl-play', properties: ['opacity'] })
  await artwork.click({ button: 'right' })
  await dismissMenu(w)
  await coverExit()
  const job = w.locator('.job').filter({ has: artwork.page().locator('.dl-track button.dl-art') }).first()
  const checkboxExit = await watchHover(job, { part: '.dl-check', properties: ['opacity'] })
  await job.locator('.job-name').click({ button: 'right' })
  await dismissMenu(w)
  await checkboxExit()
  const checkbox = job.locator('.dl-check input')
  await checkbox.press('Shift+F10')
  await dismissMenu(w)
  assert.ok(await checkbox.evaluate(el => el.matches(':focus-visible')))
  await checkboxExit()
  await artwork.hover()
  await artwork.locator('.dl-play [data-icon="playSolid"]').waitFor()
  await artwork.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished))
  })
  assert.equal(await artwork.locator('.dl-play').evaluate((el) => getComputedStyle(el).opacity), '1')
  assert.ok(await artwork.locator(':scope > svg').isHidden(), 'File placeholder overlaps the play glyph')
  const ctx = w.locator('.popup-menu.dl-menu')
  const menuItem = (name) => ctx.getByRole('menuitem', { name, exact: true })
  const dismiss = async () => {
    await w.keyboard.press('Escape')
    await ctx.waitFor({ state: 'detached' })
  }
  const openRow = async (i) => {
    await w.locator('.job .job-name').nth(i).click({ button: 'right' })
    await ctx.waitFor()
  }
  const warning = w.locator('.dl-meta').filter({ hasText: '低于播放音质' })
  await warning.waitFor()
  assert.match(await warning.innerText(), /MP3 · 320 kbps/)
  await warning.click({ button: 'right' })
  await ctx.waitFor()
  assert.match(await ctx.innerText(), /播放 FLAC · ≈618 kbps · 保存 MP3 · 320 kbps/)
  await dismiss()
  await openRow(0)
  await menuItem('取消下载').waitFor()
  assert.equal(await ctx.locator('.dl-delete').count(), 0)
  await dismiss()
  await openRow(3)
  await menuItem('播放下载文件').waitFor()
  await menuItem('打开所在位置').waitFor()
  await menuItem('关联下载文件…').waitFor()
  await shot('downloads-context')
  await w.keyboard.press('End')
  assert(await menuItem('移除记录…').evaluate((el) => document.activeElement === el))
  await dismiss()
  await openRow(1)
  await menuItem('重新下载').waitFor()
  assert.match(await ctx.innerText(), /连接超时/)
  await dismiss()
  await openRow(5)
  assert.equal(await menuItem('播放下载文件').count(), 0)
  await dismiss()
  await w.locator('.dl-tabs button').filter({ hasText: '其他记录' }).click()
  await openRow(0)
  assert.equal(await menuItem('重新下载').count(), 0)
  await dismiss()
  await w.locator('.dl-tabs button').filter({ hasText: '全部' }).click()
  const count = () => w.locator('.job input:checked').count()
  const boxes = w.locator('.job input')
  assert.ok((await boxes.count()) < 35)
  await boxes.nth(0).check()
  assert.ok(await w.getByLabel('全选当前任务').evaluate((el) => el.indeterminate))
  await boxes.nth(2).click({ modifiers: ['Shift'] })
  assert.equal(await count(), 3)
  const prompt = w.locator('dialog.decision[open]')
  const review = async () => {
    await prompt.waitFor()
    const titles = await prompt.locator('.decision-items strong').allTextContents()
    assert.equal(titles.length, 2, 'skip the active transfer')
    await w.keyboard.press('Escape')
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(await count(), 3)
    return titles
  }
  await w.keyboard.press('Delete')
  const fromKeyboard = await review()
  await click('移除选中记录')
  assert.deepEqual(await review(), fromKeyboard)
  console.log('PASS paused group ignores Delete and mixed selection matches the remove button')
  await shot('downloads-batch')
  await openRow(1)
  assert.deepEqual(await ctx.locator('.dl-menu-count').allTextContents(), ['2', '1', '2'])
  await shot('downloads-context-batch')
  const commands = () => ctx.locator('button').evaluateAll((nodes) => nodes.map((b) =>
    [b.textContent, b.disabled, b.querySelector('[data-icon]')?.dataset.icon]))
  const expectedCommands = await commands()
  await dismiss()
  const moreJob = w.locator('.dl-more').nth(1)
  await moreJob.press('ArrowDown')
  await ctx.waitFor()
  assert.deepEqual(await commands(), expectedCommands)
  await dismiss()
  assert.ok(await moreJob.evaluate((button) => button === document.activeElement))
  assert.equal(await count(), 3)
  await openRow(3)
  assert.equal(await ctx.locator('.dl-menu-count').count(), 0)
  await dismiss()
  assert.equal(await count(), 3)
  await boxes.first().focus()
  await w.keyboard.press('Shift+F10')
  await ctx.waitFor()
  await dismiss()
  assert(await boxes.first().evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  assert.equal(await count(), 0)
  await w.getByLabel('搜索下载').fill('城市灯火')
  await w.locator('.job-name strong').getByText('晚风 - 城市灯火.mp4').waitFor()
  assert.equal(await boxes.count(), 1)
  await boxes.first().focus()
  await w.keyboard.press('Control+a')
  assert.equal(await count(), 1)
  await click('清空搜索')
  assert.equal(await count(), 0)
  async function checkHeadings() {
    const layout = await w.locator('.dl-labels').evaluate((header) => {
      const bounds = header.getBoundingClientRect()
      const row = document.querySelector('.job')
      const columns = ['.dl-track', '.dl-size', '.job-status']
      return [...header.querySelectorAll('.dl-heading:not([inert]) .dl-order')].map((button, i) => {
        const rect = button.getBoundingClientRect()
        const cell = row.querySelector(columns[i]).getBoundingClientRect()
        const textStart = rect.left + parseFloat(getComputedStyle(button).paddingLeft)
        return {
          aligned: rect.width ? Math.abs(textStart - cell.left) < 1 : !cell.width,
          height: rect.height,
          top: rect.top - bounds.top,
          bottom: bounds.bottom - rect.bottom,
          clear: rect.left >= header.querySelector('.dl-check').getBoundingClientRect().right
        }
      })
    })
    assert.equal(layout.length, 3)
    for (const item of layout) {
      assert.ok(item.aligned)
      if (item.height) {
        assert.ok(item.clear && item.height >= 24)
        assert.ok(item.top >= 3 && Math.abs(item.top - item.bottom) < 1)
      }
    }
  }
  await click('文件大小')
  await checkHeadings()
  const sizeHeading = w.getByRole('button', { name: '文件大小', exact: true })
  for (const direction of ['升序', '降序']) {
    assert((await sizeHeading.getAttribute('aria-description')).startsWith('当前' + direction))
    await clickGlyph(w, sizeHeading, 'svg')
  }
  await sizeHeading.locator('svg').waitFor({ state: 'detached' })
  await sizeHeading.click()
  await w.locator('.dl-tabs button').filter({ hasText: '待处理' }).click()
  assert.equal(await boxes.count(), 2)
  await w.getByLabel('全选当前任务').check()
  assert.equal(await count(), 2)
  await click('取消选择')
  await w.locator('.dl-tabs button').filter({ hasText: '全部' }).click()
  await click('更多下载操作')
  await w.getByText('清理记录', { exact: true }).locator('[data-icon=downloadsClear]').waitFor()
  await w.keyboard.press('Escape')
  await send({ type: 'settings', patch: { language: 'en' } })
  const mainWindow = await app.browserWindow(w)
  await mainWindow.evaluate((win) => win.setContentSize(720, 530))
  await w.waitForFunction(() => innerWidth === 720 && innerHeight === 530)
  await checkFolders(true)
  await w.getByLabel('Filter downloads').getByRole('button', { name: /^All/ }).click()
  await shot('downloads-narrow')
  await checkHeadings()
  await w.locator('.dl-more').first().click()
  await ctx.waitFor()
  await shot('downloads-context-en')
  assert(
    await ctx.evaluate((node) => {
      const box = node.getBoundingClientRect()
      return (
        box.left >= 0 &&
        box.right <= innerWidth &&
        box.top >= 0 &&
        box.bottom <= innerHeight &&
        [...node.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1)
      )
    })
  )
  await menuItem('Select this job').click()
  assert.equal(await count(), 1)
  await w.keyboard.press('Escape')
  console.log(
    'PASS download context actions, selection counts, keyboard focus, placement and English layout'
  )
  for (const el of await w.locator('.dl-grid,.download-tools,.dl-controls').all())
    assert.ok(await el.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), await el.textContent())
  await w.locator('.jobs').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await w.waitForFunction(
    () =>
      document.querySelector('.dl-slot:last-child')?.getBoundingClientRect().bottom <=
      document.querySelector('.jobs').getBoundingClientRect().bottom -
        parseFloat(getComputedStyle(document.querySelector('.jobs')).paddingBottom) +
        2
  )
  await w.emulateMedia({ reducedMotion: 'reduce' })
  const lastTitle = w.locator('.dl-open').last()
  await lastTitle.click()
  await card.waitFor()
  assert.equal(await card.evaluate((el) => el.parentElement.getAnimations().length), 0)
  const visibleAbovePlayer = (selector) => {
    const box = document.querySelector(selector)?.getBoundingClientRect()
    if (!box) return false
    const list = document.querySelector('.jobs')
    const bottom =
      list.getBoundingClientRect().bottom - parseFloat(getComputedStyle(list).scrollPaddingBottom)
    return (
      box.top >= document.querySelector('.dl-labels').getBoundingClientRect().bottom && box.bottom <= bottom
    )
  }
  await w.waitForFunction(visibleAbovePlayer, '.dl-detail')
  await card.getByRole('button', { name: 'Verify file', exact: true }).waitFor()
  await card.getByRole('button', { name: 'Remove record…', exact: true }).waitFor()
  await shot('downloads-details-narrow')
  await lastTitle.press('Space')
  await card.waitFor({ state: 'detached' })
  for (const key of ['Enter', 'Space', 'Enter']) {
    await lastTitle.press(key)
    await card.waitFor()
    // Wait for the virtual list to measure the new card before checking focus.
    await w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await w.waitForFunction(visibleAbovePlayer, '.dl-open[aria-expanded="true"]:focus')
    await lastTitle.press('Space')
    await card.waitFor({ state: 'detached' })
  }
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('PASS reduced motion and last download details above the player at 720x530')
  assert.deepEqual(errors, [])
  await w.locator('.jobs').evaluate((el) => (el.scrollTop = 0))
  await send({ type: 'cancel', id })
  await w.waitForFunction(
    async (id) => (await window.light.initial()).jobs.find((j) => j.id === id)?.state === '已取消',
    id
  )
  await w.getByLabel('Search downloads').fill('海岸线')
  await w.locator('.dl-match').first().click()
  await w.waitForFunction(async (id) => {
    const job = (await window.light.initial()).jobs.find((j) => j.id === id)
    return job?.matchOnly && job.state === '失败' && job.reason === 'No matching download available'
  }, id)
  assert.deepEqual(errors, [])
  console.log('PASS explicit alternate download keeps the original ID and reports missing matches')
  console.log(
    'PASS active transfer, 137 jobs, tri-state selection, Shift, Escape, search, sort, batch, narrow layout and virtual scroll'
  )
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
