// Use public programs from the spoken/ME probes. Never save or log comments.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { delimiter, join, resolve } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'vite'
import { javaRoot } from '../../scripts/java-root.mjs'

const ids = ['5883161', '984899']
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { lyrics } = await dev.ssrLoadModule('/src/services/online.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  const { decodeLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const results = []
  for (const id of ids) {
    const result = await lyrics({ source: 'ME', remote: { id } })
    assert.equal(result?.format, 'lrc')
    const { bytes } = result.native
    const count = bytes.toString().trim().split('\n').length
    assert.ok(count > 0 && count <= 300)
    const local = await decodeLyrics(bytes, 'lrc')
    assert.ok(local.lyric === result.lyric && parseLyric(local.lyric).some((line) => line.time >= 0))
    results.push(createHash('sha256').update(bytes).digest('hex'))
    console.log('PASS ME public timed comments and local LRC round trip', count)
  }
  if (process.argv.includes('--java')) {
    const classpath = ['classes', 'runtime-lib/*'].map((p) => join(javaRoot(), 'target', p)).join(delimiter)
    const cwd = mkdtempSync(join(tmpdir(), 'lm-me-lyrics-'))
    try {
      const run = spawnSync(
        process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java',
        [
          '-Djava.awt.headless=true',
          '-Dfile.encoding=UTF-8',
          '-cp',
          classpath,
          resolve('tests/reference/MeLyricsReference.java'),
          ...ids
        ],
        {
          cwd,
          windowsHide: true,
          timeout: 35000,
          encoding: 'utf8'
        }
      )
      if (run.error) throw run.error
      assert.equal(run.status, 0, 'Java MeMusicInfoReq failed')
      const reference = [...run.stdout.matchAll(/^LRC ([0-9a-f]{64})/gm)].map((m) => m[1])
      assert.deepEqual(
        results,
        reference,
        'Different LRC bytes. Check whether public comments changed between requests.'
      )
      console.log('PASS ME LRC bytes match Java MeMusicInfoReq.fillLyric')
    } finally {
      rmSync(cwd, { recursive: true, force: true, maxRetries: 3 })
    }
  }
} finally {
  await dev.close()
}
