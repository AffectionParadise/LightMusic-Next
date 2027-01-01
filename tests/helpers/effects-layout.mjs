import assert from 'node:assert/strict'

export async function checkEffectsLayout(studio, label) {
  const issues = await studio.evaluate(root => {
    const failures = []
    const power = root.querySelector('.viper-bar .setting-line')
    if (power && !power.querySelector('input[type="checkbox"]')?.offsetWidth) failures.push('missing ViPER switch')
    for (const toggle of root.querySelectorAll('input[type="checkbox"]')) {
      if (!toggle.offsetWidth || toggle.closest('[inert]')) continue
      const line = toggle.closest('.setting-line')
      const help = line?.querySelector('.setting-info')
      const box = toggle.getBoundingClientRect()
      let edge
      if (help) {
        edge = help.getBoundingClientRect()
      } else {
        // 自动切换设备的说明是标签里的文本节点，标签本身还包含开关。
        const text = toggle.closest('.device-toggle')?.firstChild
        if (!text) {
          failures.push({ missingLabel: toggle.outerHTML })
          continue
        }
        const range = document.createRange()
        range.selectNodeContents(text)
        edge = range.getBoundingClientRect()
      }
      const gap = box.left - edge.right
      const offset = box.top + box.height / 2 - edge.top - edge.height / 2
      if (gap < 4 || gap > 12 || Math.abs(offset) > 2) {
        failures.push({ toggle: line?.parentElement.dataset.pref || 'device', gap, offset })
      }
    }

    const scenes = root.querySelector('.listen-grid')
    if (scenes) {
      const last = scenes.lastElementChild.getBoundingClientRect()
      if (Math.abs(scenes.getBoundingClientRect().right - last.right) > 1) failures.push('incomplete scene row')
    }
    // 一侧的说明、模型列表或手动参数展开时，不应把另一侧卡片撑出空白。
    for (const card of root.querySelectorAll('.viper-panel .fx-module')) {
      const content = [...card.children].filter(child => child.offsetHeight)
      const bottom = Math.max(...content.map(child => child.getBoundingClientRect().bottom))
      const space = card.getBoundingClientRect().bottom - bottom
      if (space > 24) failures.push({ card: card.getAttribute('aria-label'), space })
    }
    return failures
  })
  assert.deepEqual(issues, [], label + ' effects layout ' + JSON.stringify(issues))
}
