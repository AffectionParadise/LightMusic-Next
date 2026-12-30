import { fileURLToPath } from 'node:url'

const groups = JSON.stringify(fileURLToPath(new URL('./InspectorGroups.jsx', import.meta.url)).replaceAll('\\', '/'))

// 只替换检查器的展示层。订阅、字段校验、自定义挂载与重置仍使用同一个上游入口。
export function adaptParameterPanel(code) {
  const start = code.indexOf('<div\n            className="rounded-[24px] border p-4 space-y-4"')
  const mount = code.indexOf('{customPanel ? (', start)
  const reset = code.indexOf('{customPanel || hasPlainFields ? (', mount)
  const end = code.indexOf('</div>', reset)
  if (start < 0 || mount < 0 || reset < 0 || end < 0 ||
      !code.slice(start, mount).includes('foliumEntryAttributes(modId, entryKind, entryId)') ||
      !code.slice(reset, end).includes('access.reset()')) throw Error('Folia settings card changed')

  const children = code.slice(mount, reset)
    .replace(/<div className="grid grid-cols-2 gap-x-3 gap-y-3">\s*(<FoliumParamFields\b[\s\S]+?\n +\/>)\s*<\/div>/, '$1')
  if (!children.includes('<FoliumMountHost') || !children.includes('<FoliumParamFields') ||
      children.includes('grid-cols-2')) throw Error('Folia settings content changed')

  return 'import { ParameterPanel } from ' + groups + '\n' + code.slice(0, start) + `
    <ParameterPanel
      {...foliumEntryAttributes(modId, entryKind, entryId)}
      title={resolveFoliumLabel(title, i18n.language, fallbackTitle)}
      en={i18n.language === 'en'}
      description={description}
      custom={!!customPanel}
      reset={customPanel || hasPlainFields ? () => access.reset() : undefined}
    >
      ${children}
    </ParameterPanel>` + code.slice(end + '</div>'.length)
}

// 沿用上游按本地化组名合并后的顺序。组标题与卡片为兄弟节点，分隔线只画在参数行之间。
export function adaptParameterGroups(code) {
  const panel = code
    .replace(/<React\.Fragment (key=\{group\.title[^\n]+)>\s*\{group\.title \? \([\s\S]*?\) : null\}/,
      '<ParameterGroup $1 title={group.title}>')
    .replace(/<\/React\.Fragment>(\s*\)\)\})/, '</ParameterGroup>$1')
    .replace(/<Row className=\{[^\n]+\} title=\{title\}>/,
      '<Row className="st-row relative flex flex-col min-w-0" data-tip={title}>')
  if (!panel.includes('<ParameterGroup key=') || !panel.includes('</ParameterGroup>') ||
      !panel.includes('<Row className="st-row ')) throw Error('Folia parameter groups changed')
  return 'import { ParameterGroup } from ' + groups + '\n' + panel
}
