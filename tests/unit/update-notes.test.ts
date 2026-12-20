import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import ReleaseNotes from '../../src/renderer/src/ui/ReleaseNotes'
import { projectUrl } from '../../src/shared/update'

function render(notes: string) {
  return renderToStaticMarkup(createElement(ReleaseNotes, { version: '1.2.3', size: 123, notes }))
}

it('renders the release summary, inline formatting and GFM without repeating the version title', () => {
  const html = render(
    [
      '# LightMusic-Next 1.2.3',
      '## 本次更新',
      '### 歌曲',
      '- **支持** *预览* 和 `Ctrl+K`',
      '- ~~旧版~~',
      '',
      '> 先备份',
      '',
      '1. 打开设置',
      '',
      '```sh',
      'echo "ok"',
      '```',
      '',
      '| 平台 | 版本 |',
      '| --- | --- |',
      '| 桌面 | 1.2.3 |'
    ].join('\n')
  )
  for (const tag of [
    'h3',
    'h4',
    'ul',
    'ol',
    'li',
    'strong',
    'em',
    'del',
    'blockquote',
    'pre',
    'code',
    'table',
    'th',
    'td'
  ])
    expect(html).toContain('<' + tag + '>')
  expect(html).not.toContain('LightMusic-Next 1.2.3')
  expect(render('修复播放\n改进更新')).toContain('修复播放\n改进更新')
  expect(render('')).toBe('')
})

it('limits release links to official project pages in both React and the main command schema', () => {
  const accepts = (url: string) => commandSchema.safeParse({ type: 'updateLink', url }).success
  for (const path of [
    '/releases/tag/v1.2.3',
    '/blob/v1.2.3/docs/guides/backup.md',
    '/issues/27',
    '/commit/' + 'a'.repeat(40)
  ]) {
    expect(accepts(projectUrl + path)).toBe(true)
    expect(render('[查看说明](' + projectUrl + path + ')')).toContain('role="link"')
  }
  for (const url of [
    'javascript:alert(1)',
    'file:///tmp/a',
    'https://example.org',
    projectUrl + '-other/releases',
    projectUrl + '/releases/download/v1.2.3/a.exe',
    projectUrl + '/blob/main/docs/../test.md',
    projectUrl + '/releases?url=bad',
    projectUrl + '/issues/' + '1'.repeat(500)
  ]) {
    expect(accepts(url)).toBe(false)
    expect(render('[详情](' + url + ')')).not.toContain('role="link"')
  }
  const html = render(
    '![图片](https://example.org/img)\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">'
  )
  expect(html).toContain('图片')
  expect(html).not.toMatch(/<(?:script|img|iframe|a)\b|https:\/\/example/)
})
