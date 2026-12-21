import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { replay } from '../helpers/automix-replay.mjs'

// Use three locally supplied recordings. Never save the source paths or the rendered PCM.
const args = process.argv.slice(2)
const models = process.env.LIGHTMUSIC_TEST_MIX_DIR
const paths = args.filter((a) => !a.startsWith('--'))
assert.ok(models && paths.length === 3, 'Set LIGHTMUSIC_TEST_MIX_DIR and supply three local songs')
assert.ok(args.every((a) => !a.startsWith('--') || ['--matrix', '--pcm', '--mdx', '--gpu'].includes(a)))
const rows = await Promise.all(
  paths.map(async (file, index) => {
    const path = resolve(file)
    const { duration } = (await parseFile(path, { skipCovers: true, duration: true })).format
    assert.ok(duration >= 12 && duration <= 480, 'Recordings must be 12–480 seconds')
    return { path, title: String(index), artist: 'Test', album: String(index), duration }
  })
)
const matrix = args.includes('--matrix')
const outputs = matrix ? ['browser', 'shared', 'exclusive'] : ['browser']
for (const pcm of matrix ? [false, true] : [args.includes('--pcm')]) {
  await replay(
    rows,
    [
      [0, 1],
      [1, 2],
      [2, 0]
    ],
    resolve(models),
    '',
    8,
    {
      stems: true,
      neural: true,
      mdx: args.includes('--mdx'),
      gpu: args.includes('--gpu'),
      pcm,
      outputs
    }
  )
}
