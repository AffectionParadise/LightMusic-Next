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
const filename = (id) => (id === 'FinalCutProTestXml' ? 'FinalCutProTextXml' : id) + '.cs'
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
  '返回[全球歌词与字幕格式指南](lyrics-subtitle-formats.md)。在本页搜索扩展名、工具名或格式名，点击名称可查看对应实现。',
  '',
  '本表从 [Subtitle Edit 注册表](' +
    url +
    'SubtitleFormat.cs) 的三个入口提取 **' +
    records.length +
    ' 个解析器条目**，合并重复注册的同一类，按小写去重后涉及 **' +
    extensions.size +
    ' 种扩展名**。版本、软件方言和样本识别规则各占一行。这个数量不能用作全球独立标准数量或轻音支持数量。',
  '',
  '第一列按名称排列。第二列先列主后缀，再列实现明确声明的别名。带 ＊ 的主后缀可在上游设置中修改，表中采用该版本默认值。同名后缀需检查内容和配套文件。最后一组单列未知来源样本，便于排查旧档。',
  '',
  '数据版本为 [' +
    sha.slice(0, 12) +
    '](https://github.com/SubtitleEdit/subtitleedit/commit/' +
    sha +
    ')。使用干净的同版本源码，执行 `node scripts/index-subtitle-formats.mjs <本地源码目录>` 可复核。只读取格式声明，不执行上游程序。',
  ''
]
for (const [group, title] of titles.entries()) {
  const rows = records
    .filter((r) => r.group === group)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id.localeCompare(b.id, 'en'))
  out.push(
    '## ' + title + '（' + rows.length + '）',
    '',
    '| 名称及来源 | 扩展名 | 解析器 |',
    '| --- | --- | --- |'
  )
  for (const { name, id, exts, configured } of rows) {
    const label = name.replace(/[\\[\]|<>]/g, '\\$&')
    const suffixes = exts.map((ext, i) => '`' + ext + '`' + (i === 0 && configured ? '＊' : '')).join('、')
    out.push('| [' + label + '](' + url + filename(id) + ') | ' + suffixes + ' | `' + id + '` |')
  }
  out.push('')
}
const target = fileURLToPath(new URL('../docs/guides/subtitle-format-index.md', import.meta.url))
writeFileSync(target, out.join('\n'))
console.log(records.length, 'entries,', extensions.size, 'extensions')
