import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { releaseNotes, releaseSummary } from '../../scripts/release-notes.mjs'

function fixture(t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-release-'))
  t.after(() => tmp.remove())
  const cwd = tmp.path
  const write = (name, content) => writeFileSync(join(cwd, name), content)
  mkdirSync(join(cwd, 'docs'))
  const summary =
    '# LightMusic-Next 1.1.0\n\n## 安装与升级\n\n升级前请备份曲库。\n\n## 本次更新\n\n- 修正队列顺序。'
  write('package.json', JSON.stringify({ version: '1.1.0' }))
  write('docs/release.md', summary.replaceAll('\n', '\r\n'))
  return { cwd, write, summary }
}
function history(t) {
  const fixtureFiles = fixture(t)
  const { cwd, write } = fixtureFiles
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgSign=false',
        '-c',
        'tag.gpgSign=false',
        ...args
      ],
      { cwd, encoding: 'utf8', windowsHide: true, input: '' }
    ).trim()
  git('init', '-q', '--object-format=sha1')
  const tree = git('mktree')
  const commit = (subject, ...parents) =>
    git('commit-tree', tree, '-m', subject, ...parents.flatMap((p) => ['-p', p]))
  const base = commit('上一版不应重复出现')
  git('tag', '-a', 'v1.0.0', '-m', '上一版', base)
  const head = (sha) => git('update-ref', 'HEAD', sha)
  const changes = (entries = {}, baseTag = 'v1.0.0', baseCommit = base) =>
    write('docs/release-changes.json', JSON.stringify({ baseTag, baseCommit, entries }))
  changes()
  return { ...fixtureFiles, changes, git, commit, head, base }
}

test('逐项核对提交类型、历史标题、分类顺序和提交链接，正文不进入发布说明', (t) => {
  const { cwd, commit, head, base } = history(t)
  const cases = [
    ['ci', '检查发布工作流', '发布与维护'],
    ['feat(queue)', '支持队列多选', '新增功能'],
    ['fix', '修复启动空白', '问题修复'],
    ['perf(search)', '减少搜索请求', '性能优化'],
    ['refactor', '统一菜单布局', '体验改进'],
    ['docs', '补充文档', '文档与验证'],
    ['test(queue)', '验证队列顺序', '文档与验证'],
    ['build', '更新构建依赖', '发布与维护'],
    ['release', '准备发行清单', '发布与维护'],
    ['chore', '整理维护脚本', '发布与维护'],
    ['merge', '合入播放改动', '合并记录'],
    ['', '旧版中文标题', '其他改动'],
    ['style', '历史样式改动', '其他改动']
  ]
  let tip = base
  const expected = new Map()
  const repo = 'https://github.com/AffectionParadise/LightMusic-Next'
  for (const [prefix, title, section] of cases) {
    const subject = prefix ? prefix + ': ' + title : title
    tip = commit(subject + '\n\n内部验证细节。', tip)
    if (!expected.has(section)) expected.set(section, [])
    const link = '[`' + tip.slice(0, 10) + '`](' + repo + '/commit/' + tip + ')'
    expected.get(section).push('- ' + title + ' ' + link)
  }
  head(tip)
  const { markdown, count } = releaseNotes(cwd)
  assert.equal(count, cases.length)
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
  const groups = markdown.trimEnd().split('\n\n### ').slice(1)
  assert.equal(groups.length, sections.length)
  for (const [index, section] of sections.entries()) {
    const items = expected.get(section)
    assert.equal(groups[index], section + '（' + items.length + '）\n\n' + items.join('\n'))
  }
  assert.doesNotMatch(markdown, /内部验证细节/)
  assert.equal(releaseNotes(cwd, true).markdown, markdown)
})

