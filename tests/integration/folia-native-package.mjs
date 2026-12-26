import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { extractFile, listPackage } from '@electron/asar'
import { MNN_COMMIT } from '../../third-party/folia/inference/build/buildMnnRuntime.mjs'

const resources = resolve(process.argv[2] || 'dist/win-unpacked/resources')
const archive = join(resources, 'app.asar')
const lib = { win32: 'folia_mnn.dll', darwin: 'libfolia_mnn.dylib', linux: 'libfolia_mnn.so' }[process.platform]
const folder = join('out', 'main', 'mnn')
const staged = join(archive + '.unpacked', folder, lib)
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
assert.ok(lstatSync(staged).isFile())
const meta = JSON.parse(extractFile(archive, join(folder, 'identity.json')))
assert.deepEqual(meta, { sha256: hash(staged), platform: process.platform, arch: process.arch, MNN_COMMIT })
for (const file of ['mnn.cjs', 'packedWeights.cjs', 'MNN-LICENSE.txt']) {
  assert.ok(extractFile(archive, join(folder, file)).length > 0)
}
assert.ok(extractFile(archive, join('out', 'main', 'foliaNative.js')).length > 0)
assert.ok(!listPackage(archive).some(v => v.endsWith('-wgsl.bin')))
console.log('PASS packaged MNN', meta)
