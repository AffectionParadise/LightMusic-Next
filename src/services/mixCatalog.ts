import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
// HyPlayer Nightday model catalog. Never load arbitrary graphs supplied by media.
export const files = [
  ['beat_this.onnx', 190649026, '1337dc6c21257ed6b803418efc320df42b5d8eb296ef16648ef60457cd4b9e55'],
  ['skey.onnx', 324536, '50bac66d5b02868afad07a0b159f08495cc3f5d8492654587e828ed4686412b1'],
  ['UVR-MDX-NET-Voc_FT.onnx', 66762490, '534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111'],
  ['mel-filterbank.bin', 262656, '1ee975d96f44ccf2c3bfe37825c1c1f0b089f5703c7a12a84b1f0a3bce004533'],
  ['htdemucs-wgsl.bin', 91838176, '27d5331a74a4e23b18172b3d59d0378e698fd79bc0d0fed3316da77e3a37d8d1'],
  ['beat_this-wgsl.bin', 41102271, '6365ae5ba2e42922772da01fbfd0bde8dd20b7362a679018e78a5f251fe8a967']
] as const
export async function verified(dir: string, index: number) {
  const [name, size, digest] = files[index]
  const path = join(dir, name)
  const info = await lstat(path)
  if (!info.isFile() || info.size !== size) throw Error('Model size')
  const bytes = await readFile(path)
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Model identity')
  return bytes
}
