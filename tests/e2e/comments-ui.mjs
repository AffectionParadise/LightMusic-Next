import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import { _electron as electron } from 'playwright'
import { dragAndCopy } from '../helpers/select-text.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import { resolve, join } from 'node:path'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/comments')
mkdirSync(shots, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), '轻音 评论翻页 '))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(9500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const snap = async (name) => {
    await w.mouse.move(32, 34)
    await w.waitForTimeout(320)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  const images = [
    'abstractLandscape',
    'autumn',
    'brook',
    'spring',
    'night',
    'deepSea',
    'pinkParadise',
    'day',
    'coniferousForest',
    'luming'
  ].map((name) => readFileSync('resources/theme/images/' + name + '.jpg').toString('base64'))
  await app.evaluate((_, images) => {
    const image = (i) => 'https://p1.music.126.net/' + i + '.jpg'
    const videos = [
      '晚风来信',
      '秋日回声',
      '山涧',
      '再见，春天',
      '星河入梦',
      '潮汐',
      '云的另一边',
      '明天见',
      '在路上',
      '山海之间'
    ].map((name, i) => ({
      id: 5001 + i,
      name,
      artistName: ['山川乐队', '夏日研究所', '北屿', '一棵树', '林间来信'][i % 5],
      duration: 163000 + 17000 * i,
      cover: image(i)
    }))
    // 第二页游标重复返回同一批评论，应保持标识稳定。
    let postedAt
    globalThis.fetch = async (url, init) => {
      const u = new URL(url)
      if (
        u.hostname === 'thirdqq.qlogo.cn' &&
        u.pathname === '/g' &&
        u.searchParams.get('k') === 'avatar-key'
      ) {
        if (u.searchParams.get('s') === '640') {
          globalThis.hdChecked = true
          return new Response(null, { status: 404 })
        }
        return new Response(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'), {
          headers: { 'content-type': 'image/gif' }
        })
      }
      if (u.hostname === 'p1.music.126.net' && u.pathname === '/83.jpg') {
        globalThis.replyHd = true
        return new Response(Buffer.from(images[3], 'base64'), { headers: { 'content-type': 'image/jpeg' } })
      }
      if (u.hostname === 'p1.music.126.net' && u.pathname === '/99.jpg')
        return new Response(null, { status: 404 })
      if (u.hostname === 'p1.music.126.net')
        return new Response(Buffer.from(images[Number(u.pathname.slice(1, -4))], 'base64'), {
          headers: { 'content-type': 'image/jpeg' }
        })
      const ok = (data) => Response.json({ code: 200, ...data })
      if (u.pathname.endsWith('/detail/99') || u.pathname.endsWith('/detail/88')) {
        const top = u.pathname.endsWith('/99')
        return ok({
          profile: {
            userId: top ? 99 : 88,
            nickname: top ? '晚风吹过海面' : '夏至',
            avatarUrl: image(3),
            signature: '评论用户签名'
          }
        })
      }
      if (u.pathname.endsWith('/user/playlist'))
        return ok({ more: false, playlist: [{ id: 21, name: '来自评论用户的歌单', trackCount: 12 }] })
      if (u.hostname === 'kbangserver.kuwo.cn')
        return ok({
          musiclist: ['暮色中的鼓点', '零条', '正好上限', '超过上限', '无总数', '暂时失败'].map((name, i) => ({
            id: 7291 + i,
            name,
            artist: '青空'
          }))
        })
      if (u.hostname === 'comment.kuwo.cn') {
        const sid = Number(u.searchParams.get('sid'))
        globalThis.lastCommentId = sid
        if (sid === 7296) throw Error('Comments unavailable')
        if (sid === 7295) return ok({ rows: [{ u_name: '路人', msg: '没有总数' }] })
        if (sid === 7294) {
          const page = Number(u.searchParams.get('page'))
          globalThis.pages.push(page)
          if (page === 2) await globalThis.pageGate
          const rows = Array.from({ length: 25 }, (_, i) => ({ u_name: '听众', msg: page + '-' + i }))
          return ok({ total: 1000, rows })
        }
        if (sid >= 7292) return ok({ total: [0, 999][sid - 7292], rows: [] })
        globalThis.commentCalls++
        await globalThis.commentGate
        return ok({
          total: 1,
          rows: [{ u_id: 80, u_name: '小树', msg: '鼓点好听', like_num: 3, u_pic: image(2) }]
        })
      }
      if (u.pathname === '/api/toplist')
        return ok({ list: [{ name: '测试榜单', id: 8, coverImgUrl: image(3) }] })
      if (u.pathname === '/api/mv/first') return ok({ data: videos })
      if (u.pathname.endsWith('/artist/mvs')) return ok({ mvs: videos })
      if (u.pathname === '/eapi/cloudsearch/pc') return ok({ result: { mvs: videos } })
      if (u.pathname.endsWith('/playlist/detail'))
        return ok({ playlist: { id: Number(u.searchParams.get('id')), trackCount: 3,
          trackIds: [{ id: 42 }, { id: 43 }], tracks: [{ id: 42, name: '歌单曲目' }] } })
      if (u.pathname.endsWith('/playlist/catalogue')) return ok({ sub: [{ name: '落日分类' }] })
      if (u.pathname.endsWith('/playlist/list') && u.searchParams.get('cat') === '落日分类')
        return ok({
          playlists: ['落日时分', '秋日回声', '雨后公路', '悠长假期', '睡前电台', '听见大海'].map(
            (name, i) => ({
              id: 5 + i,
              name,
              coverImgUrl: image(i),
              creator: { nickname: ['小橘', '远山', '木木'][i % 3] }
            })
          )
        })
      if (u.pathname.endsWith('discovery/new/songs'))
        return ok({
          data: [
            {
              id: 9001,
              name: '晚风来信',
              artists: [
                { name: '林间来信', id: 17 },
                { name: '夏至', id: 18 }
              ],
              album: { id: 19, name: '合辑', picUrl: image(0) }
            }
          ]
        })
      if (u.pathname.endsWith('/artist/songs') && u.searchParams.get('id') === '18')
        return ok({ songs: [{ id: 42, name: '乙的单曲' }] })
      if (u.pathname.endsWith('/album/19')) return ok({ songs: [{ id: 43, name: '合辑曲目' }] })
      if (u.pathname.endsWith('/resource/comment/floor/get')) {
        const next = !!globalThis.ncFloorRead
        globalThis.ncFloorRead = true
        return ok({data: {
          ownerComment: next ? undefined : {commentId: 501},
          comments: [{commentId: next ? 503 : 502, parentCommentId: 501,
            user:{nickname:'海风'}, content:next ? '第二页的楼中楼' : '第一页的楼中楼'}],
          hasMore: !next, time: next ? 200 : 100, totalCount: 2
        }})
      }
      if (u.pathname.endsWith('/v2/resource/comments')) {
        postedAt ??= Date.now()
        const decipher = process
          .getBuiltinModule('node:crypto')
          .createDecipheriv('aes-128-ecb', 'e82ckenh8dichen8', null)
        const encrypted = Buffer.from(new URLSearchParams(init.body).get('params'), 'hex')
        const wire = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
        const params = new URLSearchParams(JSON.parse(wire.split('-36cd479b6b5-')[1]))
        const page = Number(params.get('pageNo')),
          hot = params.get('sortType') === '2'
        const cursor = hot ? 'normalHot#' + (page - 1) * 30 : page === 1 ? '0' : '1700000000111'
        if (params.get('threadId') === 'A_PL_0_8')
          return ok({ data: { comments: [], totalCount: 2360, hasMore: false } })
        if (params.get('cursor') !== cursor || params.get('threadId') !== 'R_SO_4_9001')
          throw Error('wrong cursor')
        return ok({
          data: {
            comments: [
              {
                user: {
                  userId: 99,
                  nickname: '晚风吹过海面',
                  avatarUrl: 'https://thirdqq.qlogo.cn/g?b=qq&k=avatar-key&s=100'
                },
                commentId: 501,
                showFloorComment: {replyCount: 2, comments: []},
                content:
                  '最喜欢<strong>第二段副歌</strong>，鼓点停下的那一秒，突然就安静了。[爱心]<br>@山川乐队 下次现场还想听到这一首！',

                time: postedAt - 56_000,
                likedCount: 9,
                ipLocation: { location: '杭州' },
                beReplied: [
                  {
                    user: { userId: 88, nickname: '夏至', avatarUrl: image(3), bigIcon: image(83) },
                    ctime: Math.floor(postedAt / 1000) - 6 * 60,
                    content: '那一秒能听到观众在跟着唱，循环了好多次。',
                    beReplied: [
                      { user: { nickname: '小满', avatarUrl: image(4) }, content: '耳机里特别清楚。[鼓掌]' }
                    ]
                  }
                ]
              },
              {
                user: { nickname: '盐汽水', avatarUrl: image(1) },
                time: postedAt - 2 * 3600_000,
                content: '从末班车的窗户望出去，桥上的灯一盏一盏亮起来。 #我的通勤歌单#',
                likedCount: 128,
                ipLocation: { location: '上海' }
              },
              {
                user: { nickname: '橙子' },
                time: postedAt - 3 * 86400_000,
                content:
                  '**吉他**和弦的变化好细腻，尾奏一直舍不得切掉。\n<blockquote>风把暮色送到窗前</blockquote>\n<a href="https://example.org/music">现场记录</a><script>ignored()</script>',
                likedCount: 36
              },
              {
                user: { nickname: '小岛', avatarUrl: image(6) },
                time: 1700000000000,
                content:
                  '第一次听这首歌是在一个雨天。\\n还记得那时候的风。\\n过了两年。\\n又一次回到这座城市。\\n从熟悉的路口走过。\\n歌还是那首歌。\\n心情却不一样了。',
                likedCount: 11
              },
              { user: { nickname: '城南', avatarUrl: image(99) }, content: (hot ? '热评' : '新评') + page }
            ],
            totalCount: 31,
            hasMore: page === 1,
            cursor: page === 1 ? '1700000000111' : '1700000000222'
          }
        })
      }
      throw Error('offline')
    }
  }, images)
  const click = (name, area = w) => area.getByRole('button', { name, exact: true }).first().click()
  const menuCount = async (label, text) => {
    const item = w.getByRole('menuitem', { name: label, exact: true })
    const value = item.locator('.comment-count')
    await value.waitFor()
    assert.equal(await value.textContent(), text)
    assert.ok(
      await item.evaluate((el) => {
        const number = el.querySelector('.comment-count').getBoundingClientRect()
        return (
          el.querySelector('span').getBoundingClientRect().right <= number.left &&
          number.right <= el.getBoundingClientRect().right &&
          el.scrollWidth <= el.clientWidth
        )
      })
    )
  }
  await click('推荐')
  await w.getByText('测试榜单').first().waitFor()
  await w.locator('.browse-nav .choice-item').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: /^打开 · / }).waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.tile').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看详情', exact: true }).waitFor()
  assert.equal(await w.getByRole('menuitem', { name: '置顶', exact: true }).count(), 0)
  await w.keyboard.press('Escape')
  await click('更多操作', w.locator('.tile').first())
  await menuCount('查看评论', '999+')
  await w.keyboard.press('Escape')
  await click('收藏资源', w.locator('.tile').first())
  const chooseCategory = async (name) => {
    const button = w.getByRole('button', { name, exact: true }).first()
    if (await button.isVisible()) return button.click()
    await click('更多分类')
    await w.getByRole('menuitemradio', { name, exact: true }).click()
  }
  await chooseCategory('分类')
  await click('落日分类')
  await w.getByText('落日时分').first().waitFor()
  for (const card of await w.locator('.tile').all()) await click('收藏资源', card)
  await chooseCategory('新歌')
  await w.getByText('晚风来信').first().waitFor()
  await w.locator('[data-tip*="查看歌手 · 夏至"]').click()
  await w.getByText('乙的单曲').first().waitFor()
  assert.equal(await w.locator('.explore-heading').isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  await click('MV', w.locator('.profile-tabs'))
  await w.locator('.video-poster').first().waitFor()
  await click('返回')
  await w.locator('[data-tip*="查看专辑 · 合辑"]').click()
  await w.getByText('合辑曲目').first().waitFor()
  await click('返回')
  await w.getByText('晚风来信').first().waitFor()
  console.log('PASS artist, album and nested history')
  await click('收藏', w.locator('.resource-song').first())
  await click('更多操作', w.locator('.resource-song').first())
  await menuCount('歌曲评论', '31')
  // 记录长评论第一次有尺寸的那一帧，避免展开按钮稍后插入并推走下面的行。
  const firstFrame = w.waitForFunction(() => {
    const text = [...document.querySelectorAll('.comment-row .comment-text')].find(
      (el) => el.textContent.includes('第一次听这首歌是在一个雨天')
    )
    if (!text?.clientHeight) return false
    return {
      overflow: text.scrollHeight > text.clientHeight + 2,
      toggle: text.nextElementSibling?.matches('.comment-expand[aria-expanded=false]') ?? false
    }
  })
  await w.getByRole('menuitem', { name: '歌曲评论' }).click()
  const panel = w.getByRole('dialog', { name: '评论' })
  await panel.getByText('新评1').waitFor()
  assert.deepEqual(await (await firstFrame).jsonValue(), { overflow: true, toggle: true })
  assert.match(await panel.innerText(), /杭州/)
  assert.match(await panel.innerText(), /31/)
  const times = panel.locator('time')
  assert.equal(await times.count(), 4)
  assert.deepEqual((await times.allTextContents()).slice(0, 3), ['刚刚', '2小时前', '3天前'])
  assert.match(await times.last().innerText(), /2023/)
  const posted = await times.first().getAttribute('datetime')
  const exact = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' }).format(
    new Date(posted)
  )
  // 首批行到达后传送门才开始动画。待遮罩与弹窗稳定后测量悬停位置。
  await panel.evaluate((node) =>
    Promise.allSettled(
      node.parentElement
        .getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getComputedTiming().iterations === 1)
        .map((animation) => animation.finished)
    )
  )
  await w.mouse.move(32, 34)
  await times.first().hover()
  await w.getByRole('tooltip').filter({ hasText: exact }).waitFor()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const disclosure = panel.locator('summary').first()
  const disclosureExit = await watchHover(disclosure)
  await disclosure.click()
  await disclosure.press('Enter')
  await disclosureExit()
  await checkDisclosure(panel.locator('details').first(), 'summary')
  await panel.locator('details').first().locator(':scope > .disclosure').waitFor({ state: 'detached' })
  await panel.locator('summary').first().click()
  await panel.getByText(/观众在跟着唱/).waitFor()
  assert.equal(await panel.locator('.comment-replies time').first().innerText(), '6分钟前')
  assert.equal(await panel.locator('.rich-strong').count(), 2)
  assert.equal(await panel.locator('.rich-mention').count(), 1)
  assert.equal(await panel.locator('.rich-topic').count(), 1)
  assert.equal(await panel.locator('script').count(), 0)
  assert.equal(await panel.locator('.comment-link-copy, [aria-label^="复制"]').count(), 0)
  assert.match(await panel.locator('.comment-link').innerText(), /https?:\/\//)
  assert.equal(
    await panel
      .locator('.comment-text')
      .first()
      .evaluate((el) => getComputedStyle(el).userSelect),
    'text'
  )
  assert.doesNotMatch(await panel.locator('.comment-text').first().innerText(), /<script|ignored\(\)/)
  assert.equal(await panel.getByRole('button', { name: '导出头像' }).count(), 0)
  assert.equal(await panel.locator('.comment-meta .resource-action').count(), 0)
  const preview = w.locator('.photo-view')
  assert.equal(await panel.locator('.comment-author').count(), 2)
  assert.equal(await panel.getByRole('button', { name: '橙子', exact: true }).count(), 0)
  await dragAndCopy(w, panel.locator('.comment-author').first(), '晚风吹过海面')
  const avatar = (name) => panel.getByRole('button', { name: '查看头像 · ' + name, exact: true })
  const primary = avatar('晚风吹过海面')
  const list = panel.locator('.body')
  const top = await list.evaluate((el) => el.scrollTop)
  const src = await primary.locator('img').getAttribute('src')
  const avatarExit = await watchHover(primary)
  await primary.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看用户', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '查看头像', exact: true }).click()
  await preview.waitFor()
  assert.equal(await preview.locator('img').getAttribute('src'), src + '?large')
  await w.waitForFunction(() => document.querySelector('.photo-view img')?.naturalWidth === 1)
  assert.equal(await preview.getAttribute('aria-label'), '晚风吹过海面的头像')
  assert.equal(await app.evaluate(() => globalThis.hdChecked), true)
  assert.equal((await preview.locator('img').boundingBox()).width, 1)
  await w.keyboard.press('r')
  assert.equal(await preview.locator('img').evaluate((img) => img.style.rotate), '90deg')
  await click('放大图片', preview)
  await preview.getByText('125%').waitFor()
  await click('适应窗口', preview)
  await preview.getByText('100%').waitFor()
  assert.equal(await preview.getByLabel('导出图片').count(), 0)
  await w.keyboard.press('Tab')
  assert.ok(await preview.evaluate((el) => el.contains(document.activeElement)))
  await w.keyboard.press('Escape')
  await preview.waitFor({ state: 'detached' })
  assert.ok(await primary.evaluate((el) => el === document.activeElement))
  assert.equal(await list.evaluate((el) => el.scrollTop), top)
  // 此处 1 像素头像外过大的容器曾吞掉点击。
  await primary.press('Enter')
  await preview.locator('img').waitFor()
  await preview.locator('.photo-stage').click({ position: { x: 42, y: 60 } })
  await preview.waitFor({ state: 'detached' })
  assert.ok(await panel.isVisible())
  assert.ok(await primary.evaluate((el) => el === document.activeElement))
  assert.equal(await list.evaluate((el) => el.scrollTop), top)
  await avatarExit()
  const reply = avatar('夏至')
  assert.equal(await app.evaluate(() => !!globalThis.replyHd), false)
  await reply.press('Enter')
  await preview.getByText('夏至的头像', { exact: true }).waitFor()
  await preview.locator('img').evaluate((img) => img.decode())
  assert.equal(
    await preview.locator('img').getAttribute('src'),
    (await reply.locator('img').getAttribute('src')) + '?large'
  )
  assert.equal(await app.evaluate(() => globalThis.replyHd), true)
  await snap('comment-avatar')
  await w.locator('.photo-backdrop').click({ position: { x: 10, y: 74 } })
  await preview.waitFor({ state: 'detached' })
  assert.ok(await reply.evaluate((el) => el === document.activeElement))
  const missing = panel.locator('.comment-row').filter({ hasText: '吉他' }).first()
  assert.equal(await missing.locator('div.comment-avatar').innerText(), '橙')
  // 独立于主机字体对回退首字进行压力测试。
  assert.ok(await missing.locator('div.comment-avatar').evaluate((avatar) => {
    const row = avatar.parentElement
    const previous = row.style.lineHeight
    row.style.lineHeight = '3'
    const fits = avatar.scrollHeight <= avatar.clientHeight + 1
    row.style.lineHeight = previous
    return fits
  }), 'A tall inherited line box must not shift or clip the avatar initial')
  const broken = panel.locator('.comment-row').filter({ hasText: '新评1' }).first()
  await broken.scrollIntoViewIfNeeded()
  await broken.locator('div.comment-avatar').waitFor()
  assert.equal(await broken.locator('.comment-avatar').innerText(), '城')
  console.log('PASS avatar preview, QQ GIF, keyboard, focus, scroll, missing and broken avatars')
  assert.equal(await panel.locator('.comment-emoji').count(), 1)
  await panel.getByText('第一页的楼中楼').waitFor()
  await panel.getByRole('button', { name: '更多回复', exact: true }).click()
  await panel.getByText('第二页的楼中楼').waitFor()
  assert.equal(await panel.getByText('第一页的楼中楼').count(), 1)
  console.log('PASS NC nested replies across two cursor pages')
  await panel.locator('summary').nth(1).click()
  await panel.getByText(/耳机里特别清楚/).waitFor()
  await avatar('小满').click()
  await preview.getByText('小满的头像', { exact: true }).waitFor()
  await preview.getByRole('button', { name: '关闭图片' }).click()
  await preview.waitFor({ state: 'detached' })
  await panel.getByText(/耳机里特别清楚/).waitFor()
  await panel.locator('.body').evaluate((el) => (el.scrollTop = 0))
  await snap('comments')
  await panel.locator('time:text-is("1分钟前")').first().waitFor()
  assert.equal(await times.first().getAttribute('datetime'), posted)
  console.log('PASS relative comment and reply times, timestamp hint and live rollover')
  await checkDisclosure(
    panel.locator('.comment-content:has(> .comment-expand)').first(),
    '.comment-expand',
    '.comment-text'
  )
  await click('展开全文', panel)
  await click('收起', panel)
  await panel.locator('.body').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await panel.getByText('新评2').waitFor()
  await panel.locator('.lazy-tail').waitFor({ state: 'detached' })
  assert.match(await panel.locator('.list-end').innerText(), /评论/)
  await panel.locator('.body').evaluate((el) => (el.scrollTop = 0))
  await panel.getByText('新评1').waitFor()
  await w.waitForFunction(() => document.querySelector('.comment-avatar img')?.naturalWidth === 1)
  await click('热门', panel)
  await panel.getByText('热评1').waitFor()
  await panel.locator('.body').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await panel.getByText('热评2').waitFor()
  await click('最新', panel)
  await panel.getByText('新评1').waitFor()
  await panel.locator('.body').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await panel.getByText('新评2').waitFor()
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  console.log(
    'PASS category drill-down, nested quotes, exact cursor, hot offsets, append, reset and Escape'
  )
  for (const name of ['晚风吹过海面', '夏至']) {
    await click('更多操作', w.locator('.resource-song').first())
    await w.getByRole('menuitem', { name: '歌曲评论' }).click()
    if (name === '夏至') await panel.locator('summary').first().click()
    if (name === '晚风吹过海面') await panel.locator('button.comment-avatar:enabled').first().waitFor()
    const author = panel.getByRole('button', { name, exact: true })
    const authorExit = await watchHover(author, { properties: ['color', 'textDecorationLine'] })
    await author.click({ button: 'right' })
    await dismissMenu(w)
    await authorExit()
    await click(name, panel)
    if (name === '晚风吹过海面')
      await w.waitForFunction(() => document.getAnimations().some((a) =>
        a.id === 'entity-cover' && a.effect.target.dataset.coverFlight &&
          a.effect.target.dataset.coverFlight === document.querySelector('.playlist-cover')?.dataset.entityKey
      ))
    await panel.waitFor({ state: 'detached' })
    await w.locator('.entity-detail').waitFor()
    await w.locator('.playlist-name h2').filter({ hasText: name }).waitFor()
    await w.getByText('评论用户签名').first().waitFor()
    await w.getByText('来自评论用户的歌单').first().waitFor()
    await click('查看头像 · ' + name)
    await preview.getByText(name + '的头像', { exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await preview.waitFor({ state: 'detached' })
    await click('返回')
    await w.getByText('晚风来信').first().waitFor()
  }
  console.log('PASS comment and reply author navigation, text selection, profile avatar and Back')
  await chooseCategory('新 MV')
  const cards = w.locator('.video-card')
  await cards.first().waitFor()
  await w.waitForFunction(() => document.querySelector('.video-poster img')?.naturalWidth > 100)
  assert.equal(await cards.count(), 10)
  for (const card of (await cards.all()).slice(0, 4)) {
    await card.hover()
    await click('收藏', card)
  }
  await cards
    .first()
    .locator('.video-poster')
    .click({ modifiers: ['Control'] })
  assert.equal(await w.locator('.video-card.selected').count(), 1)
  await cards.first().locator('.song').click()
  await cards
    .nth(2)
    .locator('.song')
    .click({ modifiers: ['Shift'] })
  assert.equal(await w.locator('.video-card.selected').count(), 3)
  await w.keyboard.press('Escape')
  await snap('videos')
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).click()
  const nav = w.locator('.favorite-tabs')
  assert.equal(await nav.locator('button:not(.fav-other)').count(), 8)
  const category=async name=>{
    const target=nav.getByRole('button',{name,exact:true})
    if(await target.isVisible())return target.click()
    await nav.getByRole('button',{name:'更多分类'}).click()
    await w.getByRole('menuitem',{name:new RegExp('^'+name+' · ')}).click()
  }
  await w.locator('[data-track="晚风来信"]').waitFor()
  assert.equal(await w.locator('[data-track]').count(), 1)
  await w.locator('[data-track="晚风来信"]').click({ button: 'right' })
  await menuCount('歌曲评论', '31')
  await w.keyboard.press('Escape')
  await category('MV')
  await cards.first().waitFor()
  assert.equal(await cards.count(), 4)
  await cards.first().hover()
  await click('取消收藏', cards.first())
  await w.waitForFunction(() => document.querySelectorAll('.video-card').length === 3)
  await category('歌单')
  await w.locator('.tile').first().waitFor()
  assert.equal(await w.locator('.tile').count(), 6)
  await w.locator('.favorite-toast').waitFor({state:'hidden'})
  await snap('favorites')
  const playlists = w.locator('.tile')
  const pinnedList = playlists.filter({ hasText: '悠长假期' })
  await pinnedList.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '置顶', exact: true }).click()
  await playlists.first().filter({ hasText: '悠长假期' }).locator('[data-icon="pinned"]').waitFor()
  await playlists.nth(2).hover()
  await click('更多操作', playlists.nth(2))
  await w.getByRole('menuitem', { name: '置顶', exact: true }).waitFor()
  await snap('favorite-categories')
  await w.keyboard.press('Escape')
  await pinnedList.hover()
  await click('更多操作', pinnedList)
  await w.getByRole('menuitem', { name: '取消置顶', exact: true }).click()
  await playlists.nth(2).filter({ hasText: '悠长假期' }).waitFor()
  const filter = w.getByPlaceholder('搜索全部收藏')
  await filter.fill('落日')
  await w.locator('.fav-result').filter({hasText:'落日时分'}).waitFor()
  await category('歌单')
  assert.equal(await w.locator('.tile').count(), 1)
  await w.locator('.tile>button').first().press('Shift+F10')
  await w.getByRole('menuitem', { name: '查看详情', exact: true }).click()
  await w.getByText('歌单曲目').first().waitFor()
  await w.getByText(/网易云未列出 1 首，已加载页中有 1 首缺少详情/).waitFor()
  assert.equal(await nav.isVisible(), false)
  assert.equal(await filter.isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  const detailHeart=w.locator('.playlist-save')
  assert.equal(await detailHeart.getAttribute('aria-pressed'),'true')
  await detailHeart.click()
  await w.locator('.playlist-save[aria-pressed="false"]').waitFor()
  await click('撤销',w.locator('.favorite-toast'))
  await w.locator('.playlist-save[aria-pressed="true"]').waitFor()
  await click('返回')
  await nav.waitFor()
  await w.waitForFunction(()=>document.activeElement.closest('.tile')?.textContent.includes('落日时分'))
  assert.equal(await filter.inputValue(), '落日')
  await click('取消收藏', w.locator('.tile').first())
  await w.getByText('收藏中没有匹配的内容').first().waitFor()
  await category('榜单')
  assert.equal(await filter.inputValue(),'落日')
  await filter.fill('')
  await category('榜单')
  await w.getByText('测试榜单').first().waitFor()
  await category('专辑')
  await w.getByText('暂未收藏专辑').waitFor()
  await category('歌曲')
  await w.locator('[data-track="晚风来信"]').waitFor()
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { theme: 'day', followOS: false, hotSearch: false, suggest: false }
    })
  )
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(740, 560)
  )
  await category('MV')
  await cards.first().waitFor()
  await snap('narrow')
  assert.ok(
    await nav.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)
  )
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.locator('.lookup-tabs button[data-kind]').first().press('Shift+F10')
  await w.getByRole('menuitem', { name: 'MV', exact: true }).click()
  await w.locator('.lookup-tabs [data-kind="mv"][aria-pressed=true]').waitFor()
  await w.locator('.source-picker select').selectOption('NC')
  await w.locator('.search-field input').fill('晚风')
  await click('搜索', w.locator('.search-field'))
  await cards.first().waitFor()
  await w.waitForFunction(() => document.querySelector('.video-poster img')?.naturalWidth > 100)
  await snap('search')
  await click('推荐')
  await w.getByLabel('推荐音源', { exact: true }).selectOption('KW')
  await chooseCategory('新歌')
  await w.getByText('暮色中的鼓点').first().waitFor()
  await app.evaluate(() => {
    globalThis.pages = []
    globalThis.pageGate = new Promise((resolve) => {
      globalThis.finishPage = resolve
    })
  })
  for (const [i, text] of ['0', '999', '999+', null, null].entries()) {
    await click('更多操作', w.locator('.resource-song').nth(i + 1))
    if (text !== null) {
      await menuCount('歌曲评论', text)
      if (text === '999+') {
        await snap('comment-count')
        const open = w.getByRole('menuitem', { name: '歌曲评论', exact: true })
        await open.click()
        await panel.locator('.lazy-tail[data-state=busy]').waitFor()
        await w.keyboard.press('Escape')
        await panel.waitFor({ state: 'detached' })
        await click('更多操作', w.locator('.resource-song').nth(i + 1))
        await open.click()
        await panel.locator('.lazy-tail[data-state=busy]').waitFor()
        await app.evaluate(() => globalThis.finishPage())
        await panel.getByText('2-4', { exact: true }).waitFor({ state: 'attached' })
        assert.deepEqual(await app.evaluate(() => globalThis.pages), [1, 2])
      }
    } else {
      const item = w.getByRole('menuitem', { name: '歌曲评论', exact: true })
      await item.waitFor()
      await w.evaluate(() => window.light.initial())
      assert.equal(await app.evaluate(() => globalThis.lastCommentId), 7292 + i)
      assert.equal(await item.locator('.comment-count').count(), 0)
      assert.ok(await item.isEnabled())
    }
    await w.keyboard.press('Escape')
  }
  console.log('PASS menu totals on cards and tracks, 0, 999, 999+, missing and failed counts')
  await app.evaluate(() => {
    globalThis.commentCalls = 0
    globalThis.commentGate = new Promise((resolve) => {
      globalThis.releaseComments = resolve
    })
  })
  await click('更多操作', w.locator('.resource-song').first())
  const pending = w.getByRole('menuitem', { name: '歌曲评论', exact: true })
  await pending.waitFor()
  assert.equal(await pending.locator('.comment-count').count(), 0)
  await pending.click()
  await panel.getByText('正在加载评论…').waitFor()
  await app.evaluate(() => globalThis.releaseComments())
  await panel.locator('.comment-toolbar').getByText('1', { exact: true }).waitFor()
  assert.equal(await app.evaluate(() => globalThis.commentCalls), 1)
  await click('小树', panel)
  await panel.waitFor({ state: 'detached' })
  await w.locator('.playlist-name h2').filter({ hasText: '小树' }).waitFor()
  await w.getByText('仅展示本条评论提供的公开资料。').waitFor()
  await w.locator('.profile-comment').getByText('鼓点好听').waitFor()
  assert.equal(await w.locator('.profile-tabs').count(), 0)
  assert.equal(await w.getByText('没有匹配的内容').count(), 0)
  await snap('comment-user')
  await click('查看头像 · 小树')
  await preview.getByText('小树的头像').waitFor()
  await w.keyboard.press('Escape')
  await preview.waitFor({ state: 'detached' })
  await click('返回')
  await w.getByText('暮色中的鼓点').first().waitFor()
  await click('更多操作', w.locator('.resource-song').first())
  await menuCount('歌曲评论', '1')
  assert.equal(await app.evaluate(() => globalThis.commentCalls), 1)
  await w.keyboard.press('Escape')
  console.log('PASS Kuwo comment-only profile, avatar and Back at narrow width')
  assert.deepEqual(errors, [])
  console.log('PASS MV posters, selection, library favorite tabs, filtering, history and removal')
} finally {
  await app.close()
}
