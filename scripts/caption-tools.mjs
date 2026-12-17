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

export const nugetSource = process.env.CAPTIONS_NUGET_SOURCE || local('cache/nuget', 'media-nuget')
