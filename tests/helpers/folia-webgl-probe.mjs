import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { graphics } from './folia-gpu.mjs'

// 只用于隔离的本地测试页面。优先系统后端，软件绘制和没有上下文分别记录。
const angle = ['--use-gl=angle']
const swift = ['--enable-unsafe-swiftshader']
export const probes = {
  system: [],
  // 单独验证默认和显式 Metal 路径。仍须按实际渲染器、像素读回和合成状态判定硬件。
  systemStrict: ['--disable-software-rasterizer'],
  metalStrict: [...angle, '--use-angle=metal', '--disable-software-rasterizer'],
  metal: [...angle, '--use-angle=metal'],
  glStrict: [...angle, '--use-angle=gl', '--disable-software-rasterizer'],
  gl: [...angle, '--use-angle=gl'],
  glOffscreen: [...angle, '--use-angle=gl', '--disable-gpu-compositing'],
  swift: [...angle, '--use-angle=swiftshader', ...swift],
  webgl: [...angle, '--use-angle=swiftshader-webgl', ...swift],
  swiftOffscreen: [...angle, '--use-angle=swiftshader', ...swift, '--disable-gpu-compositing'],
  swiftOnly: ['--disable-gpu', ...swift],
  webglOffscreen: [...angle, '--use-angle=swiftshader-webgl', ...swift, '--disable-gpu-compositing']
}

if (import.meta.main) {
  const mac = process.platform === 'darwin'
  const sysctl = (key) => execFileSync('sysctl', ['-in', key], { encoding: 'utf8' }).trim()
  if (
    mac &&
    (process.arch !== 'x64' ||
      sysctl('sysctl.proc_translated') === '1' ||
      sysctl('machdep.cpu.vendor') !== 'GenuineIntel')
  )
    throw Error('需要原生 Intel macOS 执行机')
  const summary = []
  for (const [name, switches] of Object.entries(probes)) {
    if (!mac && name !== 'system') continue
    const dir = mkdtempSync(join(tmpdir(), 'light-probe-'))
    let app
    try {
      const main = join(dir, 'main.cjs')
      writeFileSync(
        main,
        [
          "const {app, BrowserWindow}=require('electron')",
          "app.setPath('userData',__dirname)",
          'app.whenReady().then(()=>{',
          '  const w = new BrowserWindow({ show:false, focusable:false, skipTaskbar:true, width:160, height:160, webPreferences:{sandbox:true, backgroundThrottling:false}})',
          "  w.loadURL('data:text/html,<body>WebGL2</body>')",
          '})'
        ].join('\n')
      )
      const env = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      app = await electron.launch({ args: [main, '--mute-audio', ...switches], env, timeout: 16000 })
      const page = await app.firstWindow({ timeout: 12000 })
      await page.waitForLoadState()
      if (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w => w.isVisible() || w.isFocused())))
        throw Error('图形探针意外显示窗口')
      const g = await graphics(app, page)
      if (g.arch !== process.arch) throw Error('Electron 架构不匹配')
      summary.push({
        name,
        pixels: g.pixels,
        hardware: g.hardware,
        status: g.webgl,
        compositing: g.compositing,
        renderer: g.renderer ?? g.gl,
        reason: g.reason?.split('ErrorMessage = ').at(-1)?.slice(0, 140)
      })
    } catch (error) {
      summary.push({ name, error: error.name })
    } finally {
      await app?.close().catch(() => {})
      rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
    }
    if (summary.at(-1).hardware && !process.env.FOLIA_PROBE_ALL) break
  }
  if (summary.every((row) => row.error)) throw Error('所有图形检查进程均未启动')
  // Intel 虚拟机上强制软件合成会阻塞窗口时钟。优先硬件，再保留能读回像素的系统路径。
  const selected = summary.find(s => s.hardware) ??
    summary.find(s => s.name === 'system' && s.pixels) ??
    summary.find(s => s.name === 'swiftOffscreen' && s.pixels) ??
    summary.find(s => s.pixels && !s.name.endsWith('Strict'))
  console.error(
    '::notice title=WebGL2 ' +
      (mac ? 'Intel' : 'local') +
      '::' +
      JSON.stringify({ selected: selected?.name ?? 'unavailable', summary }).replaceAll('%', '%25')
  )
  console.log(selected?.name ?? 'system')
}
