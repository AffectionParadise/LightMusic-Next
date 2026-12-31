import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ESLint } from 'eslint'
import original from 'typescript-eslint'
import { cacheKey, prepareLint, typescriptLint } from '../../scripts/lint/typescript.mjs'

test('缓存输入区分锁文件、生成脚本、运行时及各个依赖版本', () => {
  assert.notEqual(cacheKey(['a', 'bc']), cacheKey(['ab', 'c']))
  const inputs = ['脚本', '锁文件', '运行时', '解析器', '检查器']
  for (const [index] of inputs.entries())
    assert.notEqual(cacheKey(inputs), cacheKey(inputs.with(index, '已变更')))
})

test('预编译插件与原包的完整规则、推荐配置和实际错误一致', async () => {
  await prepareLint()
  const cached = typescriptLint()
  assert.notEqual(cached.plugin, original.plugin)
  assert.deepEqual(cached.parser.meta, original.parser.meta)
  assert.deepEqual(Object.keys(cached.plugin.rules).sort(), Object.keys(original.plugin.rules).sort())
  assert.deepEqual(cached.configs.recommended.map(item => item.rules), original.configs.recommended.map(item => item.rules))
  const check = async source => {
    const engine = new ESLint({ overrideConfigFile: true, overrideConfig: source.configs.recommended })
    const [result] = await engine.lintText('export const f = (value: any) => <div />', { filePath: 'probe.tsx' })
    return result.messages
  }
  const expected = await check(original)
  assert.equal(expected.length, 2)
  assert.deepEqual(await check(cached), expected)
})
