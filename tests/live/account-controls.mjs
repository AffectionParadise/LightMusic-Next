import assert from 'node:assert/strict'

// Use a signed-in page. Inspect controls and counts only, never account or item text.
export async function checkAccountControls(w, source) {
  const ready = { timeout: 25000 }
  await w.locator('.account-nav[data-source="' + source + '"]').click(ready)
  const session = w.locator('.account-session-toggle')
  await session.press('Space')
  await w.locator('.account-session-toggle[aria-expanded=true]').waitFor()
  await w.keyboard.press('Tab')
  await w.keyboard.press('Escape')
  await w.locator('.account-session-toggle[aria-expanded=false]:focus').waitFor()

  await w.locator('.account-tabs button[aria-label="推荐"]').press('Enter')
  const choices = w.locator('.account-content .recommendation-choices')
  const name = source === 'NC' ? '关注歌手新歌' : '猜你喜欢'
  const entry = choices.locator('.choice-item[data-tip="' + name + '"]')
  if (await entry.isVisible()) await entry.press('Enter')
  else {
    await choices.locator('button[aria-haspopup=menu]').press('ArrowDown')
    await w.getByRole('menuitemradio', { name, exact: true }).press('Enter')
  }
  await choices.locator('[aria-pressed=true][data-tip="' + name + '"]').waitFor()
  if (source === 'NC') {
    const results = w.locator('.account-results[aria-busy=false]')
    await results.waitFor(ready)
    assert.equal(await results.locator('.account-recovery').count(), 0)
    console.log('newSongs rows', await results.locator('.account-item').count())
    return
  }

  const menu = w.locator('.account-variant')
  await menu.waitFor(ready)
  const original = await menu.innerText()
  await menu.press('ArrowDown')
  const options = w.locator('.popup-menu:visible button[role^=menuitem]')
  await options.nth(1).waitFor()
  await w.keyboard.press('Home')
  await w.keyboard.press('ArrowDown')
  await w.keyboard.press('Enter')
  await w.locator('.account-variant[aria-expanded=false]:focus').waitFor(ready)
  assert.ok((await menu.innerText()) !== original)
  await w.locator('.account-tabs button[aria-label="收藏"]').press('Enter')
  await w.locator('.account-sync:enabled').press('Enter', ready)
  await w.locator('.account-cancel-preview:focus').waitFor(ready)
  await w.keyboard.press('Enter')
  await w.locator('.account-sync:focus').waitFor()
  assert.equal(await w.locator('.account-preview').count(), 0)
}
