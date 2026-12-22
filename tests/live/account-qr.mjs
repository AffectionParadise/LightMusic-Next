export async function showAccountQr(app, w, source) {
  const row = w.locator('.source-accounts [data-account="' + source + '"]')
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  await row.getByRole('button', { name: '登录', exact: true }).click()
  await row.locator('.account-qr img').waitFor()
  await row.locator('.account-qr img').scrollIntoViewIfNeeded()
  await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().includes('/renderer/index.html')
    )
    main?.show()
    main?.focus()
  })
}
