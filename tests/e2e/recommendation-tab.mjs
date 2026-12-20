// The current tab stays pinned when the header overflows.
export async function recommendationTab(page, name) {
  const nav = page.locator('.browse-nav:visible')
  const tab = nav.getByRole('button', { name, exact: true })
  await nav.locator('.choice-item').first().waitFor()
  if (await tab.isVisible()) await tab.click()
  else {
    await nav.locator('.browse-more').click()
    await page.getByRole('menuitemradio', { name, exact: true }).press('Enter')
  }
  await nav.locator('[aria-current="page"]').filter({ hasText: name }).waitFor()
}
