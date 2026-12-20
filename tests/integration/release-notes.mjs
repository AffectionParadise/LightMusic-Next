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
