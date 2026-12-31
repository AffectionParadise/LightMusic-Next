import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ESLint } from 'eslint'
import { typescriptLint } from '../../scripts/lint/typescript.mjs'

const project = new ESLint()
const ui = new ESLint({ overrideConfigFile: 'scripts/lint/ui.config.mjs' })
const targets = [
  ['src/renderer/src/features/ControlProbe.tsx', 'lightmusic/themed-controls'],
  ['src/folia/Probe.jsx', 'lightmusic/themed-controls'],
  ['src/main/probe.ts', 'no-restricted-syntax']
]

test('完整配置保留界面规则、原生对话框限制和 TypeScript 检查', { timeout: 5000 }, async () => {
  // 先从默认入口冷加载完整项目配置，随后才读取用于比对的解析器和插件。
  const configs = await Promise.all(targets.map(([path]) => project.calculateConfigForFile(path)))
  const ts = typescriptLint()
  for (const [i, [path, rule]] of targets.entries()) {
    const isolated = await ui.calculateConfigForFile(path)
    const config = configs[i]
    assert.equal(config.rules[rule][0], 2, path)
    assert.deepEqual(config.rules[rule], isolated.rules[rule], path)
    assert.ok(config.languageOptions.parser === ts.parser, path)
    assert.ok(config.plugins['@typescript-eslint'] === ts.plugin, path)
    assert.equal(config.rules['@typescript-eslint/no-explicit-any'][0], 2, path)
    assert.deepEqual(config.rules['@typescript-eslint/no-unused-vars'], [2, { argsIgnorePattern: '^_' }], path)
    if (rule === 'no-restricted-syntax') assert.equal(config.rules['lightmusic/themed-controls'], undefined, path)
  }
})

test('真实项目解析器既能读类型标注也能识别界面与主进程违规', { timeout: 5000 }, async () => {
  const inputs = [
    'export const render = (text: string) => <button title={text} />',
    'export const help = <button title="native" />',
    'export function open(message: string) { dialog.showMessageBox({ message }) }'
  ]
  for (const [index, [filePath, rule]] of targets.entries()) {
    const [result] = await project.lintText(inputs[index], { filePath })
    assert.deepEqual(result.messages.map(message => message.ruleId), [rule], filePath)
  }
})
