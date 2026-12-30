import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'

// 只在验收中缩采样最终画布。纯色去除纹理位移的干扰，多频测试信号每两秒重复一次。
async function contrast(w) {
  return w.locator('main > canvas.ambient').evaluate(async (canvas) => {
    const surface = document.createElement('canvas')
    surface.width = 64
    surface.height = 36
    const g = surface.getContext('2d', { willReadFrequently: true })
    const samples = []
    const start = performance.now()
    while (performance.now() - start < 3200) {
      await new Promise(requestAnimationFrame)
      g.drawImage(canvas, 0, 0, 64, 36)
      const pixels = g.getImageData(0, 0, 64, 36).data
      function mean(x, y) {
        let total = 0
        for (let j = y; j < y + 6; j++)
          for (let i = x; i < x + 8; i++) {
            const index = 4 * (j * 64 + i)
            total += pixels[index] + pixels[index + 1] + pixels[index + 2]
          }
        return total / 144
      }
      samples.push([mean(2, 28), mean(54, 2), mean(28, 15)])
    }
    return samples[0].map((_, i) => {
      const values = samples.map(row => row[i])
      const jump = Math.max(...values.slice(1).map((v, j) => Math.abs(v - values[j])))
      values.sort((a, b) => a - b)
      const range = values[Math.floor(values.length * 0.95)] - values[Math.floor(values.length * 0.05)]
      return { range: +range.toFixed(2), jump: +jump.toFixed(2) }
    })
  })
}

// 导入器允许八位色值。通过真实主题包检查半透明强调色和画布的透明渐变端点。
async function importAccent(app, w, send, dir) {
  const file = join(dir, 'alpha.lmt')
  const manifest = {
    version: 2, nameKey: '半透明边光', mode: 'DARK', image: '', background: '#183045',
    colors: { textPrimary: '#ffffff', accent: '#B7DCFF80' }
  }
  await writeFile(file, zipSync({ 'theme.json': strToU8(JSON.stringify(manifest)) }))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, file)
  await send({ type: 'importTheme' })
  const state = await w.evaluate(() => window.light.initial())
  assert.equal(state.themes.find(t => t.id === state.prefs.theme)?.colors.accent, manifest.colors.accent)
}

export async function testAmbientContrast({ app, w, send, dir }) {
  await send({ type: 'settings', patch: {
    followOS: false, reduce: false, reduceBackground: false, stillHome: false, powerSave: false, spectrum: false
  } })
  for (const theme of ['default', 'day', 'alpha']) {
    if (theme === 'alpha') await importAccent(app, w, send, dir)
    else await send({ type: 'settings', patch: { theme } })
    await send({ type: 'picture', key: 'home', value: {
      source: 'solid', texture: 'solid', motion: 'audio', linkStyle: 'blend', strength: 65, linkAmount: 55,
      linkResponse: 'balanced', fps: 24, blur: 0, shade: 48, grain: 0, vignette: 0, zoom: 100,
      hue: 0, saturation: 100, brightness: 100, color: theme === 'day' ? '#e9e9f1' : '#304766'
    } })
    await w.locator('main > canvas.ambient[data-linked][data-texture="solid"]').waitFor()
    await w.waitForTimeout(1800)
    const [bass, treble, center] = await contrast(w)
    console.log(JSON.stringify({ theme, bass, treble, center }))
    if (theme === 'alpha')
      assert.ok(bass.range >= 3 && bass.range < 9 && treble.range >= 0.6, '半透明主题应保留边光和原有透明度')
    else assert.ok(bass.range >= 6 && treble.range >= 1.2, '默认强度下左右边缘都应随输入变化')
    assert.ok(center.range < 1.5 && center.jump < 1, '中央阅读区不能跟随边光闪烁')
    assert.ok(bass.jump < 6 && treble.jump < 5, '不能用整帧跳变制造对比')
  }
}
