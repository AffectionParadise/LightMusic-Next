import { spawn } from 'node:child_process'
import { delimiter, join } from 'node:path'

// Explicit --java only. The Java process can call third-party link providers.
// Pass public catalogue IDs in memory and retain only scheme / failure type.
export async function compareJava(rows) {
  if (!rows.length) return
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  const root = process.env.LIGHTMUSIC_JAVA_ROOT || 'LightMusic-Java'
  const classpath = ['classes', 'runtime-lib/*'].map((path) => join(root, 'target', path)).join(delimiter)
  const child = spawn(
    java,
    ['-Djava.awt.headless=true', '-Dfile.encoding=UTF-8', '-cp', classpath, 'tests/MediaReference.java'],
    {
      windowsHide: true,
      timeout: 110000,
      stdio: ['pipe', 'pipe', 'pipe']
    }
  )
  let raw = ''
  child.stdout.on('data', (data) => {
    raw += data
  })
  child.stderr.resume()
  const done = new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error('Java reference failed (' + code + ')'))
    )
    child.stdin.on('error', reject)
  })
  child.stdin.end(rows.join('\n') + '\n')
  await done
  const results = raw.split(/\r?\n/).filter((row) => /^REFERENCE [A-Z]{2}\.(mv|song) \w+$/.test(row))
  for (const line of results.sort()) console.log(line)
  if (results.length !== rows.length) throw Error('Incomplete Java media reference')
}
