import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { normalizePath, type Plugin } from 'vite'

// 开发服务器会把每个 ?inline 重导出拆成一次 HTTP 请求。只合并纯图标清单，
// 保留各 SVG 在 Vite 依赖图中的监听关系。生产构建和混合模块照常处理。
export function debugIcons(): Plugin {
  const directory = resolve('src/renderer/src/ui/icons')
  const icons = normalizePath(resolve('resources/icon')) + '/'
  const island = resolve(directory, '../musicIsland.svg')
  const entry = /^export \{ default as (\w+) \} from ['"](\.\.?\/[\w./-]+\.svg)\?inline['"];?$/
  return {
    name: 'lightmusic-debug-icons',
    apply: 'serve',
    enforce: 'pre',
    async transform(code, id) {
      if (!id.endsWith('Icons.ts') || relative(directory, dirname(id)) !== '') return
      const list = []
      for (const line of code.trim().split(/\r?\n/)) {
        const match = entry.exec(line.trim())
        if (!match) return
        const file = resolve(directory, match[2])
        if (relative(island, file) && !normalizePath(file).startsWith(icons)) return
        list.push({ name: match[1], file })
      }
      const declarations = await Promise.all(list.map(async ({ name, file }) => {
        this.addWatchFile(normalizePath(file))
        const data = await readFile(file, 'base64')
        return `export const ${name} = "data:image/svg+xml;base64,${data}"`
      }))
      return { code: declarations.join('\n'), map: null }
    }
  }
}
