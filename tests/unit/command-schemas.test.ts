import { expect, it } from 'vitest'
import { commandSchema, queueEditSchema } from '../../src/main/commands'
import { musicCareItemLimit } from '../../src/shared/localLibrary'

const accepts = (input: unknown) => commandSchema.safeParse(input).success

it('目录和脚本只接收小写摘要，脚本批次、目录版本各自校验', () => {
  for (const id of ['a'.repeat(64), 'A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), '']) {
    const valid = id === 'a'.repeat(64)
    expect(accepts({ type: 'catalogFile', action: 'choose', id })).toBe(valid)
    expect(accepts({ type: 'lxExport', id })).toBe(valid)
    expect(accepts({ type: 'lxBatchExport', ids: [id] })).toBe(valid)
    expect(accepts({ type: 'lxBatchExport', ids: [id, id] })).toBe(false)
  }
  const save = { type: 'catalogFile', action: 'save', file: 'rules', id: 'b'.repeat(64), version: 'new', text: '' }
  expect(accepts(save)).toBe(true)
  expect(accepts({ ...save, version: 'NEW' })).toBe(false)
  expect(accepts({ ...save, force: true })).toBe(false)
})

it('保留导入监视条件、整理批次上限和队列稀疏数组快检', () => {
  const options = { recursive: true, minimum: 0, audioOnly: false, register: false, watch: true }
  expect(accepts({ type: 'musicImport', action: 'start', options })).toBe(false)
  expect(accepts({ type: 'musicImport', action: 'start', options: { ...options, register: true } })).toBe(true)
  const items = Array(musicCareItemLimit).fill('x')
  const care = { type: 'musicCare', action: 'ignore', items }
  expect(accepts(care)).toBe(true)
  expect(accepts({ ...care, items: [] })).toBe(false)
  expect(accepts({ ...care, items: [...items, 'x'] })).toBe(false)
  const queue = { type: 'queueEdit', action: 'remove', keys: Array(1) }
  expect(queueEditSchema.safeParse(queue).success).toBe(false)
  expect(accepts(queue)).toBe(false)
})

it('本地显示和文件标签共用封面与清空语义，文本校验仍区分不同字段', () => {
  for (const cover of ['', 'data:image/png;base64,YQ==', 'data:image/svg+xml;base64,YQ==', 'broken']) {
    const valid = !cover || cover.startsWith('data:image/png')
    expect(accepts({ type: 'localDisplay', id: 'a', modified: 1, fields: { cover } })).toBe(valid)
    expect(accepts({ type: 'tags', ids: ['a'], patch: { cover } })).toBe(valid)
  }
  expect(accepts({ type: 'localDisplay', id: 'a', modified: 1, fields: { artist: 'a\0b' } })).toBe(false)
})

it('模型探测允许空模型，正式配置、额外字段和非法端点仍严格检查', () => {
  const probe = { endpoint: 'https://example.invalid', model: '', provider: 'openai' }
  const test = { type: 'foliaAiTest', probe }
  const config = { type: 'foliaAiConfigure', ...probe, enabled: false }
  expect(accepts(test)).toBe(true)
  expect(accepts(config)).toBe(false)
  expect(accepts({ ...config, model: 'example' })).toBe(true)
  for (const invalid of [{ endpoint: 'http://example.invalid' }, { provider: '' }, { apiKey: 'a\nb' }, { other: false }]) {
    expect(accepts({ ...test, probe: { ...probe, ...invalid } })).toBe(false)
    expect(accepts({ ...config, model: 'example', ...invalid })).toBe(false)
  }
})

it('单次保存与设置中的分词边界一致，写入与预览区分会话归属', () => {
  const row = { textDigest: 'abcdef12', startMs: 0, occurrence: 0, voice: 'lead', source: 'manual' }
  for (const [cuts, valid] of [[[], true], [[1, 4096], true], [[1, 1], false], [[2, 1], false], [[4097], false]] as const) {
    const rows = [{ ...row, cuts }]
    expect(accepts({ type: 'saveLyricSegments', track: 'x', session: 1, rows })).toBe(valid)
    expect(accepts({ type: 'settings', patch: { lyricSegments: { x: rows } } })).toBe(valid)
  }
  const edit = { type: 'foliaEdit', document: '{}' }
  expect(accepts({ ...edit, action: 'write' })).toBe(true)
  expect(accepts({ ...edit, action: 'preview' })).toBe(false)
  expect(accepts({ ...edit, action: 'preview', track: 'x', session: 1 })).toBe(true)
})

it('普通主题可跟随系统，双份调色板只接受确定模式，旧复制入口保持兼容', () => {
  const color = '#a0B1c2'
  const theme = {
    name: ' day ', mode: 'AUTO', background: color, accent: color, spectrum: color,
    lyricHighlight: color, textPrimary: color
  }
  const copy = commandSchema.parse({ type: 'copyTheme', id: 'x', ...theme, image: false, extra: 1 })
  expect(copy).toMatchObject({ name: 'day', mode: 'AUTO' })
  expect(copy).not.toHaveProperty('extra')
  const save = { type: 'saveSongTheme', track: 'x', theme }
  const pair = { light: { ...theme, mode: 'LIGHT' }, dark: { ...theme, mode: 'DARK' } }
  expect(accepts({ ...save, pair })).toBe(true)
  expect(accepts({ ...save, pair: { ...pair, light: theme } })).toBe(false)
  expect(accepts({ ...save, theme: { ...theme, extra: 1 } })).toBe(false)
  expect(accepts({ ...save, theme: { ...theme, accent: '#abc' } })).toBe(false)
})
