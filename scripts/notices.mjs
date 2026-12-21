import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
const roots = [
  ...Object.keys(manifest.dependencies),
  'react',
  'react-dom',
  '@tanstack/react-virtual',
  'lucide-react',
  'marked',
  // Dependencies bundled in the local Folia renderer, including its lazy stages.
  'pixi.js',
  'three',
  'twgl.js',
  'framer-motion',
  'zustand',
  'i18next',
  'react-i18next',
  'react-colorful',
  'react-window',
  '@chenglou/pretext',
  '@paper-design/shaders',
  '@paper-design/shaders-react',
  '@react-three/fiber',
  'tailwindcss',
  'budoux',
  '@applemusic-like-lyrics/lyric',
  '@applemusic-like-lyrics/ttml',
  '@coderline/alphatab',
  'cbor2',
  'mdb-reader',
  'smol-toml',
  '@xmldom/xmldom',
  'dexie',
  'blueimp-md5',
  'fflate',
  'music-metadata',
  'hls.js',
  'jassub',
  'opencc-js',
  'opensheetmusicdisplay',
  'pinyin-pro',
  'wanakana',
  'zod',
  'electron'
]
const sections = new Map()
function collect(name, parent = '.') {
  let folder = parent,
    dir
  for (;;) {
    dir = join(folder, 'node_modules', name)
    if (existsSync(join(dir, 'package.json'))) break
    if (folder === '.') return
    folder = dirname(folder)
  }
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const key = pkg.name + '@' + pkg.version
  if (sections.has(key)) return
  const licenses = readdirSync(dir, { withFileTypes: true }).filter(
    (f) => f.isFile() && /^(licen[cs]e|copying|notice|third_party_licenses)([._-].*)?$/i.test(f.name)
  )
  const content = licenses.map((f) => readFileSync(join(dir, f.name), 'utf8')).join('\n')
  sections.set(key, key + ' · ' + String(pkg.license || 'See upstream terms') + '\n' + content)
  if (name !== 'electron') for (const dep of Object.keys(pkg.dependencies || {})) collect(dep, dir)
}
for (const key of roots) collect(key)
writeFileSync(
  'resources/legal/JS-NOTICES.txt',
  Array.from(sections.values()).sort().join('\n\n----------------------------------------------\n\n')
)
console.log(sections.size, 'dependency notices')
