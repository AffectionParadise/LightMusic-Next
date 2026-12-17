import { createServer } from 'vite'
import { resolve } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'
import config from '../../electron.vite.config.ts'
const server = await createServer({
  ...config.renderer,
  configFile: false,
  root: resolve('src/renderer'),
  server: { host: '127.0.0.1', port: 0, fs: { allow: [resolve('.')] } }
})
await server.listen()
const profile = mkdtempSync(join(tmpdir(), '轻音 开发 '))
const url = server.resolvedUrls.local[0]
let app
try {
  app = await electron.launch({
    args: [resolve('.'), '--mute-audio'],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile, ELECTRON_RENDERER_URL: url }
  })
  const w = await app.firstWindow()
  w.on('pageerror', (e) => console.log(e.message))
  w.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 230))
  })
  await w.getByText('添加歌曲文件', { exact: true }).waitFor({ timeout: 11000 })
  console.log('PASS: dev server, preload, React')
} finally {
  await app?.close()
  await server.close()
}
