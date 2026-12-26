import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

export const backends = {
  default: [],
  metal: ['--use-gl=angle', '--use-angle=metal'],
  gl: ['--use-gl=angle', '--use-angle=gl'],
  swiftshader: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
}

export async function graphics(app, page) {
  const info = await app.evaluate(async ({ app }) => {
    const gpu = await app.getGPUInfo('complete')
    const status = app.getGPUFeatureStatus()
    return {
      arch: process.arch, electron: process.versions.electron, os: process.getSystemVersion(),
      gl: gpu.auxAttributes?.glRenderer, software: gpu.auxAttributes?.softwareRendering,
      webgl2: status.webgl2, compositing: status.gpu_compositing
    }
  })
  const result = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const gl = canvas.getContext('webgl2')
    if (!gl) return { pixels: false }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    const data = new Uint8Array(4)
    gl.clearColor(1, 0, 1, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data)
    const pixels = data.join() === '255,0,255,255' && gl.getError() === gl.NO_ERROR
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { renderer, pixels }
  })
  const hardware = result.pixels && !!result.renderer && !info.software &&
    !/software|swiftshader|llvmpipe|softpipe|microsoft basic/i.test(result.renderer) &&
    info.webgl2 === 'enabled' && (process.platform !== 'darwin' || process.env.METAL_DEVICES !== '')
  return { ...info, ...result, hardware }
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-gl-'))
  const stub = join(temp.path, 'probe.cjs')
  writeFileSync(stub, `const { app, BrowserWindow } = require('electron')
app.whenReady().then(() => {
  global.win = new BrowserWindow({width: 240, height: 160, show: false})
  global.win.loadURL('about:blank')
})`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  for (const [name, flags] of Object.entries(backends)) {
    let instance
    try {
      instance = await electron.launch({ args: [stub, '--user-data-dir=' + join(temp.path, name), ...flags], env })
      const result = await graphics(instance, await instance.firstWindow())
      console.log('::' + (result.hardware ? 'notice' : 'warning') + ' title=' + name + '::' + JSON.stringify(result))
      if (result.hardware) break
    } catch (err) {
      console.log('::warning title=' + name + '::Electron probe failed ' + err.name)
    } finally {
      await instance?.close()
    }
  }
}
