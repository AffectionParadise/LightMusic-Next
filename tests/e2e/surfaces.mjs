import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import assert from 'node:assert/strict'
import { checkGlass, checkGlassThumb } from './bar-glass.mjs'
import { readFileSync } from 'node:fs'

export async function testSurfaces({ app, w, send, read, snap, click }) {
  const $ = (s) => w.locator(s)
  const wait = (ms) => w.waitForTimeout(ms)
  const resize = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
    await wait(420)
  }
  const settings = (patch) => send({ type: 'settings', patch })
  const dock = $('.playback-bar')
  const settle = async (mode) => {
    await $('footer[data-mode="' + mode + '"]:not([data-moving])').waitFor()
    await wait(150)
    if (mode === 'compact') {
      assert.equal(await dock.locator('.dock-card,.right,.rate-button,.volume,.cover-trigger,.bar-tools').count(), 0)
      assert.ok(await dock.locator('.progress input').isVisible())
      await click('播放选项')
      await $('.folia-tools .dialog').waitFor()
      await wait(220)
    }
    assert.equal(await $('.dock-card .openSong').isVisible(), mode !== 'sidebar')
    assert.equal(await $('.now-actions').count(), 1)
    const card = mode === 'sidebar' ? $('.album-meta') : $('.dock-card')
    assert.equal(await card.locator('.track-download,.track-comments').count(), 0)
    assert.ok(await card.locator('.track-more').isVisible())
    assert.ok(
      await card.evaluate((el) => {
        const title = el.querySelector('.song').getBoundingClientRect()
        const actions = el.querySelector('.now-actions').getBoundingClientRect()
        return (
          title.width >= 48 &&
          title.right <= actions.left &&
          actions.right <= el.getBoundingClientRect().right + 1
        )
      })
    )
    assert.ok(await (mode === 'compact' ? $('.folia-tools') : dock).locator('.cover-trigger').isVisible())
    if (mode === 'compact') {
      assert.ok((await dock.boundingBox()).height <= 60)
      assert.ok(
        await dock
          .locator('.btn')
          .evaluateAll((buttons) => buttons.every((b) => b.offsetWidth === b.offsetHeight))
      )
      assert.equal(await dock.locator('.rate-button').count(), 0)
      await w.keyboard.press('Escape')
      await $('.folia-tools').waitFor({ state: 'hidden' })
      assert.ok(await $('.folia-launch').evaluate((button) => document.activeElement === button))
    }
    const bad = await dock.evaluate((bar) => {
      const r = bar.getBoundingClientRect()
      const grip = bar.querySelector(':scope > .playback-grip')
      if (!!grip !== (bar.dataset.mode !== 'sidebar')) return ['unexpected drag handle state']
      return [...bar.querySelectorAll('button, input')]
        .filter((el) => {
          const b = el.getBoundingClientRect()
          let topEdge = r.top
          if (el.matches('.playback-bar > .playback-grip')) {
            // 拖柄沿上沿跨内外两侧。核对圆角、声明的偏移和两侧命中，避免裁剪后只剩半个热区。
            const style = getComputedStyle(el)
            topEdge += parseFloat(style.insetBlockStart)
            const x = r.left + r.width / 2
            if (
              style.borderTopLeftRadius !== style.getPropertyValue('--compact-radius').trim() ||
              !Number.isFinite(topEdge) || Math.abs(b.top - topEdge) > 1 || b.top < 0 ||
              b.top >= r.top || b.bottom <= r.top || Math.abs(b.left + b.width / 2 - x) > 1 ||
              [r.top - 2, r.top + 2].some(y => document.elementFromPoint(x, y) !== el)
            ) return true
          }
          // 拖柄跨越上边缘。单独检查其预留条带与实际命中区，避免和栏内控件混淆。
          if (el === grip) {
            const top = r.top - (bar.closest('main.full') ? 9 : 4)
            const x = r.left + r.width / 2
            return (
              b.left < r.left || b.right > r.right || b.top < 0 || b.bottom > r.bottom ||
              Math.abs(b.top - top) > 1 || b.bottom <= r.top ||
              Math.abs(b.left + b.width / 2 - x) > 1 ||
              document.elementFromPoint(x, b.top + b.height / 2) !== el
            )
          }
          return (
            b.width && (b.x < r.x - 1 || b.right > r.right + 1 || b.y < topEdge - 1 || b.bottom > r.bottom + 1)
          )
        })
        .map((el) => el.getAttribute('aria-label'))
    })
    assert.deepEqual(bad, [])
  }
  await settle('full')
  const frame = () =>
    $('main > .ambient').evaluate((el) => {
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(el, 0, 0, 30, 20)
      return Array.from(ctx.getImageData(0, 0, 30, 20).data)
    })
  const first = await frame()
  await wait(1200)
  const next = await frame()
  const delta = first.reduce((n, x, i) => n + Math.abs(x - next[i]), 0) / 1800
  console.log('Average fluid frame change in 1.2 seconds', delta)
  assert.ok(delta > 1)
  assert.match(await $('.bar-glass').evaluate((el) => getComputedStyle(el).backdropFilter), /blur/)
  const seek = await $('.progress input').elementHandle()
  const glass = $('.bar-glass')
  const finish = async (value) => {
    await $('.bar-glass[data-finish="' + value + '"]').waitFor()
    assert.equal((await read()).prefs.barStyle, value)
  }
  await finish('frosted')
  await click('设置')
  const search = w.getByRole('textbox', { name: '搜索设置' })
  await search.fill('卡片背景材质')
  await search.press('Enter')
  const cards = w.getByRole('radiogroup', { name: '卡片背景材质' })
  const samples = cards.locator('.card-swatch')
  await cards.scrollIntoViewIfNeeded()
  const classic = cards.getByRole('radio', { name: '经典', exact: true })
  assert.ok(await classic.isChecked())
  assert.equal(await cards.getByRole('radio').count(), 5)
  assert.equal(await samples.evaluateAll(nodes => new Set(nodes.map(el => {
    const css = getComputedStyle(el)
    return css.backgroundImage + ' ' + css.backgroundColor
  })).size), 5)
  // 独立于新主题变量，对照原始渲染。
  const checkClassic = async () => {
    const [actual, original] = await cards.evaluate(el => {
      const panel = el.closest('.pref-card')
      const probe = document.createElement('i')
      probe.hidden = true
      probe.style.background = 'color-mix(in srgb, var(--hover) 63%, transparent)'
      probe.style.boxShadow = 'inset 0 1px 0 #ffffff08, 0 5px 14px #07101c05'
      panel.append(probe)
      const paint = [panel, probe].map(node => {
        const { backgroundColor, backgroundImage, boxShadow, backdropFilter } = getComputedStyle(node)
        return { backgroundColor, backgroundImage, boxShadow, backdropFilter }
      })
      probe.remove()
      return paint
    })
    assert.deepEqual(actual, original)
  }
  await checkClassic()
  const cardLiquid = cards.getByRole('radio', { name: '液态玻璃' })
  await cardLiquid.click()
  await $('main[data-card-material="liquid"]').waitFor()
  assert.ok(await cardLiquid.isChecked())
  await cardLiquid.press('ArrowRight')
  await $('main[data-card-material="aurora"]').waitFor()
  assert.equal((await read()).prefs.cardMaterial, 'aurora')
  assert.ok(await cards.getByRole('radio', { name: '极光渐变' }).isChecked())
  const tint = $('[data-pref="cardTint"]')
  await tint.getByRole('button', { name: '浓郁', exact: true }).click()
  await $('main[data-card-tint="2"]').waitFor()
  await cards.getByRole('radio', { name: '纯色' }).click()
  await tint.waitFor({ state: 'hidden' })
  assert.equal((await read()).prefs.barGlass, 1)
  await finish('frosted')
  await cards.getByRole('radio', { name: '磨砂玻璃' }).click()
  await $('main[data-card-material="frosted"]').waitFor()
  await tint.getByRole('button', { name: '浓郁', pressed: true }).waitFor()
  await tint.getByRole('button', { name: '均衡', exact: true }).click()
  await $('main[data-card-tint="1"]').waitFor()
  await classic.click()
  await $('main[data-card-material="classic"]').waitFor()
  await checkClassic()
  await w.mouse.move(12, 20)
  await tint.evaluate(async el => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished))
    el.closest('.pref-card').querySelector('[data-pref="cardMaterial"]')
      .scrollIntoView({ block: 'start', behavior: 'instant' })
  })
  await snap('card-materials')
  await search.fill('液态玻璃')
  await search.press('Enter')
  const choices = w.getByRole('radiogroup', { name: '播放底栏背景' })
  assert.equal(await choices.getByRole('radio').count(), 4)
  assert.equal(await choices.getByRole('radio', { name: '经典' }).count(), 0)
  const liquid = choices.getByRole('radio', { name: '液态玻璃' })
  // 此受控输入由主进程状态更新确认。待相应表面样式绘出后再查单选框。
  const chooseFinish = async (radio, value) => {
    await radio.click()
    await finish(value)
    assert.ok(await radio.isChecked())
  }
  await chooseFinish(liquid, 'liquid')
  await $('.bar-glass[data-lens]').waitFor()
  assert.match(await glass.evaluate((el) => getComputedStyle(el).backdropFilter), /bar-rim/)
  assert.ok(await choices.locator('.bar-thumbnail').evaluateAll((items) =>
    items.length === 4 && items.every((el) => el.offsetWidth > 64 && el.offsetHeight > 42)))
  await snap('bar-previews')
  await liquid.press('ArrowRight')
  await finish('aurora')
  assert.match(await glass.evaluate((el) => getComputedStyle(el).backgroundImage), /radial-gradient/)
  await chooseFinish(choices.getByRole('radio', { name: '纯色' }), 'solid')
  assert.equal(await glass.evaluate((el) => getComputedStyle(el).backdropFilter), 'none')
  await $('[data-pref="barGlass"]').waitFor({ state: 'hidden' })
  await chooseFinish(liquid, 'liquid')
  await w.keyboard.press('Escape')
  await choices.waitFor({ state: 'hidden' })
  await finish('liquid')
  await settings({ powerSave: true })
  await w.waitForFunction(() => !document.querySelector('.bar-glass svg'))
  await settings({ powerSave: false })
  await $('.bar-glass[data-lens]').waitFor()
  await checkGlass({ app, w, settings, snap })
  await snap('bar-liquid')
  const { language, appearanceMode } = (await read()).prefs
  await resize(690, 490)
  await settings({ language: 'en', appearanceMode: 'light' })
  await $('main.light').waitFor()
  await wait(250)
  await snap('bar-light')
  await checkGlassThumb({ app, w, settings, snap }, 'volume')
  await click('Settings')
  const find = w.getByRole('textbox', { name: 'Search settings' })
  await find.fill('Liquid glass')
  await find.press('Enter')
  const group = w.getByRole('radiogroup', { name: 'Player bar background' })
  await group.scrollIntoViewIfNeeded()
  assert.equal(await group.getByRole('radio', { name: 'Liquid glass' }).isChecked(), true)
  assert.ok(await group.evaluate((el) => el.clientWidth >= el.scrollWidth))
  await snap('bar-small')
  const finishes = w.getByRole('radiogroup', { name: 'Card material' })
  await finishes.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  assert.ok(await finishes.getByRole('radio', { name: 'Classic' }).isChecked())
  assert.ok(await finishes.locator('label').evaluateAll(nodes =>
    nodes.every(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)))
  assert.ok(await finishes.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.equal((await read()).prefs.cardTint, 1)
  await snap('card-materials-small')
  await w.keyboard.press('Escape')
  await group.waitFor({ state: 'hidden' })
  await settings({ language, appearanceMode })
  await resize(1190, 770)
  await click('打开播放页')
  await settle('sidebar')
  assert.equal(await glass.evaluate((el) => getComputedStyle(el).opacity), '0')
  await snap('sidebar')
  const slot = await $('.bar-slot').boundingBox(),
    side = await dock.boundingBox()
  assert.ok(Math.abs(slot.x - side.x) < 1 && Math.abs(slot.y - side.y) < 1)
  assert.equal(await seek.evaluate((el) => el === document.querySelector('.progress input')), true)
  await settings({ style: 'sonnet' })
  await w.frameLocator('iframe.folia').locator('canvas').first().waitFor({ timeout: 15000 })
  assert.equal(await $('iframe.folia').getAttribute('src'), 'light://folia/index.html?frame=0')
  assert.equal(
    await w
      .frameLocator('iframe.folia')
      .locator('body')
      .evaluate(() => typeof window.light),
    'undefined'
  )
  await settle('compact')
  await $('.bar-glass[data-lens]').waitFor()
  await w.waitForFunction(() => {
    const surface = document.querySelector('.bar-glass')
    const map = surface?.querySelector('feImage')
    return map && Number(map.getAttribute('height')) === surface.offsetHeight &&
      Number(map.getAttribute('width')) === surface.offsetWidth
  })
  await snap('bar-liquid-compact')
  await settings({ barStyle: 'frosted' })
  await finish('frosted')
  assert.ok(
    await $('iframe.folia').evaluate((el) => {
      const b = el.getBoundingClientRect()
      return !b.x && !b.y && b.width === innerWidth && b.height === innerHeight
    })
  )
  await wait(1100)
  await snap('folia')
  await settings({ showSheetButton: true, showSeekButtons: true })
  await resize(844, 520)
  await settle('compact')
  await snap('folia-tools')
  await resize(690, 490)
  await settle('compact')
  await snap('folia-small')
  await click('播放选项')
  await wait(240)
  await snap('folia-panel')
  await $('.dock-card .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await $('.folia-actions .rate-button').press('ArrowDown')
  await w.getByRole('menuitemradio', { name: '1.25×' }).click()
  assert.equal((await read()).prefs.speed, 1.25)
  await settings({ speed: 1 })
  await click('选歌')
  await $('.wall-search input').waitFor()
  await click('选歌')
  await settle('compact')
  await click('播放选项')
  const panelSlider = $('.folia-tools .volume input[type="range"]')
  await $('.folia-tools .volume').hover()
  await panelSlider.waitFor()
  assert.ok((await panelSlider.boundingBox()).width >= 90)
  await panelSlider.press('Escape')
  await $('.folia-tools').waitFor({ state: 'hidden' })
  await w.mouse.move(10, 10)
  await settings({ style: 'normal' })
  await settle('full')
  await snap('stack')
  await $('.dock-card .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await resize(761, 520)
  await settle('full')
  await resize(875, 590)
  await settle('sidebar')
  await snap('sidebar-tools')
  const slider = $('footer .volume input[type="range"]')
  const before = await slider.boundingBox()
  await $('footer .volume').hover()
  assert.deepEqual(await slider.boundingBox(), before)
  await w.mouse.move(10, 10)
  await settings({ showSheetButton: false, showSeekButtons: false })
  await resize(1190, 770)
  await settle('sidebar')
  await click('返回')
  await settle('full')
  await click('打开播放页')
  await $('footer[data-mode="sidebar"][data-moving]').waitFor()
  await click('返回')
  await settle('full')
  assert.equal(await seek.evaluate((el) => el === document.querySelector('.progress input')), true)
  await resize(981, 640)
  await settle('full')
  await resize(1190, 770)
  console.log('PASS full-window Folia, floating dock bounds, sidebar alignment and shared controls')
  const images = [
    'abstractLandscape',
    'day',
    'autumn',
    'night',
    'pinkParadise',
    'brook',
    'deepSea',
    'spring',
    'coniferousForest',
    'luming'
  ].map((name) => readFileSync('resources/theme/images/' + name + '.jpg').toString('base64'))
  await app.evaluate((_, covers) => {
    const names = [
      '流行新声',
      '云端漫游',
      '独立音乐榜',
      '午夜电台',
      '微风和弦',
      '山海之间',
      '蓝调时分',
      '飞行日记',
      '遇见春天',
      '晴朗午后'
    ]
    const songs = names.map((name, i) => ({
      name,
      id: 500 + i,
      artists:
        i === 1
          ? [{ name: '试音乐队' }]
          : i === 2
            ? [
                { name: '试音乐队', id: 42 },
                { name: '冬青', id: 44 },
                { name: '夏至', id: 43 }
              ]
            : [
                { name: '试音乐队', id: 42 },
                { name: '夏至', id: 43 }
              ],
      album: { name: '星空来信', id: 88 },
      duration: 180000
    }))
    globalThis.fetch = async (input, init) => {
      const u = new URL(String(input))
      if (u.hostname === 'p1.music.126.net')
        return new Response(
          Buffer.from(covers[Number(u.pathname.slice(1, -4)) % covers.length], 'base64'),
          { headers: { 'content-type': 'image/jpeg' } }
        )
      const fixtures = {
        '/api/v1/music/albums': { items: [{ slug: 'test-album', title: '录音室合辑', artist: '试音乐队' }] },
        '/api/v1/music/albums/test-album': { tracks: [{ id: 719, title: '录音室序曲' }] },
        '/api/toplist': {
          list: Array.from({ length: 18 }, (_, i) => ({
            id: i + 1,
            name: names[i % 10],
            updateFrequency: '每日更新',
            tracks: [{ first: '隐藏歌一' }, { first: '隐藏歌二' }, { first: '隐藏歌三' }],
            coverImgUrl: 'https://p1.music.126.net/' + i + '.jpg'
          }))
        },
        '/api/discovery/new/songs': { data: songs },
        '/api/v6/playlist/detail': { playlist: { id: u.searchParams.get('id'), tracks: songs } },
        '/api/v3/song/detail': { songs },
        '/api/search/chart/detail': { data: { itemList: names.map((searchWord) => ({ searchWord })) } },
        '/eapi/cloudsearch/pc': { result: { songs, artists: [{ name: '试音乐队', id: 42 }] } },
        '/api/v1/artist/songs': {
          songs: u.searchParams.get('id') === '43' ? [{ id: 333, name: '夏至独唱' }] : songs
        },
        '/api/v1/album/88': { songs: [{ id: 444, name: '专辑序曲' }] },
        '/api/search/voice/get': {
          data: {
            totalCount: 1,
            resources: [
              {
                baseInfo: {
                  id: 707,
                  name: new URLSearchParams(String(init?.body)).get('keyword') + '访谈',
                  mainSong: { id: 567, duration: 120000 },
                  dj: { userId: 702, nickname: '夜话主播' },
                  radio: { id: 703, name: '音乐晚间谈' }
                }
              }
            ]
          }
        },
        '/weapi/dj/program/byradio': {
          programs: [{ id: 708, mainSong: { id: 568, name: '晚间谈第二期' } }]
        },
        '/api/playlist/catalogue': { sub: [{ name: '民谣' }] }
      }
      // 榜单入口先请求详细列表，再走旧版回退。
      const fixture = u.pathname === '/api/toplist/detail' ? fixtures['/api/toplist'] : fixtures[u.pathname]
      return fixture
        ? Response.json({ code: 200, ...fixture })
        : new Response(null, { status: 404 })
    }
  }, images)
  await settings({ suggest: true, hotSearch: true, scratchHandle: 'slim' })
  const handle = $('.scratch-handle.slim')
  const handleExit = await watchHover(handle, { properties: ['translate', 'backgroundColor'] })
  await handle.click()
  await dismissMenu(w)
  await handleExit()
  await click('搜索')
  await $('.station').selectOption('NC')
  const input = $('.search-field input')
  await input.fill('试音乐队')
  const submit = $('.lookup-field .search-submit')
  const submitExit = await watchHover(submit)
  await submit.click()
  await $('[data-track]').first().waitFor()
  await submitExit()
  await wait(320)
  await snap('song-results')
  const history = $('.lookup-history')
  await history.press('ArrowDown')
  await $('.lookup-recent .lookup-chip button:first-child:focus').waitFor()
  assert.equal(await $('.lookup-recent .lookup-chip button:first-child').first().innerText(), '试音乐队')
  assert.ok(await $('.lookup-recent').evaluate(el =>
    el.getBoundingClientRect().top >= document.querySelector('.lookup-field').getBoundingClientRect().bottom &&
    el.getBoundingClientRect().right <= document.querySelector('.search-page').getBoundingClientRect().right))
  await $('.lookup-recent').evaluate(panel => Promise.all(panel.getAnimations().map(anim => anim.finished)))
  await snap('search-history')
  const recentKeyword = $('.lookup-recent .lookup-keyword').first()
  const keywordExit = await watchHover(recentKeyword, { part: 'svg', properties: ['transform', 'color'] })
  await recentKeyword.press('Shift+F10')
  await w.getByRole('menuitem', { name: '删除这条记录' }).waitFor()
  await w.getByRole('menuitem', { name: '搜索', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  assert.ok(await recentKeyword.evaluate(el => el === document.activeElement))
  await keywordExit()
  assert.equal(await $('.popup-menu').count(), 0)
  await w.keyboard.press('Escape')
  assert.ok(await history.evaluate(el=>el===document.activeElement))
  const current = (await read()).current
  const list = $('.search-page .scroll:has(.track.item)')
  await list.evaluate((el) => {
    el.scrollTop = 158
  })
  // 等待搜索页头收缩完成。移动过程中 Playwright 可能在 pointerdown 前再次滚动署名至可见位置。
  await $('.search-page[data-condensed]').waitFor()
  await w.waitForFunction(() =>
    !document.querySelector('.lookup-field').getAnimations().some((a) => a.playState === 'running')
  )
  const offset = await list.evaluate((el) => el.scrollTop)
  assert.ok(offset > 0)
  const artistLink = $('[data-row="4"]').locator('[data-tip*="查看歌手 · 夏至"]')
  const linkStyle = { properties: ['textDecorationLine'] }
  const artistExit = await watchHover(artistLink, linkStyle)
  await artistLink.click()
  await $('.resource-song').getByText('夏至独唱').waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await list.waitFor()
  await wait(220)
  assert.equal(await list.evaluate((el) => el.scrollTop), offset)
  await artistExit()
  const albumLink = $('[data-row="4"]').locator('[data-tip*="查看专辑 · 星空来信"]')
  const albumExit = await watchHover(albumLink, linkStyle)
  await albumLink.press('Enter')
  await $('.resource-song').getByText('专辑序曲').waitFor()
  await click('返回')
  await list.waitFor()
  await albumExit()
  await $('[data-row="1"]').locator('[data-tip*="搜索歌手 · 试音乐队"]').click()
  await $('.tile').getByText('试音乐队').waitFor()
  await click('返回')
  assert.equal((await read()).current, current)
  assert.equal(await $('.track.selected').count(), 0)
  const modes = $('.lookup-tabs').getByRole('button')
  const tabExit = await watchHover(modes.filter({ hasText: '节目' }))
  await modes.filter({ hasText: '节目' }).click()
  await $('.resource-song').getByText('试音乐队访谈').waitFor()
  assert.equal(await $('.station').inputValue(), 'NC')
  assert.equal(await input.inputValue(), '试音乐队')
  assert.equal(await w.getByLabel('搜索类型').inputValue(), 'programSearch')
  assert.deepEqual((await read()).catalogSearches.programSearch, ['试音乐队'])
  await wait(250)
  await snap('program-results')
  await w.locator('[data-tip*="查看电台 · 音乐晚间谈"]').click()
  await $('.resource-song').getByText('晚间谈第二期').waitFor()
  await click('返回')
  await modes.filter({ hasText: '歌曲' }).click()
  await list.waitFor()
  await tabExit()
  await resize(690, 490)
  await snap('song-results-small')
  const pair = $('[data-row="0"] .artists .credit')
  assert.equal(await pair.count(), 2)
  assert.equal(
    await pair.evaluateAll((buttons) => buttons.every((b) => b.scrollWidth <= b.clientWidth)),
    true
  )
  await $('[data-row="2"] .more-credits').click()
  await $('.popup-menu').locator('[data-tip*="查看歌手 · 夏至"]').click()
  await $('.resource-song').getByText('夏至独唱').waitFor()
  await click('返回')
  await list.evaluate((el) => {
    el.scrollTop = 0
  })
  await $('[data-row="0"]').locator('[data-tip*="查看专辑 · 星空来信"]').click()
  await $('.resource-song').getByText('专辑序曲').waitFor()
  await click('返回')
  await modes.filter({ hasText: '节目' }).click()
  await $('.resource-song').getByText('试音乐队访谈').waitFor()
  await wait(300)
  await snap('program-results-small')
  await $('.station').selectOption('ALL')
  await $('.discoveryTitle select.partial').waitFor()
  await $('.discoveryTitle .page-filter button[aria-expanded]').click()
  await wait(300)
  await snap('program-filter-small')
  assert.ok(
    await $('.discoveryTitle').evaluate((el) => {
      const retry = el.querySelector('.lookup-retry')
      const filter = el.querySelector('.page-filter')
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        retry.scrollWidth <= retry.clientWidth + 1 &&
        (retry.getBoundingClientRect().right + 4 <= filter.getBoundingClientRect().left ||
          retry.getBoundingClientRect().bottom + 4 <= filter.getBoundingClientRect().top)
      )
    })
  )
  await $('.station').selectOption('NC')
  await $('.resource-song').getByText('试音乐队访谈').waitFor()
  await modes.filter({ hasText: '歌曲' }).click()
  await list.waitFor()
  await resize(1190, 770)
  await $('.station').selectOption('LZ')
  await w.locator('[data-tip*="查看专辑 · 录音室合辑"]').click()
  await $('.resource-song').getByText('录音室序曲').waitFor()
  await click('返回')
  await click('清除输入')
  assert.equal(await $('.station option[value="XM"]').count(), 0)
  await modes.filter({ hasText: '节目' }).click()
  await $('.station').selectOption('XM')
  assert.equal(await w.getByLabel('搜索类型').inputValue(), 'programSearch')
  assert.equal(await $('.station').inputValue(), 'XM')
  await $('.station').selectOption('NC')
  await modes.filter({ hasText: '歌曲' }).click()
  // 歌曲各自记录来源，热搜样本属于网易云。
  assert.equal(await $('.station').inputValue(), 'LZ')
  await $('.station').selectOption('NC')
  await $('.trending-terms button').first().waitFor()
  await wait(250)
  await snap('search')
  const trend = $('.trending-terms button').first()
  const trendExit = await watchHover(trend, { part: 'svg', properties: ['opacity'] })
  await trend.click({ button: 'right' })
  await dismissMenu(w)
  await trendExit()
  await w.getByLabel('搜索类型').selectOption('artist')
  await input.fill('试音乐队')
  await input.press('Enter')
  await $('.tile > button').first().click()
  await $('.resource-song').first().waitFor()
  await click('返回')
  await $('.tile').first().waitFor()
  await click('推荐')
  assert.equal(await $('.search-field').count(), 0)
  await $('.chart-feature').first().waitFor()
  const chartCard = $('.chart-feature').first()
  assert.doesNotMatch(await chartCard.locator('small').innerText(), /隐藏歌[一二三]/)
  assert.ok(
    await chartCard.evaluate((card) => {
      const cover = card.querySelector('img')?.getBoundingClientRect()
      if (!cover || !cover.width) return false
      return [...card.querySelectorAll('strong, small, .chart-preview-link')]
        .map((el) => el.getBoundingClientRect())
        .every((text) => text.right <= cover.left + 1)
    })
  )
  await wait(700)
  await snap('discover')
  const sourcePicker = w.getByLabel('推荐音源', { exact: true })
  await sourcePicker.click()
  await wait(240)
  await snap('recommend-sources')
  assert.ok(
    await sourcePicker.evaluate((el) =>
      [...el.options].every((option) => {
        const icon = getComputedStyle(option, '::before')
        return icon.backgroundImage !== 'none' || icon.maskImage !== 'none'
      })
    )
  )
  await w.keyboard.press('Escape')
  await $('.chart-feature > button').first().click()
  await $('.resource-song').first().waitFor()
  // 实体详情隐藏推荐标签，先返回榜单列表。
  await click('返回')
  await click('新歌')
  await $('.choice-item[aria-current="page"]').filter({ hasText: '新歌' }).waitFor()
  await $('.resource-song').first().waitFor()
  await click('榜单')
  await $('.chart-feature > button').first().click()
  await $('.resource-song').first().waitFor()
  await click('返回')
  await $('.chart-feature').first().waitFor()
  await click('新碟')
  await $('.discoveryTitle').getByText('重试').waitFor({ timeout: 4000 })
  assert.equal(await $('.chart-feature').count(), 0)
  await click('榜单')
  await $('.chart-feature').first().waitFor()
  await click('更多分类')
  const categoryMenu = w.getByRole('menu', { name: '更多分类' })
  await categoryMenu.waitFor()
  const categories = w.locator('.recommendation-choices button.choice-item').filter({ hasText: /^分类$/ })
  if (await categories.isVisible()) {
    await w.keyboard.press('Escape')
    await categories.click()
  } else await categoryMenu.getByRole('menuitemradio', { name: '分类', exact: true }).click()
  await $('.tiles .pill').getByText('民谣').waitFor()
  await click('榜单')
  await $('.chart-feature').first().waitFor()
  // 即使桌面开启减少动效，本节也要检查实际过渡事件。
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ reduce: false })
  await w.locator('main:not(.reduce) .page-filter').waitFor()
  const filter = $('.page-filter input')
  await filter.evaluate((el) => {
    window.filterTransitions = []
    el.addEventListener('transitionend', (e) => {
      if (e.propertyName === 'width') window.filterTransitions.push(el.clientWidth)
    })
  })
  await w.keyboard.press('Control+f')
  await w.waitForFunction(() => window.filterTransitions[0] >= 100)
  await $('.page-filter input').fill('电台')
  assert.equal(await $('.tile').count(), 2)
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => window.filterTransitions.at(-1) === 0)
  await click('页内筛选')
  await wait(330)
  await snap('recommend-filter')
  await click('页内筛选')
  await wait(280)
  assert.equal(await filter.isDisabled(), true)
  await settings({ theme: 'day', reduce: true, followOS: false })
  await resize(690, 490)
  await settle('full')
  const selected = await $('aside .nav.selected').boundingBox()
  assert.ok(selected.y + selected.height <= (await dock.boundingBox()).y)
  await snap('discover-small')
  await click('页内筛选')
  await wait(100)
  assert.ok(
    await filter.evaluate((el) => {
      const css = getComputedStyle(el)
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = css.font
      const needed = ctx.measureText(el.placeholder).width + parseFloat(css.paddingRight)
      const heading = el.closest('.explore-heading')
      return el.clientWidth >= needed && heading.scrollWidth <= heading.clientWidth
    })
  )
  await snap('recommend-filter-small')
  await w.keyboard.press('Escape')
  await click('搜索')
  assert.equal(await input.inputValue(), '试音乐队')
  await click('清除输入')
  assert.equal(await $('.lookup-term').innerText(), '试音乐队')
  await modes.filter({ hasText: '歌曲' }).click()
  await $('.trending-terms button').first().waitFor()
  await snap('search-small')

  const longTerm = '直到世界尽头 • Live at the Symphony Hall 2025 特别演出现场版'
  const keywords = [
    '晴天',
    '周杰伦',
    longTerm,
    'City of Stars',
    '那艺娜',
    '夜に駆ける',
    '孙燕姿',
    '孤勇者',
    '晚风',
    '爱'
  ]
  await w.evaluate(async (terms) => {
    for (const term of terms.reverse()) await window.light.search(term, 'NC', 1)
  }, keywords)
  const chips = $('.history-chips')
  const keyword = (name) => chips.getByRole('button', { name, exact: true })
  const remove = (term) => keyword('删除搜索记录 ' + term)
  const checkHistoryLayout = async () => {
    assert.ok(await chips.evaluate((list) => list.scrollWidth <= list.clientWidth))
    // 即使 scrollWidth 合适，字形仍可能超出前进宽度。
    assert.ok(
      await keyword('那艺娜').locator('span').evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const text = range.getBoundingClientRect()
        const clip = el.getBoundingClientRect()
        return text.left - clip.left >= 1 && clip.right - text.right >= 1
      }),
      'Short history keywords need room for the outer strokes of the first and last characters'
    )
    assert.ok(
      await chips.locator('.lookup-chip').evaluateAll((rows) =>
        rows.every((row) => {
          const [label, close] = row.querySelectorAll('button')
          const bounds = row.getBoundingClientRect()
          const text = label.getBoundingClientRect()
          const rect = close.getBoundingClientRect()
          return (
            text.right <= rect.left &&
            rect.width >= 32 &&
            rect.height >= 32 &&
            text.left > bounds.left && rect.right < bounds.right &&
            [text, rect].every(box => box.top > bounds.top && box.bottom < bounds.bottom)
          )
        })
      )
    )
    assert.ok(
      await keyword(longTerm)
        .locator('span')
        .evaluate(
          (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'
        )
    )
    assert.equal(await keyword(longTerm).getAttribute('data-tip'), longTerm)
  }
  await keyword('晴天').waitFor()
  assert.ok(await chips.evaluate((el) => el.scrollHeight > el.clientHeight))
  await checkHistoryLayout()
  // 打开溢出行可能触发滚动，进而取消待显示的提示。
  await keyword(longTerm).scrollIntoViewIfNeeded()
  await w.mouse.move(12, 10)
  await w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await keyword(longTerm).hover()
  await $('.control-hint').filter({ hasText: longTerm }).waitFor()
  await keyword('周杰伦').hover()
  await snap('history-small')
  await remove('爱').click()
  await keyword('爱').waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), '')
  await settings({ theme: 'default', reduce: false })
  await resize(1190, 770)
  await chips.evaluate((el) => {
    el.scrollTop = 0
  })
  await checkHistoryLayout()
  await w.mouse.move(12, 10)
  await snap('history-wide')
  await keyword('周杰伦').click()
  await list.waitFor()
  assert.equal(await input.inputValue(), '周杰伦')
  await history.press('ArrowDown')
  await $('.lookup-recent .lookup-keyword:focus').waitFor()
  await checkHistoryLayout()
  assert.ok(
    await chips.evaluate((list) => {
      const gap = parseFloat(getComputedStyle(list).rowGap)
      return (list.clientHeight + gap) % (list.firstElementChild.offsetHeight + gap) === 0
    })
  )
  const removeExit = await watchHover(remove(longTerm))
  await remove('晴天').hover()
  await wait(200)
  await snap('history-popover')
  await remove('晴天').click()
  await keyword('晴天').waitFor({ state: 'detached' })
  assert.ok(await remove(longTerm).evaluate((el) => el === document.activeElement))
  await removeExit()
  await w.keyboard.press('ArrowDown')
  assert.ok(await keyword('City of Stars').evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  assert.equal(await input.inputValue(), '周杰伦')
  assert.deepEqual((await read()).catalogSearches.programSearch, ['试音乐队'])
  await settings({ theme: 'day', reduce: true })
  assert.equal((await read()).prefs.reduce, true)
  console.log(
    'PASS dedicated song and artist searches, suggestions, chart drilldown, history, filters and category overflow'
  )
}
