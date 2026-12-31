import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import electron from 'electron'

const angle = ['--use-gl=angle']
const swift = [...angle, '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const together = '--in-process-gpu'
for (const [name, args] of Object.entries({
  system: [], metal:[...angle,'--use-angle=metal'], gl: [...angle,'--use-angle=gl'],
  swift, vk: [...swift,'--use-vulkan=swiftshader','--enable-features=Vulkan'],
  swiftWebGL: ['--enable-unsafe-swiftshader','--use-angle=swiftshader-webgl'],
  fallback: ['--disable-gpu','--enable-unsafe-swiftshader','--enable-webgl'],
  sharedSystem: [together], sharedSwift:[together,...swift],
  sharedGl:[together,...angle,'--use-angle=gl']
})) {
  const dir = mkdtempSync(join(tmpdir(), 'lm-graphics-'))
  try {
    const file = join(dir, 'main.cjs')
    writeFileSync(file, `
      const {app, BrowserWindow}=require('electron')
      app.setPath('userData', __dirname)
      const gone=[]
      app.on('child-process-gone',(_,d)=>{if (d.type==='GPU') gone.push([d.reason,d.exitCode])})
      app.whenReady().then(async()=>{
        const win=new BrowserWindow({width:180,height:180,webPreferences:{sandbox:true}})
        await win.loadURL('data:text/html,<body>GL</body>')
        const pixels=await win.webContents.executeJavaScript(\`(()=>{
          const gl=document.createElement('canvas').getContext('webgl2')
          if (!gl) return false
          gl.clearColor(1,0,1,1)
          gl.clear(gl.COLOR_BUFFER_BIT)
          const b=new Uint8Array(4)
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b)
          return b.join()==='255,0,255,255'&&gl.getError()===gl.NO_ERROR
        })()\`)
        const status=app.getGPUFeatureStatus()
        const info=await app.getGPUInfo('basic').catch(()=>({}))
        console.log(JSON.stringify({pixels,gone,webgl:status.webgl2??status.webgl,compositing:status.gpu_compositing,
          gl:info.auxAttributes?.glRenderer, implementations:info.auxAttributes?.glImplementationParts}))
        app.quit()
      })
    `)
    const result = spawnSync(electron, [file,'--enable-logging=stderr',...args], { encoding: 'utf8',timeout:18000 })
    const logs = [...new Set(result.stderr.split('\n').filter(l=>/\b(?:error|fatal):|ANGLE Display|GPU process exited|GL implementation/i.test(l))
      .map(l=>l.split(/(?:ERROR|FATAL):/).at(-1).replace(/\/Users\/\S+/g,'...').replace(/[0-9]+\]/g,']').slice(0,230)))]
    console.log('::notice title=Direct ' + name + '::' +
      JSON.stringify({status:result.status,result:result.stdout.split('\n').find(l=>l.startsWith('{"pixels"')),logs:logs.slice(0,5)}).replaceAll('%','%25'))
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:3})
  }
}
