import type { Plugin } from 'vite'

// 开发首屏包含数百个模块。使用 Vite 自带的 .map 路由，保留断点和源文件内容，
// 避免把相同的 TypeScript 源码再以 Base64 交给渲染进程编译。热替换仍随响应携带对应版本。
export function debugMaps(): Plugin {
  return {
    name: 'lightmusic-debug-maps',
    apply: 'serve',
    configureServer(server) {
      // VS Code 附加时会同时索取全部映射，保留内联版本，避免第二轮数百个独立请求。
      if (process.env.REMOTE_DEBUGGING_PORT || process.env.VSCODE_INSPECTOR_OPTIONS) return
      const graph = server.environments.client.moduleGraph
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        if (req.method !== 'GET' || !/^\/src\/[\w./-]+\.tsx?$/.test(url)) return next()
        const end = res.end
        res.end = function (...args: unknown[]) {
          res.end = end
          const code = args[0]
          if (typeof code === 'string' && res.statusCode === 200 && !res.headersSent) {
            const result = graph.urlToModuleMap.get(url)?.transformResult
            if (result?.map?.mappings && code.startsWith('\n//# sourceMappingURL=data:application/json', result.code.length)) {
              args[0] = code.slice(0, result.code.length) + '\n//# sourceMappingURL=' + url + '.map'
              res.removeHeader('Content-Length')
            }
          }
          return Reflect.apply(end, res, args)
        }
        next()
      })
    }
  }
}
