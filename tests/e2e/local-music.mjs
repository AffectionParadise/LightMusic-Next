import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import { answerPrompt } from '../helpers/decision.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdirSync,
  mkdtempDisposableSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  renameSync
} from 'node:fs'
import { checkListBox } from '../helpers/list-checkbox.mjs'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import assert from 'node:assert/strict'
const scale = process.argv.includes('--125') ? 1.25 : 1
const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-music-'))
const profile = join(temp.path, 'profile'),
  root = join(temp.path, 'Music'),
  out = resolve(scale === 1 ? '.scratch/runs/music' : '.scratch/runs/music-125')
const folders = ['叶惠美', '七里香', '蓝色夏天', '城市漫游', 'The Last Train', '风与海']
for (const dir of [profile, root, out, ...folders.map((f) => join(root, f))])
  mkdirSync(dir, { recursive: true })
const data = Buffer.alloc(8 * 16000 + 44)
data.write('RIFF')
data.writeUInt32LE(data.length - 8, 4)
data.write('WAVEfmt ', 8)
data.writeUInt32LE(16, 16)
data.writeUInt16LE(1, 20)
data.writeUInt16LE(1, 22)
data.writeUInt32LE(8000, 24)
data.writeUInt32LE(16000, 28)
data.writeUInt16LE(2, 32)
data.writeUInt16LE(16, 34)
data.write('data', 36)
data.writeUInt32LE(data.length - 44, 40)
const files = []
for (const [i, name] of [
  '晴天',
  '梯田',
  '七里香',
  '夜曲',
  '蓝色夏天',
  '公路',
  '夜空',
  '街角',
  'Sunrise',
  'Echoes',
  '风与海',
  '星辰'
].entries()) {
  const path = join(root, folders[i >> 1], name + '.wav')
  data.writeInt16LE(i, 88)
  writeFileSync(path, data)
  files.push(path)
}
writeFileSync(
  join(root, '叶惠美', '晴天.cue'),
  'FILE "晴天.wav" WAVE\n TRACK 01 AUDIO\n TITLE "开篇"\n INDEX 01 00:00:00\n TRACK 02 AUDIO\n TITLE "副歌"\n INDEX 01 00:04:00'
)
writeFileSync(join(root, 'video.mp4'), '')
copyFileSync('resources/theme/images/default.png', join(root, '风与海', 'cover.png'))
copyFileSync('resources/theme/images/default.png', join(root, '风与海', '星辰.png'))
writeFileSync(join(root, '叶惠美', '晴天.lrc'), '[00:00.00]测试歌词')
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
      { id: 'liked', title: '收藏', kind: 'collection', ids: [] }
    ],
    data: {},
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      reduce: true,
      followOS: false,
      theme: 'default',
      hotSearch: false,
      suggest: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale], env })
let app = await launch(),
  w = await app.firstWindow()
