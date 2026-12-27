import { javaRoot } from './java-root.mjs'
// Import only the upstream files recorded in the reference Git tree.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
const root = javaRoot() + '/',
  r = 'src/main/resources/'
const read = (file) => fs.readFileSync(root + file, 'utf8')
const files = execFileSync(
  'git',
  [
    '-C',
    root,
    'ls-files',
    '-z',
    '--',
    'third-party/folia/mods',
    'theme',
    r + 'gstreamer',
    r + 'META-INF/lightmusic',
    'icon/brand',
    'LICENSE'
  ],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter((file) => file && file !== r + 'META-INF/lightmusic/NOTICE.md')
for (const file of files) {
  const dest = file.startsWith(r)
    ? 'resources/' + file.slice(r.length).replace('META-INF/lightmusic', 'legal')
    : file.startsWith('theme/') || file.startsWith('icon/')
      ? 'resources/' + file
      : file
  fs.mkdirSync(dest.split('/').slice(0, -1).join('/') || '.', { recursive: true })
  fs.copyFileSync(root + file, dest)
}
for (const line of read(r + 'gstreamer/runtime.sha256')
  .trim()
  .split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue
  const [sum, file] = line.split('  ')
  if (
    crypto
      .createHash('sha256')
      .update(fs.readFileSync('resources/gstreamer/' + file))
      .digest('hex') !== sum
  )
    throw Error(file)
}
const lang = (code) =>
  Object.fromEntries(
    read(r + 'i18n/messages_' + code + '.properties')
      .split(/\r?\n/)
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
  )
const cn = lang('zh_CN'),
  en = lang('en')
const pkg = 'src/main/java/net/doge/'
const styles = Array.from(
  read(pkg + 'ui/lyrics/LyricListStyle.java').matchAll(/\("([^"]+)",\s*"([^"]+)"\)/g),
  ([, id, k]) => ({ id, zh: cn[k], en: en[k] })
)
const themePresentation = {
  default: {
    category: 'base',
    recommendedFor: ['home', 'player', 'lyrics', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: true,
    imagePosition: '50% 50%'
  },
  day: {
    category: 'base',
    recommendedFor: ['home', 'player'],
    contrastLevel: 'AAA',
    dynamicBackground: true,
    imagePosition: '50% 50%',
    colors: { accent: '#316ED0' }
  },
  night: {
    category: 'base',
    recommendedFor: ['player', 'lyrics', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: true,
    imagePosition: '50% 44%'
  },
  spring: {
    category: 'season',
    recommendedFor: ['home', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 48%'
  },
  summer: {
    category: 'season',
    recommendedFor: ['home', 'player'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  },
  autumn: {
    category: 'season',
    recommendedFor: ['player', 'home'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 52%'
  },
  winter: {
    category: 'season',
    recommendedFor: ['lyrics', 'player'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 46%'
  },
  pinkParadise: {
    category: 'landscape',
    recommendedFor: ['home', 'lyrics'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 46%'
  },
  minimalism: {
    category: 'landscape',
    recommendedFor: ['home', 'player'],
    contrastLevel: 'AAA',
    dynamicBackground: true,
    imagePosition: '50% 50%'
  },
  abstractLandscape: {
    category: 'landscape',
    recommendedFor: ['player', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  },
  sunsetOcean: {
    category: 'landscape',
    recommendedFor: ['home', 'player'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 52%'
  },
  starrySunset: {
    category: 'landscape',
    recommendedFor: ['lyrics', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 44%'
  },
  coniferousForest: {
    category: 'landscape',
    recommendedFor: ['home', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  },
  she: {
    category: 'landscape',
    recommendedFor: ['lyrics', 'home'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 48%'
  },
  luming: {
    category: 'landscape',
    recommendedFor: ['player', 'lyrics'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  },
  yourName: {
    category: 'landscape',
    recommendedFor: ['lyrics', 'home'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 46%'
  },
  deepSea: {
    category: 'landscape',
    recommendedFor: ['player', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  },
  brook: {
    category: 'landscape',
    recommendedFor: ['home', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 54%'
  },
  happyNewYear: {
    category: 'festival',
    recommendedFor: ['home', 'island'],
    contrastLevel: 'AAA',
    dynamicBackground: false,
    imagePosition: '50% 50%'
  }
}
const themes = JSON.parse(read('theme/presets.json')).presets.map((t) => ({
  ...t,
  ...themePresentation[t.id],
  colors: { ...t.colors, ...themePresentation[t.id]?.colors },
  zh: cn['theme.builtin.' + t.nameKey],
  en: en['theme.builtin.' + t.nameKey],
  image: files
    .find((x) => x.startsWith('theme/images/' + t.image + '.'))
    .split('/')
    .pop()
}))
// Electron tracks the Folia snapshot independently of the Java resource bundle.
if (!styles.some((style) => style.id === 'tune'))
  styles.splice(1, 0, { id: 'tune', zh: '调谐', en: 'Tune' })
// Keep Electron-only stages and their stable order when syncing Java themes.
const desktopStyles = JSON.parse(fs.readFileSync('src/shared/catalog.json', 'utf8')).styles
const imported = new Map(styles.map(s => [s.id, s]))
const desktopIds = new Set(desktopStyles.map(s => s.id))
if (desktopIds.size !== desktopStyles.length || styles.some(s => !desktopIds.has(s.id)))
  throw Error('Unexpected lyric style IDs. Reconcile src/shared/catalog.json before importing.')
if (styles.length !== 58 || imported.size !== styles.length || themes.length !== 19 || styles.some((x) => !x.zh))
  throw Error(JSON.stringify(styles))
fs.mkdirSync('src/shared', { recursive: true })
fs.writeFileSync('src/shared/catalog.json', JSON.stringify({ themes, styles: desktopStyles.map(s => imported.get(s.id) ?? s) }, null, 2) + '\n')
fs.mkdirSync('docs', { recursive: true })
const groups = Array.from(
  read(pkg + 'catalog/source/SourceSupported.java').matchAll(/int\[\] (\w+)\s*=\s*\{([^}]+)\}/g),
  ([, key, group]) => [key, Array.from(group.matchAll(/NetResourceSource\.(\w+)/g), (m) => m[1])]
)
const sources = Array.from(
  read(pkg + 'catalog/source/NetResourceSource.java').matchAll(/int (\w+) = (\d+);/g),
  ([, key, i]) => [key, i]
)
// Only the ID list belongs to the importer. The version index and its anchors are edited by hand.
const sourceIndex = 'docs/architecture/sources.md'
const page = fs.readFileSync(sourceIndex, 'utf8').replaceAll('\r', '')
const begin = '<!-- java-sources:start -->'
const end = '<!-- java-sources:end -->'
const before = page.indexOf(begin)
const after = page.indexOf(end)
if (before < 0 || after <= before || page.lastIndexOf(begin) !== before || page.lastIndexOf(end) !== after)
  throw Error('Invalid Java source index markers')
if (!sources.length || !groups.length) throw Error('Empty Java source capabilities')
const capabilities = sources.map(([key, id]) => {
  const names = groups.filter(([, group]) => group.includes(key)).map(([name]) => name)
  return '- ID **' + id + '**\n  - 来源 ' + key + ' ' + (cn['source.' + key] || '全部') +
    '\n  - 原版能力 ' + names.join('、')
})
fs.writeFileSync(sourceIndex, page.slice(0, before) + begin + '\n\n' + capabilities.join('\n') + '\n\n' + page.slice(after))
console.log(files.length, styles.length, themes.length, sources.length)
