import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

function local(...paths) {
  return paths.map((p) => resolve('.scratch', p)).find((p) => existsSync(p))
}

export function captionSdk() {
  const command = process.platform === 'win32' ? 'dotnet.exe' : 'dotnet'
  const packages = local('cache/packages', 'media-pkg')
  if (packages) process.env.NUGET_PACKAGES ||= packages
  return local('tools/dotnet/' + command, 'media-sdk-10/' + command) || 'dotnet'
}

const nugetSource = process.env.CAPTIONS_NUGET_SOURCE || local('cache/nuget', 'media-nuget')

// 并行回归和一次性发布都不启动常驻编译器，避免测试退出后仍留下编译服务和控制台宿主。
export const captionBuildOptions = ['--disable-build-servers', ...(nugetSource ? ['--source', nugetSource] : [])]
