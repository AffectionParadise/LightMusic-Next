import { afterAll, expect, it } from 'vitest'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { embeddedCover } from '../../src/services/media/embeddedCover'
const dir = await mkdtemp(join(tmpdir(), 'lightmusic-art-'))
afterAll(() => rm(dir, { recursive: true, force: true }))
const file = join(dir, '封面.M4A')
const png = await readFile('resources/theme/images/default.png')
function atom(name: string, data: Buffer, extended = false) {
  const header = Buffer.alloc(extended ? 16 : 8)
  header.writeUInt32BE(extended ? 1 : 8 + data.length)
  header.write(name, 4)
  if (extended) header.writeBigUInt64BE(BigInt(data.length + 16), 8)
  return Buffer.concat([header, data])
}
function art(data: Buffer) {
  const tag = Buffer.alloc(8)
  tag.writeUInt32BE(13) // incorrect JPEG label on the PNG payload
  return atom('data', Buffer.concat([tag, data]))
}
it.each([true, false])(
  'walks extended-size atoms and skips invalid pictures (full meta %s)',
  async (full) => {
    const ilst = atom('ilst', atom('covr', Buffer.concat([art(Buffer.alloc(20)), art(png)])))
    const meta = atom('meta', full ? Buffer.concat([Buffer.alloc(4), ilst]) : ilst)
    const payload = Buffer.concat([
      atom('mdat', Buffer.alloc(4096)),
      atom('moov', atom('udta', meta), true)
    ])
    await writeFile(file, payload)
    const cover = await embeddedCover(file, dir)
    expect(cover).toMatch(/^light:\/\/cover\/[a-f0-9]{64}\.png$/)
    expect((await readFile(join(dir, cover!.split('/').at(-1)!))).equals(png)).toBe(true)
    expect((await readFile(file)).equals(payload)).toBe(true)
  }
)
it('retains large front artwork and does not let a broken front obscure valid artwork', async () => {
  const big = Buffer.concat([png, Buffer.alloc(8 * 1024 * 1024)])
  const cover = await embeddedCover(file, dir, [{ data: png }, { type: 'Cover (front)', data: big }])
  expect((await readFile(join(dir, cover!.split('/').at(-1)!))).equals(big)).toBe(true)
  const alternate = await embeddedCover('x.flac', dir, [
    { data: png },
    { type: 'Cover (front)', data: Buffer.alloc(200) }
  ])
  expect(alternate).toMatch(/\.png$/)
})
it('ignores truncated atoms and never searches audio payloads as metadata', async () => {
  const truncated = atom('moov', atom('covr', art(png))).subarray(0, 25)
  await writeFile(file, Buffer.concat([atom('mdat', atom('covr', art(png))), truncated]))
  expect(await embeddedCover(file, dir)).toBeUndefined()
})
