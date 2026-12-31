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
  system: ['--ignore-gpu-blocklist','--enable-webgl','--enable-gpu'],
  boostedMetal: [...angle,'--use-angle=metal','--ignore-gpu-blocklist','--enable-webgl','--enable-gpu'],
  boostedGL: [...angle,'--use-angle=gl','--ignore-gpu-blocklist','--enable-webgl','--enable-gpu'],
  boostedSwift: [...angle,'--use-angle=swiftshader',...swift,'--ignore-gpu-blocklist','--enable-webgl','--enable-gpu'],
  boostedSwiftW: [...angle,'--use-angle=swiftshader-webgl',...swift,'--ignore-gpu-blocklist','--enable-webgl','--enable-gpu'],
  softwareGL: [...angle,'--use-angle=gl','--ignore-gpu-blocklist','--enable-webgl','--disable-gpu-compositing'],
  softwareMetal: [...angle,'--use-angle=metal','--ignore-gpu-blocklist','--enable-webgl','--disable-gpu-compositing'],
  softwareSwift: [...angle,'--use-angle=swiftshader',...swift,'--ignore-gpu-blocklist','--enable-webgl','--disable-gpu-compositing'],
  noAccel:['--disable-gpu',...swift,'--ignore-gpu-blocklist','--enable-webgl']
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
          '  const w = new BrowserWindow({ width:160, height:160, webPreferences:{sandbox:true}})',
          "  w.loadURL('data:text/html,<body>WebGL2</body>')",
          '})'
        ].join('\n')
      )
      const env = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      app = await electron.launch({ args: [main, '--mute-audio', ...switches], env, timeout: 16000 })
      const page = await app.firstWindow({ timeout: 12000 })
      await page.waitForLoadState()
      const g = await graphics(app, page)
      const detail = await app.evaluate(async ({app})=>{
        const gpu=await app.getGPUInfo('complete').catch(()=>({}))
        return {init:gpu.auxAttributes?.initializationTime,gl:gpu.auxAttributes?.glImplementationParts,device:gpu.gpuDevice?.map(d=>d.deviceString)}
      })
      if (g.arch !== process.arch) throw Error('Electron 架构不匹配')
      summary.push({
        name,detail,
        pixels: g.pixels,
        hardware: g.hardware,
        status: g.webgl,
        renderer: g.renderer ?? g.gl,
        reason: g.reason?.split('ErrorMessage = ').at(-1)?.slice(0, 65)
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
  const selected = summary.find((s) => s.hardware) ?? summary.find((s) => s.pixels)
  console.error(
    '::notice title=WebGL2 ' +
      (mac ? 'Intel' : 'local') +
      '::' +
      JSON.stringify({ selected: selected?.name ?? 'unavailable', summary }).replaceAll('%', '%25')
  )
  console.log(selected?.name ?? 'system')
}
