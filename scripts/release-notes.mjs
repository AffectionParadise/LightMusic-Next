import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const repo = 'https://github.com/AffectionParadise/LightMusic-Next'
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const hashPattern = /^[0-9a-f]{40}$/
const sections = [
  '新增功能',
  '体验改进',
  '问题修复',
  '性能优化',
  '其他改动',
  '文档与验证',
  '发布与维护',
  '合并记录'
]
const types = {
  feat: '新增功能',
  fix: '问题修复',
  perf: '性能优化',
  refactor: '体验改进',
  docs: '文档与验证',
  test: '文档与验证',
  ci: '发布与维护',
  build: '发布与维护',
  release: '发布与维护',
  chore: '发布与维护',
  merge: '合并记录'
}
function check(condition, message) {
  if (!condition) throw Error(message)
}
const read = (cwd, file) => readFileSync(join(cwd, file), 'utf8').replaceAll('\r\n', '\n')
const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  }).trimEnd()

function newer(a, b) {
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i]
  return false
}

function chinese(line) {
  const prose = line.replace(/\]\([^)]+\)/g, ']').replace(/`[^`]*`/g, '')
  return /\p{Script=Han}/u.test(prose) && !/\bEnglish\b/i.test(prose)
}

// This part also goes into the six signed manifests. It must work from a source
// archive without Git history, including on the publisher's offline machine.
export function releaseSummary(version, cwd = process.cwd()) {
  const body = read(cwd, 'docs/release.md').trimEnd()
  const [first, ...lines] = body.split('\n')
  check(
    versionPattern.test(version) && first === '# LightMusic-Next ' + version,
    '发布说明标题与版本号不一致'
  )
  const sections = body.split(/^## /m).slice(1)
  for (const heading of ['本次更新', '安装与升级']) {
    const parts = sections.filter((part) => part.startsWith(heading + '\n'))
    check(
      parts.length === 1 &&
        parts[0]
          .split('\n')
          .slice(1)
          .some((line) => !line.startsWith('#') && chinese(line)),
      '请填写一段中文的「' + heading + '」说明'
    )
  }
  for (const [i, line] of lines.entries()) {
    check(!line.trim() || chinese(line), '发布说明第 ' + (i + 2) + ' 行需要使用中文')
  }
  const notes = body + '\n\n[查看逐条提交说明](' + repo + '/releases/tag/v' + version + ')'
  check(notes.length <= 8000, '客户端更新摘要超过 8000 个字符，请将细节放入逐条提交说明')
  return { body, notes }
}

function entry(commit, override) {
  const prefix = /^([a-z]+)(?:\([^()\r\n]*\))?!?:\s*/i
  const kind = commit.subject.match(prefix)?.[1].toLowerCase()
  const fallback = commit.merge ? '合并记录' : Object.hasOwn(types, kind) ? types[kind] : '其他改动'
  const record = override === undefined ? [fallback, commit.subject.replace(prefix, '')] : override
  const error = '请在 docs/release-changes.json 中为 ' + commit.sha + ' 填写分类和具体的中文说明'
  check(Array.isArray(record) && record.length === 2 && sections.includes(record[0]), error)
  const [section, description] = record
  check(
    typeof description === 'string' &&
      chinese(description) &&
      !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|https?:\/\/|[a-z]:[\\/]|@/iu.test(description),
    error
  )
  // A Git subject is plain text, never markup, a mention or an executable workflow command.
  const text = description
    .trim()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\`*_[\]~|#]/g, '\\$&')
  return { section, text, sha: commit.sha }
}

export function releaseNotes(cwd = process.cwd(), final = false) {
  const { version } = JSON.parse(read(cwd, 'package.json'))
  const { baseTag, baseCommit, entries } = JSON.parse(read(cwd, 'docs/release-changes.json'))
  check(
    typeof baseTag === 'string' &&
      baseTag.startsWith('v') &&
      versionPattern.test(baseTag.slice(1)) &&
      hashPattern.test(baseCommit),
    '上一版标签或提交号无效'
  )
  check(entries && typeof entries === 'object' && !Array.isArray(entries), '逐条说明必须按完整提交号登记')
  const { body } = releaseSummary(version, cwd)
  const draft = version === baseTag.slice(1)
  check(newer(version, baseTag.slice(1)) || (draft && !final), '发布版本必须高于上一正式版 ' + baseTag)
  check(
    git(cwd, 'rev-parse', '--is-shallow-repository') === 'false',
    '请获取完整 Git 历史和标签后再生成发布说明'
  )
  const head = git(cwd, 'rev-parse', '--verify', 'HEAD')
  const tags = git(cwd, 'tag', '--list', '--merged', head, 'v*').split('\n')
  const tagCommit = (tag) => git(cwd, 'rev-parse', '--verify', 'refs/tags/' + tag + '^{commit}')
  const basePresent = git(cwd, 'tag', '--list', baseTag) === baseTag
  check(!final || basePresent, '正式发布前请获取标签 ' + baseTag)
  if (basePresent) check(tagCommit(baseTag) === baseCommit, baseTag + ' 与登记的提交号不一致')
  if (final && git(cwd, 'tag', '--list', 'v' + version)) {
    check(tagCommit('v' + version) === head, '发行标签没有指向当前构建提交')
  }
  for (const tag of tags) {
    const value = tag.slice(1)
    if (
      versionPattern.test(value) &&
      newer(value, baseTag.slice(1)) &&
      (value !== version || tagCommit(tag) !== head)
    )
      throw Error('发现更新的正式标签 ' + tag + '，请先核对发布范围')
  }
  check(git(cwd, 'merge-base', baseCommit, head) === baseCommit, '上一版提交不在本次构建的历史中')
  // Topological order includes side branches and merge commits. NUL delimiters
  // keep punctuation, pipes and non-ASCII text in the correct record.
  const range = baseCommit + '..' + head
  const raw = git(
    cwd,
    'log',
    '-z',
    '--no-show-signature',
    '--encoding=UTF-8',
    '--topo-order',
    '--reverse',
    '--format=%H%x00%P%x00%s',
    range
  )
  const fields = raw.split('\0')
  const commits = []
  for (let i = 0; i < fields.length - 1; i += 3) {
    const [sha, parents, subject] = fields.slice(i, i + 3)
    check(hashPattern.test(sha) && subject !== undefined, '提交记录格式无效')
    commits.push({ sha, merge: parents.includes(' '), subject })
  }
  const coverage = new Set(commits.map((c) => c.sha))
  check(
    coverage.size === Number(git(cwd, 'rev-list', '--count', range)) && coverage.size === commits.length,
    '提交清单与 Git 范围不一致'
  )
  for (const key of Object.keys(entries)) check(coverage.has(key), '逐条说明含有范围外的提交 ' + key)
  check(!final || commits.length > 0, '本次没有可发布的提交')
  const changes = commits.map((commit) => entry(commit, entries[commit.sha]))
  const lines = [
    draft ? '# LightMusic-Next · 待发布' : body,
    '',
    '## 逐条变更',
    '',
    '[' +
      baseTag +
      ' 至 ' +
      head.slice(0, 10) +
      '](' +
      repo +
      '/compare/' +
      baseTag +
      '...' +
      head +
      ') · 共 ' +
      changes.length +
      ' 次提交'
  ]
  let width = 10
  while (new Set(commits.map(({ sha }) => sha.slice(0, width))).size < commits.length) width++
  for (const title of sections) {
    const items = changes.filter((e) => e.section === title)
    if (!items.length) continue
    lines.push('', '### ' + title + '（' + items.length + '）', '')
    for (const { text, sha } of items)
      lines.push('- ' + text + ' [`' + sha.slice(0, width) + '`](' + repo + '/commit/' + sha + ')')
  }
  return { markdown: lines.join('\n') + '\n', count: changes.length, baseTag, head, draft, basePresent }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  check(!args.length || (args.length === 1 && args[0] === '--final'), '仅支持 --final 参数')
  const result = releaseNotes(process.cwd(), args.includes('--final'))
  mkdirSync('dist', { recursive: true })
  writeFileSync('dist/release-notes.md', result.markdown)
  if (!result.basePresent)
    console.warn('本地缺少上一版标签，预览使用登记的完整提交号。正式发布将核对标签。')
  console.log(
    (result.draft ? '待发布预览' : '发布说明') +
      ' · ' +
      result.baseTag +
      ' 至 ' +
      result.head.slice(0, 10) +
      ' · ' +
      result.count +
      ' 次提交 · dist/release-notes.md'
  )
}
