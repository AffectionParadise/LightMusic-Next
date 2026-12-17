import assert from 'node:assert/strict'

// Wait for the specific in-app prompt. Never approve an unrelated dialog.
export async function answerPrompt(page, kind, answer = 'confirm') {
  const dialog = page.locator('dialog.decision[open][data-kind="' + kind + '"]')
  await dialog.waitFor({ timeout: 8000 })
  const cancel = dialog.locator('[data-answer="cancel"]')
  assert(await cancel.evaluate((e) => e === document.activeElement))
  const detail = await dialog.locator('#decision-description').innerText()
  const danger = (await dialog.getAttribute('data-danger')) === 'true'
  await dialog.locator('[data-answer="' + answer + '"]').click()
  return { detail, danger }
}
