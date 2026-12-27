// Generate a factual lookup table from a local Subtitle Edit checkout. No network access.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (!process.argv[2]) throw Error('Usage: node scripts/index-subtitle-formats.mjs <SubtitleEdit checkout>')
const repo = resolve(process.argv[2])
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
const sha = git('rev-parse', 'HEAD')
const folder = 'src/libse/SubtitleFormats'
if (git('status', '--porcelain', '--', folder)) throw Error('Reference files have local changes')
const url = 'https://github.com/SubtitleEdit/subtitleedit/blob/' + sha + '/' + folder + '/'
// Use Git's exact spelling even on a case-insensitive checkout.
const paths = new Map()
for (const name of git('ls-tree', '--name-only', 'HEAD:' + folder).split(/\r?\n/)) {
  if (!name.endsWith('.cs')) continue
  const key = name.toLowerCase()
  if (paths.has(key)) throw Error('Ambiguous file name: ' + name)
  paths.set(key, name)
}
const filename = (id) => {
  const stem = id === 'FinalCutProTestXml' ? 'FinalCutProTextXml' : id
  const name = paths.get(stem.toLowerCase() + '.cs')
  if (!name) throw Error('Cannot locate source for ' + id)
  return name
}
const read = (id) => readFileSync(join(repo, folder, filename(id)), 'utf8')
const registry = read('SubtitleFormat')
const binary = registry.indexOf('static SubtitleFormat[] GetBinaryFormats(')
const other = registry.indexOf('static SubtitleFormat[] GetTextOtherFormats(')
if (binary < 0 || other < binary) throw Error('Registry layout changed')
const formats = new Map()
for (const match of registry.matchAll(/^\s*new (\w+)(?:\(\)| \{ BatchMode = batchMode \})\s*,/gm)) {
  const id = match[1]
  if (formats.has(id) && (match.index < binary || match.index >= other)) continue
  let src = read(id)
  let base = src.match(/class \w+ : (\w+)/)?.[1]
  if (base && base !== 'SubtitleFormat' && !/string Extension =>/.test(src)) src += '\n' + read(base)
  let name =
    src.match(/string Name => "([^"]+)"/)?.[1] ?? src.match(/string NameOfFormat =>? "([^"]+)"/)?.[1]
  if (src.includes(' + FcpXmlVersion;')) name += src.match(/FcpXmlVersion = "([\d.]+)"/)?.[1] || '1.5'
  let ext = src.match(/string Extension => "([^"]+)"/)?.[1]
  const configured = !ext && src.includes('string Extension => Configuration.Settings.SubtitleSettings.')
  if (configured) ext = id === 'MPlayer2' ? '.txt' : '.xml'
  if (!name || !ext) throw Error('Unrecognized declaration in ' + id)
  if (!ext.startsWith('.')) ext = '.' + ext
  const alt = src.match(/AlternateExtensions => new List<string>\s*\{([^}]+)\}/)?.[1] || ''
  const exts = new Set([ext, ...Array.from(alt.matchAll(/"([^"]+)"/g), (m) => m[1])])
  const group = /^(UnknownSubtitle|JsonTypeOnlyLoad)/i.test(id)
    ? 3
    : match.index >= other
      ? 2
      : match.index >= binary
        ? 1
        : 0
  formats.set(id, { name: name.trim(), id, exts: [...exts], configured, group })
}
const records = [...formats.values()]
const extensions = new Set(records.flatMap((r) => r.exts.map((e) => e.toLowerCase())))
const titles = [
  '通用注册表中的具名条目',
  '二进制格式注册表',
  '其他导入与图像交换条目',
  '未定名或仅有样本编号的解析规则'
]
const out = [
  '# 字幕格式与扩展名检索表',
  '',
  '返回[全球歌词与字幕格式指南](lyrics-subtitle-formats.md)。本页可搜索全部扩展名。通用格式按名称列在下方，二进制格式、图像交换和未定名规则见[补充检索表](subtitle-format-index-special.md)。',
  '',
  '本表从 [Subtitle Edit 注册表](' +
    url +
    'SubtitleFormat.cs) 的三个入口提取 **' +
    records.length +
    ' 个解析器条目**，合并重复注册的同一类，按小写去重后涉及 **' +
    extensions.size +
    ' 种扩展名**。版本、软件方言和样本识别规则各占一行。这个数量不能用作全球独立标准数量或轻音支持数量。',
  '',
  '应用选择器已纳入这里列出的后缀。请用[字幕兼容性实测](../parity/caption-compatibility.md)核对正文、起止时间和测试范围，用[使用说明](../architecture/media-implementation.md)查看位图与媒体内嵌轨的支持条件。',
  '',
  '每项依次列出主后缀及别名、格式名称和解析器类名。按名称排列，带 ＊ 的主后缀可在上游设置中修改，此处采用该版本默认值。同名后缀需检查内容和配套文件。最后一组单列未知来源样本，便于排查旧档。',
  '',
  '数据版本为 [' +
    sha.slice(0, 12) +
    '](https://github.com/SubtitleEdit/subtitleedit/commit/' +
    sha +
    ')。使用干净的同版本源码，执行 `node scripts/index-subtitle-formats.mjs <本地源码目录>` 可复核。只读取格式声明，不执行上游程序。',
  ''
]
const supplement = [
  '# 字幕检索 · 二进制、图像交换与未定名规则',
  '',
  '返回[通用格式和版本说明](subtitle-format-index.md)。同一后缀可能有多条解析规则，点击格式名可查看固定版本的实现。',
  ''
]
for (const [group, title] of titles.entries()) {
  const rows = records
    .filter((r) => r.group === group)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id.localeCompare(b.id, 'en'))
  const heading = title + '（' + rows.length + '）'
  const page = group === 0 ? out : supplement
  // Use distinct fragments. GitHub's file navigation keeps the previous scroll position for identical hashes.
  const anchor = group === 0 ? '' : 'detail-' + title + rows.length
  if (group !== 0) {
    const suffixes = [...new Set(rows.flatMap((row) => row.exts.map((ext) => ext.toLowerCase())))]
    const link = 'subtitle-format-index-special.md#' + anchor
    out.push('## ' + heading, '', '[查看' + title + '](' + link + ')。', '')
    if (suffixes.length) out.push('后缀包括 ' + suffixes.sort().join('、') + '。', '')
  }
  const destination = anchor ? '<a name="' + anchor + '"></a>' : ''
  page.push('## ' + destination + heading, '')
  for (const { name, id, exts, configured } of rows) {
    const label = name.replace(/[\\[\]|<>]/g, '\\$&')
    const suffixes = exts.map((ext, i) => '`' + ext + '`' + (i === 0 && configured ? '＊' : '')).join('、')
    page.push('- ' + suffixes + ' [' + label + '](' + url + filename(id) + ') `' + id + '`')
  }
  page.push('')
}
const target = fileURLToPath(new URL('../docs/guides/subtitle-format-index.md', import.meta.url))
const extra = fileURLToPath(new URL('../docs/guides/subtitle-format-index-special.md', import.meta.url))
writeFileSync(target, out.join('\n'))
writeFileSync(extra, supplement.join('\n'))
console.log(records.length, 'entries,', extensions.size, 'extensions')
