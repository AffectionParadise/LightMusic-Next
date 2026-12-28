import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectComments, temporaryViteConfig } from '../../scripts/check-comments.mjs'

test('仅把根目录带毫秒时间戳的构建配置视作临时文件', () => {
  assert.equal(temporaryViteConfig('electron.vite.config.1798466582974.mjs'), true)
  for (const name of [
    'electron.vite.config.ts', 'electron.vite.config.mjs', 'electron.vite.config.local.mjs',
    'electron.vite.config.2026.mjs', 'electron.vite.config.1798466582974.ts',
    'src/electron.vite.config.1798466582974.mjs'
  ]) assert.equal(temporaryViteConfig(name), false, name)
})

test('定位行尾、文档、表达式内和文件末尾的非中文说明', () => {
  const source = [
    '/**',
    ' * 解析时保留首尾空白。',
    ' * Preserve whitespace.',
    ' */',
    'const x = [1, /* next */ 2] // example',
    'const view = <span>{/* placeholder */}{x}</span>',
    '// end'
  ].join('\r\n')
  assert.deepEqual(inspectComments('example.tsx', source), { count: 5, lines: [3, 5, 6, 7] })
})

test('跳过字符串、正则、类型引用和工具指令，仍检查附加说明', () => {
  const source = [
    '/// <reference types="node" />',
    '// SPDX-License-Identifier: MIT',
    '// prettier-ignore',
    'const url = "https://example.org/a" + "/* example */"',
    'const pattern = /[//]/',
    'const source = `// fixture`',
    'const value = /* @__PURE__ */ fn()',
    '// @ts-ignore temporary fix'
  ].join('\n')
  assert.deepEqual(inspectComments('example.ts', source).lines, [8])
})

test('检查文档内联脚本、样式和标记，忽略属性及 CSS 字符串', () => {
  const source = [
    '<input accept="video/*">',
    '<!-- example -->',
    '<style>a { content: "/* example */" } /* note */</style>',
    '<script>const n = 1 // note',
    '</script>'
  ].join('\n')
  assert.deepEqual(inspectComments('example.html', source).lines, [2, 3, 4])
})

test('识别脚本解释器声明、配置和安装脚本的行内注释', () => {
  assert.deepEqual(inspectComments('run.sh', '#!/bin/sh\necho "# example" # check').lines, [2])
  assert.deepEqual(inspectComments('job.yml', 'name: "test #1"\n  # include').lines, [2])
  assert.deepEqual(inspectComments('setup.nsh', 'IntOp $1 $1 & 1 ; flags').lines, [1])
  assert.deepEqual(inspectComments('main.cs', 'var url = "https://example.org"; // note').lines, [1])
})
