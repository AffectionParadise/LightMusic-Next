import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { load } from 'js-yaml'
import { sourceFiles } from '../../scripts/source.mjs'

const repo = 'https://github.com/AffectionParadise/LightMusic-Next'
const directory = '.github/ISSUE_TEMPLATE'
const guide = 'docs/guides/issues.md'
const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const parse = (file) => load(read(directory + '/' + file))
const files = readdirSync(new URL('../../' + directory, import.meta.url))
  .filter((file) => file.endsWith('.yml') && file !== 'config.yml')
  .sort()
const forms = files.map(parse)

function distinct(values, where) {
  assert.ok(
    values.every((v) => typeof v === 'string' && v.trim()),
    where + ' 存在空值'
  )
  assert.equal(new Set(values).size, values.length, where + ' 存在重复项')
}

test('公开反馈选择页、指南和源码包指向同一组表单', () => {
  const config = parse('config.yml')
  assert.equal(config.blank_issues_enabled, false)
  assert.ok(config.contact_links.some((link) => link.url === repo + '/issues?q=is%3Aissue'))
  const packaged = sourceFiles()
  assert.ok(packaged.includes(directory) && packaged.includes(guide))
  for (const doc of ['README.md', 'README.en.md', 'docs/README.md', guide]) {
    assert.ok(read(doc).includes(repo + '/issues/new/choose'), doc)
  }
  const rows = read(guide)
    .split('\n')
    .filter((row) => row.includes('/issues/new?template='))
  assert.ok(files.length > 0)
  assert.equal(rows.length, files.length)
  distinct(
    forms.map((form) => form.name),
    '表单名称'
  )
  distinct(
    forms.map((form) => form.title),
    '标题前缀'
  )
  files.forEach((file, index) => {
    const row = rows.find((line) => line.includes('](' + repo + '/issues/new?template=' + file + ')'))
    assert.ok(row?.includes(forms[index].title), file + ' 缺少入口或对应的标题示例')
  })
})

test('音源表单在用户选择前不预判故障环节', () => {
  const stage = parse('02-source.yml').body.find((field) => field.id === 'stage')
  assert.equal(stage.type, 'dropdown')
  assert.equal(stage.validations.required, true)
  const { options, default: initial } = stage.attributes
  assert.equal(options[initial], '其他或无法确定 · Other or unsure')
})

for (const [index, form] of forms.entries()) {
  test(files[index] + ' 字段、分类和必填项', () => {
    const inputs = form.body.filter((field) => field.type !== 'markdown')
    distinct(
      inputs.map((field) => field.id),
      '字段标识'
    )
    distinct(
      inputs.map((field) => field.attributes.label),
      '字段标题'
    )
    assert.match(form.title, /^\[[^\]]+\] $/)
    assert.equal(form.labels.length, 1)
    const required = inputs.filter((field) => field.validations?.required === true).map((field) => field.id)
    // 同类问题共用字段标识，补充材料不能阻塞提交。
    const common = {
      bug: ['version', 'environment', 'steps', 'actual', 'expected'],
      enhancement: ['scenario', 'outcome'],
      question: ['goal', 'tried'],
      documentation: ['location', 'problem']
    }
    for (const id of common[form.labels[0]]) assert.ok(required.includes(id), id)
    assert.ok(!required.includes('evidence'))
    for (const field of inputs) {
      assert.match(field.id, /^[A-Za-z0-9_-]+$/)
      assert.equal(field.attributes.value, undefined, field.id + ' 应使用占位说明，避免提交示例值')
      if (field.type === 'dropdown') distinct(field.attributes.options, field.id)
    }
  })
}
