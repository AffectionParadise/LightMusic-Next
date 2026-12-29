import { wav } from '../helpers/library-wave.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'
import { answerPrompt } from '../helpers/decision.mjs'
import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'LightMusic 歌单 ')),
  profile = join(dir, 'profile')

const paths = [wav(dir, '第10首', 440), wav(dir, '第2首', 550), wav(dir, '第3首', 660)]
const folder = join(dir, 'archive')
mkdirSync(folder)
mkdirSync(profile)
wav(dir, 'archive/旧时光', 330)
const oldLists = [
  { id: 'old-local', kind: 'local', title: '旧日清单', ids: ['remote'] },
  { id: 'old-collection', kind: 'collection', title: '旧日收藏', ids: ['missing', 'remote'] }
]
const record = { artist: '乐队', album: '录音室', duration: 180, format: 'FLAC' }
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] },
      ...oldLists
    ],
    data: {
      remote: { ...record, id: 'remote', title: '云端歌曲', source: 'NC', remote: { id: '12' } },
      missing: { ...record, id: 'missing', title: '已移走的歌曲', path: join(dir, 'gone.flac') }
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const packaged = process.argv.includes('--packaged')
const app = await electron.launch({
  env,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged ? resolve('dist/win-unpacked/LightMusic.exe') : undefined
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await w.waitForSelector('main')
  await app.evaluate(
    ({ dialog }, { paths, folder }) => {
      dialog.showOpenDialog = async (_, opts) => ({
        canceled: false,
        filePaths: opts.properties.includes('openDirectory') ? [folder] : paths
      })
    },
    { paths, folder }
  )
  const checkGroup = async (name) => {
    const group = w.locator('.toolbar:not([inert]) .music-' + name + '-group')
    const boxes = await group.evaluate((el) => Array.from(el.children, (control) => {
      const { top, bottom, left, right } = control.getBoundingClientRect()
      return { top, bottom, left, right }
    }).filter((b) => b.right > b.left))
    assert.ok(boxes.length >= 3, name + ' 操作不完整')
    for (const [i, prev] of boxes.slice(0, -1).entries()) {
      const next = boxes[i + 1]
      if (next.top >= prev.bottom) {
        assert.ok(next.top - prev.bottom >= 4, name + ' 换行后没有间距')
      } else {
        assert.ok(next.left - prev.right >= 4, name + ' 操作之间没有间距')
        assert.ok(Math.abs(next.top + next.bottom - prev.top - prev.bottom) <= 2, name + ' 操作未居中')
      }
    }
  }
  assert.deepEqual((await read()).lists.slice(2), oldLists)
  for (const old of oldLists) {
    await click(old.title)
    assert.equal(await w.locator('.library').getAttribute('data-import-list'), old.id)
    await click('添加文件夹')
    await w.locator('[data-track="旧时光"]').waitFor()
    await click('添加歌曲文件')
    await w.locator('[data-track="第2首"]').waitFor()
    const ids = (await read()).lists.find((l) => l.id === old.id).ids
    assert.deepEqual(ids.slice(0, old.ids.length), old.ids)
    assert.equal(ids.length, old.ids.length + 4)
    await checkGroup('library')
    await click('检查本地文件')
    if (old.ids.includes('missing')) await answerPrompt(w, 'warning', 'cancel')
    await w.waitForFunction(async () => {
      const tracks = (await window.light.initial()).tracks
      return Object.values(tracks).some((t) => t.title === '旧时光' && t.missing === false)
    })
  }
  await w.locator('[data-track="已移走的歌曲"] .missing-mark').waitFor()
  assert.equal((await read()).tracks.remote.missing, undefined)
  const actions = w.getByRole('button', { name: '歌单操作' })
  const runAction = async (name) => {
    await actions.click()
    await w.getByRole('menu', { name: '歌单操作' }).getByRole('menuitem', { name, exact: true }).click()
  }
  await runAction('选中失效文件')
  await w.locator('[data-track="已移走的歌曲"] .number [data-icon="apply"]').waitFor()
  assert.equal(await w.locator('.track.item .number [data-icon="apply"]').count(), 1)
  await click('取消选择')
  const exportFile = join(dir, 'playlists.json')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, exportFile)
  await send({ type: 'backup' })
  const backup = JSON.parse(readFileSync(exportFile, 'utf8'))
  for (const old of oldLists) {
    const prefix = old.kind + 'Playlist'
    const exported = backup[prefix + 's'].find((l) => l[prefix + 'Name'] === old.title)
    const songs = exported[prefix + 'MusicList']
    assert.equal(songs.length, old.ids.length + 4)
    assert.equal(songs[old.ids.indexOf('remote')].id, '12')
    assert.ok(songs.includes(paths[0]))
  }
  console.log(
    'PASS existing local and collection playlists retain IDs, import files and folders, skip remote entries in audits'
  )
  await click('新建歌单')
  await w.locator('.create input.name').waitFor()
  assert.equal(await w.locator('.create [name=kind]').count(), 0)
  assert.ok(await w.getByRole('button', { name: '保存', exact: true }).isDisabled())
  await w.locator('.dialog input.name').fill('清晨')
  await click('保存')
  await click('清晨')
  await click('管理歌单')
  await click('删除')
  await w.getByRole('dialog', { name: '移除该歌单？' }).waitFor()
  await w.keyboard.press('Escape')
  await w.locator('dialog.decision').waitFor({ state: 'detached' })
  assert.equal(await w.locator('.rename input.name').inputValue(), '清晨')
  assert.equal(await w.evaluate(() => document.activeElement.innerText), '删除')
  await w.keyboard.press('Escape')
  await w.locator('.rename.backdrop').waitFor({ state: 'detached' })
  await click('添加歌曲文件')
  await w.waitForSelector('.track.item')
  const s = await read(),
    list = s.lists.at(-1)
  assert.equal(s.lists[0].ids.length, 0)
  assert.equal(list.ids.length, 3)
  assert(s.tracks[list.ids[0]].bytes > 100000)
  assert(!s.tracks[list.ids[0]].path)
  await checkGroup('library')
  await checkGroup('sort')
  const sort = w.getByLabel('歌曲排序')
  assert.equal(await sort.locator('option').count(), 11)
  const hint = w.locator('.control-hint')
  const sortHelp = await sort.getAttribute('data-tip')
  assert.ok(sortHelp)
  await sort.hover()
  await w.waitForFunction((text) => {
    const tip = document.querySelector('.control-hint')
    return !tip.hidden && tip.textContent === text
  }, sortHelp)
  await sort.click()
  await w.locator('select:open').waitFor()
  const option = sort.locator('option').nth(1)
  await option.hover()
  // 停留超过指针提示延迟。选项事件会冒泡至选择器，不能在展开的菜单上重新显示说明。
  await w.waitForTimeout(650)
  assert.ok(await sort.evaluate((el) => el.matches(':open')))
  assert.ok(await hint.evaluate((el) => el.hidden), 'hovering an option must not show the parent select hint')
  await w.keyboard.press('Escape')
  await sort.press('Space')
  await w.locator('select:open').waitFor()
  await w.keyboard.press('ArrowDown')
  await w.waitForTimeout(260)
  assert.ok(await hint.evaluate((el) => el.hidden), 'keyboard navigation must keep the picker clear')
  await w.keyboard.press('Escape')
  await w.mouse.move(2, 2)
  await sort.hover()
  await hint.waitFor({ state: 'visible' })
  assert.equal(await hint.textContent(), sortHelp)
  console.log('PASS sorting tooltip before, during and after mouse and keyboard selection')
  await sort.selectOption('filename')
  const orderButton = (label) => w.getByRole('button', { name: label, exact: true })
  await orderButton('改为降序').locator('[data-icon="sort"]').waitFor()
  await orderButton('改为降序').click()
  await orderButton('改为升序').locator('[data-icon="sortAscending"]').waitFor()
  const visibleOrder = () => w.locator('.track.item').evaluateAll((rows) => rows.map((row) => row.dataset.track))
  assert.deepEqual(await visibleOrder(), ['第10首', '第3首', '第2首'])
  await orderButton('改为升序').click()
  const rows = w.locator('.track.item')
  await w.waitForFunction(() => document.querySelector('.track.item')?.dataset.track === '第2首')
  assert.deepEqual(await visibleOrder(), ['第2首', '第3首', '第10首'])
  await runAction('保存当前排序')
  await w.waitForFunction(() => document.querySelector('[aria-label=歌曲排序]').value === '')
  const sorted = (await read()).lists.at(-1).ids
  assert.deepEqual(sorted, [list.ids[1], list.ids[2], list.ids[0]])
  await runAction('倒序')
  await answerPrompt(w, 'playlist')
  await w.waitForFunction(() => document.querySelector('.track.item')?.dataset.track === '第10首')
  // 文字允许选择，从标题和歌手之外的起始边缘拖动。
  await rows.first().dragTo(rows.nth(2), { sourcePosition: {x:7,y:16} })
  await w.waitForFunction(() => document.querySelector('.track.item')?.dataset.track === '第3首')
  await send({ type: 'listEdit', action: 'remove', id: list.id, positions: [1], snapshot: list.ids })
  assert.equal((await read()).lists.at(-1).ids.length, 3)
  console.log('PASS playlist selection, import, sort, reverse, drag and stale edit guard')
  await rows.first().click({ button: 'right' })
  const selectAll = w.getByRole('menuitem', { name: '全选当前列表' })
  await selectAll.locator('[data-icon="selectAll"]').waitFor()
  for (const [name, icon] of [
    ['下一首播放', 'playNext'],
    ['加到点播末尾', 'requestEnd'],
    ['追加到队尾', 'append']
  ]) {
    await w.getByRole('menuitem', { name, exact: true }).locator('[data-icon="' + icon + '"]').waitFor()
  }
  await w.getByRole('menuitem', { name: '从列表移除' }).locator('[data-icon="listRemove"]').waitFor()
  await selectAll.click()
  await orderButton('反选当前列表').locator('[data-icon="invertSelection"]').waitFor()
  await orderButton('追加到队尾').locator('[data-icon="append"]').waitFor()
  await orderButton('移除').locator('[data-icon="listRemove"]').waitFor()
  await checkGroup('selection')
  await send({ type: 'settings', patch: { queuePlacement: 'insert' } })
  await orderButton('下一首播放').locator('[data-icon="playNext"]').waitFor()
  await orderButton('反选当前列表').click()
  await orderButton('反选当前列表').waitFor({ state: 'hidden' })
  await send({ type: 'settings', patch: { queuePlacement: 'append' } })
  await rows.first().click({ button: 'right' })
  const editTags = w.getByRole('menuitem', { name: '编辑文件标签' })
  await editTags.locator('[data-icon="editTags"]').waitFor()
  await editTags.click()
  const tagField = (name) => w.locator('.tag-editor').getByRole('textbox', { name, exact: true })
  const originalTitle = await tagField('标题').inputValue()
  await tagField('标题').fill('预览')
  const restoreField = w.locator('.tag-field button:has([data-icon="fieldRestore"])').first()
  await clickGlyph(w, restoreField)
  await restoreField.waitFor({ state: 'hidden' })
  assert.equal(await tagField('标题').inputValue(), originalTitle)
  await tagField('标题').fill('倾听')
  await tagField('评分').fill('300')
  assert(await w.getByRole('button', { name: '保存标签' }).isDisabled())
  await tagField('评分').fill('220')
  const setCover = async () => {
    await w.locator('.tag-editor input[type=file]').setInputFiles(resolve('resources/theme/images/default.png'))
    await w.locator('.tag-cover img').waitFor()
  }
  await setCover()
  await clickGlyph(w, w.getByRole('button', { name: '移除封面' }), 'svg')
  await w.locator('.tag-cover img').waitFor({ state: 'hidden' })
  await setCover()
  await clickGlyph(w, w.locator('.tag-editor button:has([data-icon="coverRestore"])'))
  await w.locator('.tag-editor [data-icon="coverRestore"]').waitFor({ state: 'hidden' })
  await setCover()
  if (!packaged)
    await w.screenshot({
      path: resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots', 'metadata.png')
    })
  await w.getByRole('tab', { name: '详细信息' }).click()
  await tagField('作词').fill('早安')
  await w.getByRole('tab', { name: '歌词与注释' }).click()
  await tagField('歌词').fill('[00:02.00]山与海')
  await w.getByRole('tab', { name: '文件信息' }).click()
  await w.getByText('第3首.wav', { exact: true }).waitFor()
  await click('保存标签')
  await answerPrompt(w, 'edit')
  await w.waitForSelector('.track.item[data-track=倾听]')
  const id = list.ids[2]
  const details = await w.evaluate((id) => window.light.readTags([id]), id)
  assert.equal(details.values.lyricist, '早安')
  assert.equal(details.values.rating, '220')
  assert.equal(details.values.lyrics, '[00:02.00]山与海')
  assert((await read()).tracks[id].cover)
  assert.equal(readdirSync(dir).filter((n) => n.endsWith('.bak')).length, 1)
  await send({ type: 'tags', ids: [id], patch: { rating: '999' } })
  assert.equal(readdirSync(dir).filter((n) => n.endsWith('.bak')).length, 1)
  await w.keyboard.press('Escape')
  await runAction('清空歌单')
  await answerPrompt(w, 'playlist')
  await w.waitForFunction(async () => !(await window.light.initial()).lists.at(-1).ids.length)
  assert(readFileSync(paths[2]).length > 100000)
  const exportImage = join(dir, 'saved.png')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
  }, exportImage)
  assert.equal(await send({ type: 'saveImage', src: (await read()).tracks[id].cover }), '图片已保存')
  assert.equal(readFileSync(exportImage).subarray(1, 4).toString(), 'PNG')
  assert.equal(await send({ type: 'saveImage', src: 'file:///invalid' }), '参数不正确')
  // 使用 Pixi 安装包的浏览器能力样本，保存并比对原始字节。
  for(const [ext,parser] of [['avif','Avif'],['webp','Webp']]){
    const fixture = new URL('./assets/detections/parsers/detect' + parser + '.mjs', import.meta.resolve('pixi.js'))
    const detection = readFileSync(fixture, 'utf8')
    const data=Buffer.from(detection.match(/data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/)[1],'base64')
    const name='a'.repeat(64)+'.'+ext
    writeFileSync(join(profile,'media-cache',name),data)
    const path=join(dir,'export.'+ext)
    await app.evaluate(({dialog},path)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:path})},path)
    assert.equal(await send({type:'saveImage',src:'light://cover/'+name}),'图片已保存')
    assert.deepEqual(readFileSync(path),data)
  }
  const folderAction = (action, id) => send({ type: 'catalogRoots', action, id })
  const alias = join(dir,'archive-alias')
  symlinkSync(folder,alias,process.platform==='win32'?'junction':'dir')
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, [alias,folder,folder])
  await folderAction('add')
  const roots = (await read()).catalogRoots
  assert.equal(roots.length, 1)
  assert.equal(roots[0].name,'archive')
  const cancelScan = folderAction('scan')
  await answerPrompt(w, 'settings', 'cancel')
  await cancelScan
  assert.equal((await read()).lists[0].ids.length, 0)
  for (let i = 0; i < 2; i++) {
    const rescan = folderAction('scan')
    await answerPrompt(w, 'settings')
    await answerPrompt(w, 'playlist')
    await rescan
    assert.equal((await read()).lists[0].ids.length, 1)
  }
  const offline = join(dir, 'unplugged')
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, offline)
  await folderAction('add')
  const absent = (await read()).catalogRoots.find((root) => root.name === 'unplugged')
  const missing = folderAction('scan', absent.id)
  await answerPrompt(w, 'settings')
  assert.match(await missing, /离线目录 1/)
  assert.equal((await read()).lists[0].ids.length, 1)
  mkdirSync(offline)
  wav(dir, 'unplugged/重连', 420)
  const reconnected = folderAction('scan', absent.id)
  await answerPrompt(w, 'settings')
  const recovered = await answerPrompt(w, 'playlist', 'cancel')
  assert.match(recovered.detail, /新增 1 首/)
  await reconnected
  assert.equal((await read()).lists[0].ids.length, 1)
  const unplug = folderAction('remove', absent.id)
  await answerPrompt(w, 'settings')
  await unplug
  console.log('PASS offline folder retained tracks, detected returning folder, cancelled preview')
  const forget = folderAction('remove', roots[0].id)
  await answerPrompt(w, 'settings')
  await forget
  assert.equal((await read()).catalogRoots.length, 0)
  assert.equal((await read()).lists[0].ids.length, 1)
  console.log('PASS PNG, WebP and AVIF export, untrusted URL rejection, folder alias and catalog add, duplicate, cancel, rescan and forget')
  await app.evaluate(() => {
    const original = globalThis.fetch
    globalThis.testQuotes = 0
    globalThis.fetch = (u, ...args) =>
      String(u).startsWith('https://v1.hitokoto.cn/')
        ? Promise.resolve(Response.json({ hitokoto: '测试格言' + ++globalThis.testQuotes, from: '测试' }))
        : original(u, ...args)
  })
  await send({ type: 'settings', patch: { showMotto: true, rememberLibraryPage: true } })
  await w.getByText(/测试格言1/).waitFor()
  await click('下一条格言')
  await w.getByText(/测试格言2/).waitFor()
  await send({ type: 'settings', patch: { showMotto: false } })
  assert.equal(await send({ type: 'motto' }), '')
  await click('旧日清单')
  await w.waitForFunction(async () => (await window.light.initial()).navigation?.page === 'old-local')
  await w.reload()
  await w.locator('[data-import-list="old-local"]').first().waitFor()
  await w.locator('.sidebar-motto').waitFor({ state: 'detached' })
  console.log('PASS opt-in quotes, disable, semantic playlist route after reload')
  assert.deepEqual(errors, [])
  console.log('PASS native file backup, all tag panels, cover, input validation and safe playlist clearing')
} finally {
  await app.close()
}
