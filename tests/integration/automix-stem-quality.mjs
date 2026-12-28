// 使用 Node 和本地预解码的 44.1 kHz 立体声 Float32LE。每对采用相同权重、过渡与基准。
// 只有数值指标离开隔离渲染进程。禁止获取音乐或模型。
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { _electron as electron } from 'playwright'

const [folder, count] = process.argv.slice(2)
const models = process.env.LIGHTMUSIC_TEST_MIX_DIR
assert.ok(
  folder && models && Number.isInteger(+count) && +count > 0 && +count % 2 === 0,
  'Set LIGHTMUSIC_TEST_MIX_DIR. Provide the stem directory and an even recording count.'
)
const dir = mkdtempSync(join(tmpdir(), 'lightmusic-stem-test-'))
let app
try {
  const entry = join(dir, 'main.cjs')
  writeFileSync(join(dir, 'local.html'), '<!doctype html><meta charset="utf-8">')
  writeFileSync(
    entry,
    `
 const { app, BrowserWindow, ipcMain } = require('electron')
 app.setPath('userData',__dirname)
 ipcMain.once('quality',(_,metrics)=>{globalThis.report=metrics})
 app.whenReady().then(()=>{
  const w=new BrowserWindow({show:false,webPreferences:{preload:require('path').join(__dirname,'quality.cjs'),contextIsolation:true,sandbox:false,backgroundThrottling:false}})
  w.loadFile(require('path').join(__dirname,'local.html'))
 })
 `
  )
  await build({
    entryPoints: ['tests/helpers/automix-stem-quality.mjs'],
    platform: 'node',
    bundle: true,
    external: ['electron'],
    outfile: join(dir, 'quality.cjs')
  })
  const env = {
    ...process.env,
    LIGHTMUSIC_TEST_MIX_DIR: resolve(models),
    STEM_DIR: resolve(folder),
    STEM_COUNT: count,
    STEM_WORKLET: resolve('src/renderer/src/audio/stemProcessor.js')
  }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: [entry, '--mute-audio'], env })
  const deadline = Date.now() + 60000 * Number(count)
  let result
  while (!result && Date.now() < deadline) {
    result = await app.evaluate(() => globalThis.report)
    if (!result) await new Promise((ok) => setTimeout(ok, 200))
  }
  assert.ok(result && !result.error, result?.error || 'GPU test timed out')
  console.log(JSON.stringify(result))
} finally {
  try {
    await app?.close()
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}
