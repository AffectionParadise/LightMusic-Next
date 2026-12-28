import assert from 'node:assert/strict'

// 等待指定应用内提示，禁止批准无关对话框。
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
