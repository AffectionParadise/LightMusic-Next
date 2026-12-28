// 仅解析项目使用的静态相对导入。保留换行用于诊断，避免把样式注释中的示例算作依赖。
export function styleDependencies(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, text => text.replace(/[^\n]/g, ' '))
  const imports = /^\s*@import\s+(?:url\(\s*)?['"]?([^'"\s);]+)['"]?/gm
  return Array.from(css.matchAll(imports), match => ({
    id: match[1],
    line: css.slice(0, match.index + match[0].indexOf('@')).split('\n').length
  }))
}