test('正式版发布后切换基准，待发布预览仅列出新周期提交和补充说明', (t) => {
  const { cwd, commit, git, head, base, changes } = history(t)
  const previous = commit('release: 发布上一版', base)
  git('tag', '-a', 'v1.1.0', '-m', '新基准', previous)
  const legacy = commit('历史记录', previous)
  const tip = commit('fix(queue): 修复队列定位\n\n复测通过。', legacy)
  head(tip)
  assert.throws(() => releaseNotes(cwd), /更新的正式标签 v1\.1\.0/)
  const current = { [legacy]: ['体验改进', '保留队列选中项。'] }
  changes({ ...current, [previous]: ['发布与维护', '上一版已发布。'] }, 'v1.1.0', previous)
  assert.throws(() => releaseNotes(cwd), /范围外/)
  changes(current, 'v1.1.0', previous)
  const { markdown, count, draft } = releaseNotes(cwd)
  assert.equal(draft, true)
  assert.equal(count, 2)
  assert.match(markdown, /^# LightMusic-Next · 待发布\n\n## 逐条变更/)
  assert.ok(markdown.includes('/compare/v1.1.0...' + tip + ') · 共 2 次提交'))
  assert.match(markdown, /### 体验改进（1）\n\n- 保留队列选中项。/)
  assert.match(markdown, /### 问题修复（1）\n\n- 修复队列定位/)
  assert.doesNotMatch(markdown, /上一版|升级前请备份|历史记录|复测通过|fix\(queue\)/)
  assert.throws(() => releaseNotes(cwd, true), /高于/)
})

test('保留分支、同名提交和合并，逐个链接到完整提交号', (t) => {
  const { cwd, commit, git, base, head } = history(t)
  const first = commit('feat(queue): 调整队列顺序', base)
  const second = commit('feat(queue): 调整队列顺序', first)
  const side = commit('test: 验证 <标记> 和 [链接](内容)', base)
  const merge = commit('合并队列分支', second, side)
  head(merge)
  git('tag', 'v1.1.0', merge)
  const { markdown, count } = releaseNotes(cwd, true)
  assert.equal(count, 4)
  assert.equal((markdown.match(/\/commit\//g) || []).length, 4)
  for (const id of [first, second, side, merge])
    assert.equal(markdown.split('/commit/' + id + ')').length, 2)
  assert.match(markdown, /合并记录（1）/)
  assert.match(markdown, /新增功能（2）/)
  assert.match(markdown, /&lt;标记&gt;/)
  assert.ok(markdown.indexOf(first) < markdown.indexOf(second))
  assert.doesNotMatch(markdown, /上一版不应|feat\(|<标记>|\[链接\]\(/)
})
test('英文提交必须提供中文说明，拒绝误用其他版本的提交号及多行注入', (t) => {
  const { cwd, changes, base, head, commit } = history(t)
  const id = commit('fix: handle startup failure', base)
  head(id)
  assert.throws(() => releaseNotes(cwd, true), new RegExp(id))
  changes({ [id]: ['问题修复', '修复启动时的空白窗口。'] })
  const { markdown } = releaseNotes(cwd, true)
  assert.match(markdown, /修复启动时的空白窗口/)
  assert.doesNotMatch(markdown, /handle startup/)
  changes({ [base]: ['其他改动', '误入上一版'] })
  assert.throws(() => releaseNotes(cwd, true), /范围外/)
  changes({ [id]: ['问题修复', '说明\n## 其他内容'] })
  assert.throws(() => releaseNotes(cwd, true), new RegExp(id))
})
test('未升版只能预览，缺标签可预览但不能发布，新旧标签都需核对', (t) => {
  const { cwd, write, summary, git, changes, base, head, commit } = history(t)
  const id = commit('修复启动时的空白窗口', base)
  head(id)
  changes({}, 'v0.9.0', base)
  assert.throws(() => releaseNotes(cwd), /更新的正式标签/)
  changes({}, 'v1.0.1', base)
  assert.equal(releaseNotes(cwd).basePresent, false)
  assert.throws(() => releaseNotes(cwd, true), /获取标签/)
  changes({}, 'v1.0.0', id)
  assert.throws(() => releaseNotes(cwd, true), /不一致/)
  changes()
  write('package.json', JSON.stringify({ version: '1.0.0' }))
  write('docs/release.md', summary.replace('1.1.0', '1.0.0'))
  const preview = releaseNotes(cwd)
  assert.equal(preview.draft, true)
  assert.doesNotMatch(preview.markdown, /升级前请备份曲库/)
  assert.throws(() => releaseNotes(cwd, true), /高于/)
  write('package.json', JSON.stringify({ version: '1.1.0' }))
  write('docs/release.md', summary)
  git('tag', 'v1.0.1', base)
  assert.throws(() => releaseNotes(cwd, true), /更新的正式标签/)
  git('tag', 'v1.1.0', base)
  assert.throws(() => releaseNotes(cwd, true), /当前构建提交/)
})
test('客户端摘要独立于 Git 历史，规范版本、中文段落和 8000 字符上限', (t) => {
  const { cwd, write, summary } = fixture(t)
  const { body, notes } = releaseSummary('1.1.0', cwd)
  assert.equal(body, summary)
  assert.match(notes, /releases\/tag\/v1\.1\.0/)
  assert.throws(() => releaseSummary('1.2.0', cwd), /版本号/)
  write('docs/release.md', summary + '\n\n## English\n\nUpdates')
  assert.throws(() => releaseSummary('1.1.0', cwd), /中文/)
  write('docs/release.md', summary + '字'.repeat(8000 - notes.length))
  assert.equal(releaseSummary('1.1.0', cwd).notes.length, 8000)
  write('docs/release.md', summary + '字'.repeat(8001 - notes.length))
  assert.throws(() => releaseSummary('1.1.0', cwd), /8000/)
})
test('发布、重试和恢复草稿使用相同正文，仅发布六个安装包和六个校验文件', () => {
  for (const workflow of ['release', 'resume']) {
    const publish = readFileSync('.github/workflows/' + workflow + '.yml', 'utf8').split('\n  publish:')[1]
    assert.match(publish, /fetch-depth: 0/)
    assert.match(publish, /node scripts\/release-notes\.mjs --final/)
    assert.match(publish, /--notes-file dist\/release-notes\.md/)
    assert.ok(publish.includes('test "${#files[@]}" = 12'))
    if (workflow === 'resume') {
      assert.match(publish, /--rawfile body dist\/release-notes\.md/)
      assert.ok(publish.includes('(.assets | length) == 12'))
    }
  }
})

test('按架构选出安装包并复核摘要，排除源码和旧便携包', (t) => {
  const { cwd, write } = fixture(t)
  mkdirSync(join(cwd, 'dist'))
  const expected = []
  for (const [os, ext] of [['win', 'exe'], ['mac', 'pkg'], ['linux', 'run']]) {
    for (const arch of ['x64', 'arm64']) {
      const name = 'LightMusic-Next-' + os + '-' + arch + '.' + ext
      const sum = createHash('sha256').update(name).digest('hex')
      write('dist/' + name, name)
      write('dist/' + name + '.sha256', sum + '  ' + name + '\n')
      expected.push(name, name + '.sha256')
    }
  }
  write('dist/LightMusic-Next-source.zip', 'source')
  write('dist/LightMusic-Next-linux-x64.tar.gz', 'old')
  execFileSync(process.execPath, [resolve('scripts/release-assets.mjs')], { cwd, windowsHide: true })
  const output = join(cwd, 'dist', 'release')
  assert.deepEqual(readdirSync(output).sort(), expected.sort())
  for (const f of expected) {
    assert.deepEqual(readFileSync(join(output, f)), readFileSync(join(cwd, 'dist', f)))
  }
})
