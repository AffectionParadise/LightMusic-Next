import { createHash } from 'node:crypto'
import { createReadStream, linkSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import update from '../resources/update.cjs'

// Use only the exact archives tested by the native jobs. Keep local artifact names intact.
const output = join('dist', 'release')
mkdirSync(output)
async function stage(file, releaseFile) {
  const archive = join('dist', file)
  const stat = lstatSync(archive)
  if (!stat.isFile() || !stat.size) throw Error('Invalid archive: ' + file)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(archive)) hash.update(chunk)
  const sum = hash.digest('hex')
  if (readFileSync(archive + '.sha256', 'utf8').trimEnd() !== sum + '  ' + file)
    throw Error('Checksum mismatch: ' + file)
  const dest = join(output, releaseFile)
  linkSync(archive, dest)
  writeFileSync(dest + '.sha256', sum + '  ' + releaseFile + '\n', { flag: 'wx' })
  console.log(releaseFile, sum)
}

for (const platform of ['win32', 'darwin', 'linux'])
  for (const arch of ['x64', 'arm64']) {
    const { file, releaseFile } = update.target(platform, arch)
    await stage(file, releaseFile)
  }
await stage('LightMusic-Next-source.zip', 'LightMusic-Next-source.zip')
