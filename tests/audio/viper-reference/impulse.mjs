// Run from the fixture directory. The renderer only uses OfflineAudioContext.
import { _electron as electron } from 'playwright'
import { build } from 'esbuild'
import fs from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const path = fileURLToPath(new URL('../../../src/renderer/src/audio/', import.meta.url))
const bundle = await build({
  stdin: {
    contents: `export {impulseNode,impulseStatus,subscribeImpulse} from './impulseNode'
 export {importImpulse} from './impulseLibrary'`,
    resolveDir: path
  },
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'rack'
})
const profile = fs.mkdtempDisposableSync(join(process.cwd(), 'offline-'))
fs.mkdirSync('convolution', { recursive: true })
const main = join(profile.path, 'main.cjs')
fs.writeFileSync(
  main,
  `const {app,BrowserWindow}=require('electron')
app.whenReady().then(()=>{global.win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});win.loadFile(require('node:path').join(__dirname,'blank.html'))})`
)
fs.writeFileSync(join(profile.path, 'blank.html'), '<!doctype html><title>Offline convolution</title>')
const kernel = fs.readFileSync('kernel.f32')
const file = Buffer.alloc(44 + kernel.length)
file.write('RIFF')
file.writeUInt32LE(file.length - 8, 4)
file.write('WAVEfmt ', 8)
file.writeUInt32LE(16, 16)
file.writeUInt16LE(3, 20)
file.writeUInt16LE(1, 22)
file.writeUInt32LE(48000, 24)
file.writeUInt32LE(192000, 28)
file.writeUInt16LE(4, 32)
file.writeUInt16LE(32, 34)
file.write('data', 36)
file.writeUInt32LE(kernel.length, 40)
kernel.copy(file, 44)
let app
try {
  app = await electron.launch({
    args: ['--mute-audio', '--user-data-dir=' + join(profile.path, 'profile'), main]
  })
  const w = await app.firstWindow()
  await w.waitForLoadState()
  await w.addScriptTag({ content: bundle.outputFiles[0].text })
  const id = await w.evaluate(async (b64) => {
    const data = Uint8Array.fromBase64(b64)
    return (await rack.importImpulse(new File([data], 'dual.irs'))).id
  }, file.toString('base64'))
  const pcm = fs.readFileSync('in.pcm').toString('base64')
  for (const mode of ['before', 'after'])
    for (const cross of [0, 50, 80]) {
      const result = await w.evaluate(
        async ({ id, pcm, cross, mode }) => {
          const s = new Int16Array(Uint8Array.fromBase64(pcm).buffer)
          const n = s.length / 2
          const ctx = new OfflineAudioContext(2, n, 48000)
          const source = ctx.createBufferSource()
          source.buffer = ctx.createBuffer(2, n, 48000)
          for (let c = 0; c < 2; c++)
            source.buffer.copyToChannel(
              Float32Array.from({ length: n }, (_, i) => s[2 * i + c] / 32768),
              c
            )
          const node = rack.impulseNode(ctx, source, ctx.destination)
          await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('IR timeout')), 5000)
            const off = rack.subscribeImpulse(() => {
              const status = rack.impulseStatus()
              if (status === 'loading') return
              off()
              clearTimeout(timer)
              if (status === 'ready') resolve()
              else reject(Error(status))
            })
            node.configure(
              {
                viperEnabled: true,
                viperReference: mode === 'after',
                viperIrCross: cross,
                viperWet: 100,
                viperImpulse: id,
                mono: false
              },
              true
            )
          })
          source.start()
          const out = await ctx.startRendering()
          const data = new Float32Array(2 * n)
          for (let c = 0; c < 2; c++) data.set(out.getChannelData(c), c * n)
          return new Uint8Array(data.buffer).toBase64()
        },
        { id, pcm, cross, mode }
      )
      const raw = Buffer.from(result, 'base64')
      const left = raw.readFloatLE(4096 * 4) / 0.4,
        right = raw.readFloatLE((147456 + 4096) * 4) / 0.4
      console.log(mode, cross, left, right)
      assert.ok(Math.abs(left - 0.8 * (mode === 'before' ? 1 - cross / 100 : 1)) < 1e-4)
      assert.ok(Math.abs(right - (0.8 * cross) / 100) < 1e-4)
      fs.writeFileSync('convolution/' + mode + cross + '.f32', raw)
    }
} finally {
  await app?.close()
  profile.remove()
}
