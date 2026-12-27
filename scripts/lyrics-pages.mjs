import { load } from 'cheerio'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const guides = new URL('../docs/guides/', import.meta.url)
const read = (file) => readFileSync(new URL(file, guides))
const clips = ['words', 'line', 'duet']

// Derive the opening still from each independent VP8 frame. It travels with the HTML even on a slow link.
function still(data) {
  const offset = data.indexOf('ANMF')
  if (offset < 0 || data.toString('ascii', offset + 24, offset + 28) !== 'VP8 ')
    throw Error('Expected independent WebP frame')
  const chunk = data.subarray(offset + 24, offset + 8 + data.readUInt32LE(offset + 4))
  const header = Buffer.from('RIFF    WEBP')
  header.writeUInt32LE(chunk.length + 4, 4)
  return Buffer.concat([header, chunk]).toString('base64')
}

// No blanket copy of docs, build outputs, or the caller's working directory.
export function createLyricsPages(out) {
  let html = read('lyrics-watch.html').toString('utf8').replaceAll('\r\n', '\n')
  const published = new Map()
  const posters = {}
  for (const name of clips) {
    for (const ext of ['.webp', '-lite.webp', '.mp4', '-lite.mp4']) {
      const file = name + ext,
        buf = read('clips/' + file)
      const hash = createHash('sha256').update(buf).digest('hex')
      if (!html.replace(/\s+/g, '').includes("'" + file + "':[" + buf.length + ",'" + hash + "'"))
        throw Error('Update viewer manifest for ' + file)
      published.set('clips/' + file, buf)
      if (ext === '-lite.webp') posters[name] = still(buf)
    }
  }
  const empty = /<script id="posters" type="application\/json">\s*\{\}\s*<\/script>/
  if (!empty.test(html)) throw Error('Missing poster slot')
  html = html.replace(
    empty,
    '<script id="posters" type="application/json">' + JSON.stringify(posters) + '</script>'
  )
  published.set('index.html', html)

  // Match the page's serialization (HTML5 parser, before UI state or any downloaded media).
  const markup = '<!doctype html>\n' + load(html)('html').prop('outerHTML')
  const hash = createHash('sha256').update(markup).digest('hex')
  const worker = read('lyrics-watch-sw.js').toString('utf8').replaceAll('\r\n', '\n')
  const slot = "const shellHash = ''"
  if (!worker.includes(slot)) throw Error('Missing shell digest slot')
  published.set('lyrics-watch-sw.js', worker.replace(slot, "const shellHash = '" + hash + "'"))
  published.set('.nojekyll', '')
  mkdirSync(out)
  mkdirSync(join(out, 'clips'))
  for (const [name, contents] of published) writeFileSync(join(out, name), contents, { flag: 'wx' })
  return [...published.keys()]
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('Usage: node scripts/lyrics-pages.mjs <new-directory>')
  console.log(createLyricsPages(resolve(process.argv[2])).join('\n'))
}
