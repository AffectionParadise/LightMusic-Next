import { javaRoot } from '../../scripts/java-root.mjs'
import { spawn } from 'node:child_process'
import { delimiter, join } from 'node:path'

// 仅显式传入 --java 时运行。Java 进程可能调用第三方链接服务。公开目录 ID 仅在内存中传递，
// 只保留协议或失败类型。
export async function compareJava(rows, indexed = false) {
  if (!rows.length) return
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  const root = javaRoot()
  const classpath = ['classes', 'runtime-lib/*'].map((path) => join(root, 'target', path)).join(delimiter)
  const child = spawn(
    java,
    [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      '-cp',
      classpath,
      'tests/reference/MediaReference.java',
      ...(indexed ? ['--indexed'] : [])
    ],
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
  if (indexed) {
    const values = new Map()
    for (const line of raw.split(/\r?\n/)) {
      const m = /^REFERENCE (\d+) ([A-Z]{2}\.(?:mv|song)) (\w+)$/.exec(line)
      if (m && rows[Number(m[1])]?.startsWith(m[2] + ' ')) values.set(Number(m[1]), m[3])
    }
    return rows.map((_, i) => values.get(i) || 'no-result')
  }
  const results = raw.split(/\r?\n/).filter((row) => /^REFERENCE [A-Z]{2}\.(mv|song) \w+$/.test(row))
  for (const line of results.sort()) console.log(line)
  if (results.length !== rows.length) throw Error('Incomplete Java media reference')
}
