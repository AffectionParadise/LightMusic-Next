// Desktop test only. Send one reserved test combination while the player is unfocused.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import electron from 'electron'

const root = mkdtempSync(join(tmpdir(), 'lightmusic-keys-'))
try {
  const entry = join(root, 'keys.cjs')
  await build({
    entryPoints: ['tests/helpers/native-shortcuts.mjs'],
    platform: 'node',
    bundle: true,
    external: ['electron'],
    outfile: entry
  })
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawnSync(electron, [entry, '--user-data-dir=' + root, '--mute-audio'], {
    env,
    stdio: 'inherit',
    timeout: 30000,
    windowsHide: true
  })
  if (child.error) throw child.error
  assert.equal(child.status, 0, 'native shortcut test failed')
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
