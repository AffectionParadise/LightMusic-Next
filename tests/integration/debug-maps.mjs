import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'vite'
import { debugMaps } from '../../scripts/debug-maps.ts'

function environment(t) {
  const previous = process.env
  process.env = { ...previous }
  delete process.env.REMOTE_DEBUGGING_PORT
  delete process.env.VSCODE_INSPECTOR_OPTIONS
  t.after(() => { process.env = previous })
}

test('显式连接调试器时无需第二轮请求源映射', t => {
  environment(t)
  for (const key of ['REMOTE_DEBUGGING_PORT', 'VSCODE_INSPECTOR_OPTIONS']) {
    process.env[key] = '1'
    const middleware = t.mock.fn()
    debugMaps().configureServer({ environments: { client: {} }, middlewares: { use: middleware } })
    assert.equal(middleware.mock.callCount(), 0)
    delete process.env[key]
  }
})

test('首屏使用 Vite 的原始映射，带版本的热更新保留内联映射', async t => {
  environment(t)
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-sourcemap-'))
  const file = join(temp.path, 'src/player.ts')
  const source = 'export const clock: number = 12\n'
  mkdirSync(join(temp.path, 'src'))
  writeFileSync(file, source)
  const server = await createServer({
    configFile: false, root: temp.path, plugins: [debugMaps()],
    server: { host: '127.0.0.1', port: 0 },
    optimizeDeps: { noDiscovery: true }
  })
  try {
    await server.listen()
    const url = new URL('src/player.ts', server.resolvedUrls.local[0])
    const initial = await fetch(url)
    const code = await initial.text()
    const result = (await server.environments.client.moduleGraph.getModuleByUrl(url.pathname)).transformResult
    assert.equal(code, result.code + '\n//# sourceMappingURL=/src/player.ts.map')
    const map = await (await fetch(url.href + '.map')).json()
    assert.deepEqual(map.sourcesContent, [source])
    assert.ok(map.mappings)
    assert.equal(map.mappings, result.map.mappings)
    const cached = await fetch(url, { headers: { 'If-None-Match': initial.headers.get('etag') } })
    assert.equal(cached.status, 304)
    const updated = source.replace('12', '34')
    writeFileSync(file, updated)
    server.environments.client.moduleGraph.invalidateAll()
    const hot = await (await fetch(url.href + '?t=' + Date.now())).text()
    const base64 = hot.match(/sourceMappingURL=data:application\/json[^,]*;base64,(\S+)$/)?.[1]
    assert.ok(base64)
    assert.deepEqual(JSON.parse(Buffer.from(base64, 'base64').toString()).sourcesContent, [updated])
    const raw = await (await fetch(url.href + '?raw')).text()
    assert.ok(!raw.includes('sourceMappingURL=/src/player.ts.map'))
  } finally {
    await server.close()
  }
})
