import assert from 'node:assert/strict'

// 从“前往连接”返回后验证，不预先滚动或点击提交键，以免自动定位掩盖越界。
export async function checkHomeLayout({ w, panel, win, shot }) {
  const tabs = panel.locator('.hub-nav button')
  const submit = panel.locator('button[type=submit]')
  const token = panel.locator('input[name=token]')
  const frame = () => w.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  const focused = async target => assert.ok(await target.evaluate(el => document.activeElement === el), String(target))
  const layout = async label => {
    const result = await panel.evaluate(root => {
      const action = root.querySelector('button[type=submit]')
      const focused = document.activeElement
      const intro = root.querySelector('.hub-connect')
      const view = [...intro.querySelectorAll('.scroll')].filter(el => getComputedStyle(el).overflowY === 'auto')
      const failures = []
      if (view.length !== 1 || action.form !== root.querySelector('form')) return ['表单归属或滚动容器']
      const body = view[0].getBoundingClientRect()
      const footer = action.getBoundingClientRect()
      if (body.bottom > footer.top || footer.bottom > intro.getBoundingClientRect().bottom ||
          root.getBoundingClientRect().bottom > innerHeight || root.scrollHeight > root.clientHeight + 1) failures.push('底部操作区')
      for (const el of [...root.querySelectorAll('.hub-header button'), action, focused]) {
        const rect = el.getBoundingClientRect()
        if (view[0].contains(el) && (rect.top < body.top - 1 || rect.bottom > body.bottom + 1)) failures.push('焦点越界')
        for (const x of [rect.left + 7, rect.right - 7, rect.left + rect.width / 2]) {
          if (!el.contains(document.elementFromPoint(x, rect.top + rect.height / 2))) failures.push(el.name || el.className)
        }
      }
      return failures
    })
    assert.deepEqual(result, [], label)
  }
  await focused(tabs.first())
  for (const language of ['zh', 'en']) {
    await w.keyboard.press('End')
    await focused(tabs.last())
    await w.evaluate(language => window.light.send({ type: 'settings', patch: { language } }), language)
    await panel.locator('form[data-validation=' + language + ']').waitFor()
    await frame()
    await focused(tabs.last())
    await w.keyboard.press('Home')
    await focused(tabs.first())
    await layout(language + ' 返回连接')
    await submit.click()
    await focused(panel.locator('input[name=url]'))
    await w.keyboard.press('Tab')
    await focused(panel.locator('input[name=username]'))
    await w.keyboard.press('Tab')
    await focused(token)
    for (const [x, y, zoom] of [[1100, 780, 1], [710, 540, 1.25], [690, 490, 1.25],
      [690, 490, 1.5], [690, 490, 1.75], [690, 490, 2]]) {
      const client = await win.evaluate((b, [x, y, zoom]) => {
        b.setContentSize(x, y)
        b.webContents.setZoomFactor(zoom)
        return b.getContentSize()
      }, [x, y, zoom])
      await w.waitForFunction(([x, y, z]) =>
        Math.abs(innerWidth - x / z) < 2 && Math.abs(innerHeight - y / z) < 2, [...client, zoom])
      await frame()
      await focused(token)
      const label = ['connect', language, x, y, zoom].join('-')
      await layout(label)
      await shot(label)
    }
    await w.keyboard.press('Tab')
    await focused(panel.locator('input[name=save]'))
    await w.keyboard.press('Tab')
    await focused(submit)
    await w.keyboard.press('Shift+Tab')
    await focused(panel.locator('input[name=save]'))
    await layout(language + ' 反向切换')
    // 让指针留在滚动区中间。滚轮不能被焦点校正拉回，底部按钮不能跟着滚动。
    const ys = await submit.evaluate(el => el.getBoundingClientRect().top)
    const scroll = panel.locator('.hub-connect-scroll')
    await scroll.hover()
    // 应用按设置逐步滚动，一次大增量也只移动一步。
    for (const delta of [240, -240]) {
      for (let i = 0; i < 3; i++) await w.mouse.wheel(0, delta)
      await w.waitForFunction(sign => {
        const el = document.querySelector('.hub-connect-scroll')
        return sign > 0 ? el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1 : el.scrollTop < 1
      }, delta)
      await focused(panel.locator('input[name=save]'))
      assert.ok(Math.abs(await submit.evaluate(el => el.getBoundingClientRect().top) - ys) < 1)
    }
    await tabs.last().click()
    const progress = panel.locator('.hub-progress')
    await progress.waitFor()
    await w.keyboard.press('Tab')
    for (const target of [progress.locator('.hub-transfer button').first(), progress.locator('.hub-transfer button').last(),
      progress.locator('.hub-bar .hub-action').first()]) {
      await w.keyboard.press('Tab')
      await frame()
      await focused(target)
      assert.ok(await target.evaluate(el => {
        const rect = el.getBoundingClientRect()
        const view = el.closest('.hub-page').getBoundingClientRect()
        const top = el.closest('.media-hub').querySelector('.back-to-top')?.getBoundingClientRect()
        return rect.top >= view.top - 1 && rect.bottom <= view.bottom + 1 &&
          (!top || rect.right <= top.left || rect.bottom <= top.top || rect.top >= top.bottom)
      }), language + ' 进度操作与回顶按钮分离')
    }
    await tabs.first().click()
    await focused(tabs.first())
  }
  // 非 HTTPS 协议在本地拒绝，不向真实服务器提交数据。
  await panel.locator('input[name=url]').fill('ftp://invalid.example.test/')
  await panel.locator('input[name=username]').fill('test')
  await token.fill('example-only')
  await submit.click()
  const dismiss = panel.getByRole('alert').getByRole('button')
  await dismiss.waitFor()
  await frame()
  await focused(dismiss)
  await layout('连接失败')
  await dismiss.click()
  await frame()
  await focused(tabs.first())
  await layout('关闭提示')
  console.log('PASS 中英文连接表单、最小窗口、缩放、Tab 与错误反馈焦点')
}