const events = []
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const read = () => w.evaluate(() => window.light.initial())
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const shot = async (name) => {
  await w.mouse.move(1, 1)
  await w.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
}
try {
  w.setDefaultTimeout(9000)
  w.on('pageerror', (e) => events.push(e.message))
  await w.waitForSelector('main')
  assert.equal(await w.evaluate(() => devicePixelRatio), scale)
  await w.waitForTimeout(480)
  await w.keyboard.press('Escape')
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, root)
  const importCmd = {
    type: 'musicImport',
    action: 'start',
    options: { register: true, watch: false, audioOnly: true, recursive: true, minimum: 0 }
  }
  const paused = send(importCmd)
  await w.waitForFunction(
    async () =>
      JSON.parse(await window.light.send({ type: 'musicImport', action: 'status' })).state === 'running'
  )
  await send({ type: 'musicImport', action: 'pause' })
  assert.equal(JSON.parse(await send({ type: 'musicImport', action: 'status' })).state, 'paused')
  await send({ type: 'musicImport', action: 'cancel' })
  await paused
  assert.equal((await read()).lists[0].ids.length, 0)
  const outcome = await send(importCmd)
  const state = await read()
  assert.equal(
    state.lists[0].ids.length,
    12,
    outcome + ' ' + (await send({ type: 'musicImport', action: 'status' }))
  )
  assert.equal(state.catalogRoots.length, 1)
  assert.equal(Object.values(state.tracks).find((t) => t.title === '风与海').coverSource, 'folder')
  assert.equal(Object.values(state.tracks).find((t) => t.title === '星辰').coverSource, 'file')
  assert.ok(!Object.values(state.tracks).some((t) => t.path))
  const listMenu = async (en, filtered = false) => {
    const name = en ? 'Playlist actions' : '歌单操作'
    const trigger = w.getByRole('button', { name, exact: true })
    assert.equal(await trigger.getAttribute('aria-haspopup'), 'menu')
    assert.ok(await trigger.getAttribute('aria-description'))
    if (en) await trigger.click()
    else await trigger.press('ArrowDown')
    const menu = w.getByRole('menu', { name, exact: true })
    await menu.waitFor()
    const items = menu.getByRole('menuitem')
    assert.deepEqual(
      await items.evaluateAll((nodes) => nodes.map((el) => el.querySelector('[data-icon]')?.dataset.icon)),
      ['download', 'playlistFileImport', 'playlistFileExport', 'saveOrder', 'reverse',
        'deduplicate', 'reloadTags', 'missingFile', 'playlistEmpty']
    )
    assert.deepEqual(await items.evaluateAll((nodes) => nodes.map((el) => el.disabled)), [
      true, // 样本仅含本地文件，故禁用全部下载。
      false,
      false, // 即使已筛选，文件操作也应作用于整个非空列表。
      true,
      filtered,
      filtered,
      false,
      true,
      filtered
    ])
    assert.ok(
      await items.evaluateAll((nodes) =>
        nodes.every((el) => {
          const span = el.querySelector('span')
          return span.scrollWidth <= span.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
        })
      )
    )
    if (!filtered) await shot(en ? 'actions-en' : 'actions')
    await w.keyboard.press('Home')
    assert.ok(await items.nth(1).evaluate((el) => el === document.activeElement))
    await w.keyboard.press('End')
    assert.ok(await items.nth(filtered ? 6 : 8).evaluate((el) => el === document.activeElement))
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })
    assert.ok(await trigger.evaluate((el) => el === document.activeElement))
  }
  await w.getByRole('button', { name: '本地曲库设置' }).locator('[data-icon=librarySettings]').waitFor()
  await w.locator('header [data-icon=settings]').first().waitFor()
  await listMenu(false)
  await click('本地曲库设置')
  const localSettings = w.locator('.pref-page[data-page="local"]')
  await localSettings.waitFor()
  await w
    .locator('.pref-grid nav [data-page="local"][aria-current=page] [data-icon=librarySettings]')
    .waitFor()
  await w.keyboard.press('Escape')
  await localSettings.waitFor({ state: 'hidden' })
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  const commands = w.locator('dialog.command-palette')
  await commands.getByRole('combobox').fill('settings-local')
  await commands.locator('[data-command="settings-local"] [data-icon=librarySettings]').waitFor()
  await w.keyboard.press('Escape')
  await commands.waitFor({ state: 'detached' })
  const box = w.locator('.local-music .filter input')
  await box.fill('qt')
  await w.locator('[data-track="晴天"]').waitFor()
  await box.fill('晴天')
  assert.equal(await w.locator('.local-music [data-track]').count(), 1)
  await listMenu(false, true)
  await box.fill('')
  const picker = async (name, file) => {
    const combo = w.getByRole('combobox', { name, exact: true })
    assert.equal(await combo.evaluate((el) => getComputedStyle(el).appearance), 'base-select')
    await combo.click()
    await w.locator('select:open').waitFor()
    await shot(file)
    await w.keyboard.press('Escape')
    await w.locator('select:open').waitFor({ state: 'detached' })
    assert.ok(await w.locator('.music-dialog [role=dialog]').isVisible())
  }
  const checkPrimaryHover = async () => {
    const primary = w.locator('.music-end .pill.primary')
    const colors = () =>
      primary.evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((a) => a.finished))
        const style = getComputedStyle(el)
        return [style.color, style.backgroundColor]
      })
    await w.mouse.move(1, 1)
    const resting = await colors()
    await primary.hover()
    const hovered = await colors()
    assert.deepEqual(hovered, resting)
    assert.notEqual(hovered[0], hovered[1])
  }
  const checkError = async (field) => {
    await w.waitForFunction(() => document.activeElement?.getAttribute('aria-invalid') === 'true')
    assert.ok(
      await field.evaluate(
        (el) =>
          el === document.activeElement &&
          document.getElementById(el.getAttribute('aria-describedby'))?.textContent.length > 0
      )
    )
    assert.ok(
      await field.evaluate((el) => {
        const message = document.getElementById(el.getAttribute('aria-describedby')).getBoundingClientRect()
        const area = el.closest('.music-body').getBoundingClientRect()
        return message.top >= area.top - 1 && message.bottom <= area.bottom + 1
      })
    )
    assert.equal(await w.locator('.music-dialog form').getAttribute('data-popup'), null)
  }
  const monitorValidation = () =>
    w.evaluate(() =>
      document.addEventListener(
        'invalid',
        (e) => {
          e.target.closest('.music-dialog form')?.setAttribute('data-popup', 'true')
        },
        true
      )
    )
  await monitorValidation()
  await click('筛选音乐')
  await picker('音质', 'quality-options')
  await w.locator('.music-fields select').first().selectOption('lossless')
  await checkPrimaryHover()
  await shot('filters')
  await w.locator('input[name=yearFrom]').fill('2025')
  await w.locator('input[name=yearTo]').fill('2020')
  await click('应用筛选')
  await checkError(w.locator('input[name=yearTo]'))
  await shot('filter-error')
  await w.locator('input[name=yearFrom]').fill('')
  await w.locator('input[name=yearTo]').fill('')
  await click('应用筛选')
  await w.locator('.music-chips').waitFor()
  assert.ok(await w.getByRole('button', { name: '移除筛选 · 音质 · 无损' }).isVisible())
  await click('清除筛选')
  const add = w.locator('.music-toolbar-group').getByRole('button', { name: '添加音乐', exact: true })
  const addExit = await watchHover(add)
  await add.click()
  await dismissMenu(w)
  await addExit()
  await click('添加音乐')
  await w.getByRole('menuitem', { name: '管理音乐目录' }).locator('[data-icon=librarySettings]').waitFor()
  await w.getByRole('menuitem', { name: '添加文件夹' }).click()
  await shot('import')
  await w.locator('input[name=minimum]').fill('3601')
  await click('选择目录并扫描')
  await checkError(w.locator('input[name=minimum]'))
  await shot('import-error')
  await w.keyboard.press('Escape')
  await click('列表布局')
  const slider = w.getByRole('slider', { name: '歌曲列宽度' })
  assert.ok(await slider.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--knob')) > 0))
  const previewWidth = () =>
    w
      .locator('.music-layout-preview > div')
      .first()
      .evaluate((el) => el.getBoundingClientRect().width)
  const before = await previewWidth()
  await slider.press('ArrowRight')
  assert.equal(await slider.getAttribute('aria-valuetext'), '45%')
  assert.ok((await previewWidth()) > before)
  await click('恢复默认')
  assert.equal(await slider.getAttribute('aria-valuetext'), '44%')
  await shot('layout')
  await picker('信息列 1', 'column-options')
  const firstColumn = w.getByRole('combobox', { name: '信息列 1', exact: true })
  const secondColumn = w.getByRole('combobox', { name: '信息列 2', exact: true })
  await firstColumn.selectOption('album')
  assert.equal(await secondColumn.inputValue(), 'artist')
  assert.deepEqual(await w.locator('.music-layout-preview small').allTextContents(), ['歌曲', '专辑', '歌手'])
  await secondColumn.selectOption('album')
  assert.equal(await firstColumn.inputValue(), 'artist')
  assert.match(await w.locator('.music-layout-note').innerText(), /交换两列/)
  for (const name of ['信息列 1', '信息列 2'])
    await w.getByRole('combobox', { name, exact: true }).selectOption('hidden')
  await slider.waitFor({ state: 'detached' })
  assert.equal(await w.locator('.music-layout-preview > div').count(), 1)
  await click('恢复默认')
  await w.keyboard.press('Escape')
  assert.equal(await w.evaluate(() => document.activeElement?.getAttribute('aria-label')), '列表布局')
  await click('收起结果')
  await shot('tracks')
  await click('文件夹')
  await w.locator('.music-card').first().waitFor()
  assert.equal(await w.locator('.music-card').count(), 6)
  await shot('folders')
  const folder = w.locator('.music-card').first()
  const more = w.locator('.music-group-more').first()
  assert.equal(await w.locator('.music-group-more').count(), 6)
  await more.click()
  await w.getByRole('menuitem', { name: '打开', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  assert.ok((await more.getAttribute('aria-label'))?.startsWith('更多操作 · '))
  await w.mouse.move(5, 5)
  const playAlbum = folder.locator('..').locator('.tile-play')
  for (const action of [playAlbum, more]) {
    const visible = await action.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations().map((a) => a.finished))
      return getComputedStyle(el).opacity
    })
    assert.equal(visible, '0')
  }
  assert.equal(await playAlbum.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
  const folderExit = await watchHover(folder.locator('..'), { part: '.tile-play', properties: ['opacity', 'pointerEvents'] })
  await folder.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '打开所在位置' }).waitFor()
  await w.keyboard.press('Escape')
  assert.ok(await folder.evaluate((el) => el === document.activeElement))
  await folderExit()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await send({ type: 'settings', patch: { reduce: false } })
  const illustrated = w.locator('.music-card').filter({ hasText: '风与海' })
  await illustrated.click()
  await w.waitForFunction(() =>
    document.querySelector('.music-release .music-art')?.getAnimations().some((a) => a.id === 'entity-cover')
  )
  await w.waitForFunction(() => document.querySelector('.music-release .music-art img')?.naturalWidth > 0)
  await send({ type: 'settings', patch: { reduce: true } })
  await click('返回分组')
  await illustrated.waitFor()
  console.log('PASS real folder cover in local detail')
  const firstCard = w.locator('.music-card').first()
  const lastCard = w.locator('.music-card').last()
  await firstCard.press('End')
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-group') === '5')
  await shot('folder-end')
  assert.ok(
    await lastCard.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        document.querySelector('main > footer').getBoundingClientRect().top
    ),
    'Keyboard-selected folder must be above the floating player'
  )
  await lastCard.press('Enter')
  await click('返回分组')
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-group') === '5')
  assert.ok(
    await lastCard.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        document.querySelector('main > footer').getBoundingClientRect().top
    ),
    'Restored folder must be above the floating player'
  )
  await lastCard.press('Home')
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-group') === '0')
  const albumFolder = w.locator('.music-card').filter({ hasText: '叶惠美' })
  const queued = (await read()).queue.length
  await albumFolder.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '追加到队尾' }).click()
  await w.waitForFunction(async (n) => (await window.light.initial()).queue.length === n + 2, queued)
  const appended = await read()
  await albumFolder.press('Shift+F10')
  await w.getByRole('menuitem', { name: '打开', exact: true }).click()
  const visibleOrder = await w.locator('.local-music [data-track]').evaluateAll((nodes) => nodes.map((el) => el.dataset.track))
  assert.equal(visibleOrder.length, 2)
  assert.deepEqual(appended.queue.slice(queued).map((entry) => appended.tracks[entry.id].title), visibleOrder)
  console.log('PASS folder menu appends only the selected group in displayed order')
  await click('返回分组')
  const localPlay = await checkDirectoryPlay(w.locator('.music-group').filter({ hasText: '叶惠美' }))
  await localPlay.click()
  await w.waitForFunction(async () => (await window.light.initial()).queue.length === 2)
  const played = await read()
  assert.deepEqual(played.queue.map((entry) => played.tracks[entry.id].title), visibleOrder)
  assert.ok(await albumFolder.isVisible())
  console.log('PASS folder cover plays all in displayed order without opening the folder')
  await click('专辑')
  assert.equal(await w.locator('.music-card').count(), 6)
  await checkDirectoryPlay(w.locator('.music-group').first())
  await click('最近添加')
  await click('单曲')
  console.log('PASS local album fallback, folder drill-down and recent')
  console.log('PASS import, audio-only, pinyin, filters and keyboard')
  assert.equal(Object.values(state.tracks).find((t) => t.title === '晴天').lyricKind, 'sidecar')
  copyFileSync(files[0], join(root, 'copy.wav'))
  await send(importCmd)
  assert.equal((await read()).lists[0].ids.length, 13)
  await click('曲库维护')
  await shot('care')
  const maintenance = w.locator('.page-tabs.music-care-tabs')
  await maintenance.getByRole('button', { name: '概览' }).press('ArrowRight')
  assert.equal(await maintenance.locator('button:focus').innerText(), '相同文件')
  assert.equal(await maintenance.locator('[aria-pressed=true]').innerText(), '概览')
  await click('相同文件')
  await w.locator('.music-file').first().waitFor()
  assert.equal(await w.locator('.music-file').count(), 2)
  const copyBox = w.getByLabel('copy.wav', { exact: true })
  await checkListBox(copyBox, 'empty')
  const comparison = w.locator('.music-file input[data-multi]')
  await comparison.first().press('Control+a')
  assert.equal(await w.locator('.music-file input:checked').count(), 2)
  // 全选不会自动建立鼠标锚点，首次扩选应从键盘焦点起算。
  await comparison.first().press('Shift+End')
  assert.equal(await w.locator('.music-file input:checked').count(), 2)
  assert.ok(await comparison.last().evaluate(el => el === document.activeElement))
  await comparison.first().press('Control+i')
  assert.equal(await w.locator('.music-file input:checked').count(), 0)
  await comparison.first().press('Shift+End')
  assert.equal(await w.locator('.music-file input:checked').count(), 2)
  await w.keyboard.press('Delete')
  assert.equal(await w.locator('dialog.decision').count(), 0)
  await w.keyboard.press('Escape')
  await checkListBox(copyBox, 'empty')
  await copyBox.check()
  await checkListBox(copyBox, 'checked')
  await shot('duplicates')
  await click('移除并忽略 · 1')
  await answerPrompt(w, 'playlist')
  await w.waitForFunction(async () => (await window.light.initial()).lists[0].ids.length === 12)
  await send(importCmd)
  assert.equal((await read()).lists[0].ids.length, 12)
  await click('曲库维护')
  await click('已忽略')
  await click('取消忽略')
  await w.getByText('没有忽略文件', { exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.music-care').waitFor({ state: 'hidden' })
  await send(importCmd)
  assert.equal((await read()).lists[0].ids.length, 13)
  const added = Object.values(state.tracks).find((t) => t.title === '梯田').addedAt
  renameSync(files[1], join(root, 'moved.wav'))
  const checking = send({ type: 'checkFiles', list: 'local' })
  await answerPrompt(w, 'warning')
  await answerPrompt(w, 'link')
  await checking
  const repaired = await read()
  assert.equal(Object.values(repaired.tracks).find((t) => t.filename === 'moved.wav').addedAt, added)
  assert.equal(repaired.lists[0].ids.length, 13)
  await w.locator('[data-track="晴天"]').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '音乐资料与维护' }).click()
  await w.locator('.music-care dl').waitFor()
  await w.locator('.music-marks summary').click()
  assert.equal(await w.locator('.music-marks button').count(), 2)
  const field = w.locator('.music-checks label').first()
  const fieldBox = field.getByRole('checkbox')
  const original = await fieldBox.isChecked()
  await field.click()
  await checkListBox(fieldBox, original ? 'empty' : 'checked')
  await fieldBox.press('Space')
  assert.equal(await fieldBox.isChecked(), original)
  await shot('details')
  const fromChapter = Date.now()
  await w.locator('.music-marks button').filter({ hasText: '副歌' }).click()
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 4.4)
  const playback = await read()
  assert.ok(playback.playing)
  assert.equal(playback.tracks[playback.queue[0].id].title, '晴天')
  assert.ok(Date.now() - fromChapter < 4000, 'CUE playback should start from the second chapter')
  await send({ type: 'toggle' })
  console.log('PASS CUE jump to 4s and advancing audio clock')
  await w.keyboard.press('Escape')
  console.log('PASS duplicate comparison, ignore/rescan/restore, missing-file relinking and details')
  await w.keyboard.press('Escape')
  await w.locator('.local-music [data-track="晴天"]').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '编辑文件标签' }).click()
  const pattern = w.getByRole('button', { name: '从文件名提取标签', exact: true })
  const patternMenu = w.getByRole('menu', { name: '从文件名提取标签' })
  await pattern.click()
  await patternMenu.waitFor()
  assert.equal(await patternMenu.locator('[role=menuitem] svg').count(), 3)
  await shot('tag-options')
  await w.keyboard.press('Escape')
  await patternMenu.waitFor({ state: 'detached' })
  assert.ok(await pattern.evaluate((el) => el === document.activeElement))
  await pattern.press('ArrowDown')
  await patternMenu.getByRole('menuitem', { name: '歌手 - 歌名', exact: true }).click()
  await w.getByText('文件名不符合所选格式', { exact: true }).waitFor()
  assert.ok(await w.getByRole('button', { name: '保存标签' }).isDisabled())
  const rating = w.locator('.tag-editor').getByRole('textbox', { name: '评分', exact: true })
  await rating.fill('300')
  assert.ok(await w.locator('.tag-editor #tag-range-rating').isVisible())
  assert.ok(await w.getByRole('button', { name: '保存标签' }).isDisabled())
  const inView = () =>
    w.locator('#tag-range-rating').evaluate((el) => {
      const body = el.closest('.body').getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      return body.top <= rect.top && rect.bottom <= body.bottom
    })
  assert.ok(await inView())
  await shot('tag-error')
  await w.getByRole('tab', { name: '基本信息' }).press('ArrowRight')
  assert.equal(await w.getByRole('tab', { name: '详细信息' }).getAttribute('aria-selected'), 'true')
  await click('检查评分')
  await w.waitForFunction(() => document.activeElement?.id === 'tag-input-rating')
  assert.ok(await inView())
  await rating.fill('220')
  assert.equal(await w.locator('.tag-editor #tag-range-rating').count(), 0)
  await w.locator('.tag-editor .end').getByRole('button', { name: '取消' }).click()
  await click('智能歌单')
  await w.locator('.smart-presets button').first().press('Shift+F10')
  await w.getByRole('menuitem', { name: '打开', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await click('保存并打开')
  assert.ok(
    await w
      .locator('.required-mark')
      .evaluate(
        (el) =>
          el.closest('label').getBoundingClientRect().height <
          parseFloat(getComputedStyle(el).lineHeight) * 1.5
      )
  )
  const songName = w.getByLabel('歌单名称', { exact: true })
  await checkError(songName)
  await shot('name-error')
  await songName.fill('    ')
  await songName.press('Enter')
  await checkError(songName)
  await w.getByLabel('歌单名称', { exact: true }).fill('测试精选')
  await w.locator('input[name=days]').fill('1.5')
  await click('保存并打开')
  await checkError(w.locator('input[name=days]'))
  await w.locator('input[name=days]').fill('')
  await w.locator('.smart-edit summary').click()
  await w.locator('input[name=minBpm]').fill('140')
  await w.locator('input[name=maxBpm]').fill('100')
  await w.locator('.smart-edit summary').click()
  await click('保存并打开')
  await checkError(w.locator('input[name=maxBpm]'))
  assert.ok(await w.locator('.smart-edit details[open]').isVisible())
  await w.locator('input[name=minBpm]').fill('')
  await w.locator('input[name=maxBpm]').fill('')
  await w.locator('.smart-edit summary').click()
  await w.getByLabel('排除任一关键词').fill('copy')
  await w.getByRole('spinbutton', { name: '最多收录曲数', exact: true }).fill('4')
  await shot('rules')
  await click('保存并打开')
  await w.getByText('编辑规则', { exact: true }).waitFor()
  assert.equal(await w.locator('.local-music [data-track]').count(), 4)
  await click('智能歌单')
  await click('另存为')
  await checkError(songName)
  await shot('name-collision')
  await click('转为普通歌单')
  await w.waitForFunction(async () => (await window.light.initial()).lists[2]?.ids.length === 4)
  const target = join(temp.path, 'selection.m3u8')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, target)
  await click('智能歌单')
  await click('导出 M3U8')
  await w.waitForFunction(() => !document.querySelector('.music-dialog'))
  await w.waitForTimeout(200)
  const exported = readFileSync(target, 'utf8')
  assert.equal(exported.split('#EXTINF:').length, 5)
  assert.ok(!exported.includes('copy.wav'))
  await click('退出歌单')
  await send({ ...importCmd, options: { ...importCmd.options, watch: true } })
  await w.waitForFunction(async () =>
    Object.values(
      JSON.parse(await window.light.send({ type: 'librarySettings', action: 'status' })).folders
    ).some((f) => f.state === 'watching')
  )
  writeFileSync(join(root, '七里香', '夜曲.lrc'), '[00:00.00]新增歌词')
  await w.waitForFunction(async () =>
    Object.values((await window.light.initial()).tracks).some(
      (t) => t.title === '夜曲' && t.lyricKind === 'sidecar'
    )
  )
  assert.equal((await read()).lists[0].ids.length, 13)
  await app.close()
  app = await launch()
  w = await app.firstWindow()
  w.on('pageerror', (e) => events.push(e.message))
  w.setDefaultTimeout(9000)
  await w.waitForSelector('main')
  await click('智能歌单')
  await w.locator('.smart-name').filter({ hasText: '测试精选' }).click({ button: 'right' })
  await w.getByRole('menuitem', { name: '编辑规则' }).waitFor()
  await w.getByRole('menuitem', { name: '删除', exact: true }).click()
  assert.ok(
    await w
      .locator('.smart-remove button')
      .first()
      .evaluate((el) => el === document.activeElement)
  )
  await w.keyboard.press('Escape')
  assert.ok(
    await w
      .locator('.smart-name')
      .filter({ hasText: '测试精选' })
      .evaluate((el) => el === document.activeElement)
  )
  await w.locator('.smart-name').filter({ hasText: '测试精选' }).click()
  await w.getByText('编辑规则', { exact: true }).waitFor()
  assert.equal(await w.locator('.local-music [data-track]').count(), 4)
  assert.equal((await read()).lists[2].ids.length, 4)
  await click('退出歌单')
  await send({ type: 'settings', patch: { language: 'en', appearanceMode: 'light', theme: 'day' } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setSize(800, 590)
  )
  await monitorValidation()
  await listMenu(true)
  await click('Smart playlists')
  await w.waitForFunction(() =>
    [...document.querySelectorAll('.music-fields label')].every(
      (el) => getComputedStyle(el).display === 'grid'
    )
  )
  await checkPrimaryHover()
  await shot('smart-en')
  await click('Save and open')
  await checkError(w.getByLabel('Playlist name', { exact: true }))
  await shot('name-error-en')
  await w.keyboard.press('Escape')
  await shot('narrow')
  await w
    .locator('.local-music .scroll')
    .last()
    .evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
  await w.waitForFunction(() => {
    const el = document.querySelector('.local-music .scroll [data-row="12"]')
    return (
      !!el &&
      el.getBoundingClientRect().bottom <=
        document.querySelector('main > footer').getBoundingClientRect().top
    )
  })
  console.log(
    'PASS pause/cancel, CUE, smart rules, playlist snapshot + export, sidecar watcher, restart, English'
  )
  assert.deepEqual(events, [])
} catch (e) {
  await shot('failure').catch(() => {})
  console.log(events)
  throw e
} finally {
  await app.close()
  temp.remove()
}
