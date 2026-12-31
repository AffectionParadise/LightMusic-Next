import { createRequire } from 'node:module'
import { endpointId, type Endpoint } from '../../shared/output'

const native = createRequire(import.meta.url)
const root = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render'

// 与兼容查询使用同一组只读值。直接枚举固定的本机输出分支，避免切歌期间反复冷启动脚本宿主。
function registry() {
  const api = (native('koffi') as typeof import('koffi')).load('advapi32.dll')
  return {
    open: api.func('int __stdcall RegOpenKeyExW(intptr_t, str16, uint32_t, uint32_t, _Out_ uintptr_t *)'),
    close: api.func('int __stdcall RegCloseKey(uintptr_t)'),
    next: api.func('int __stdcall RegEnumKeyExW(uintptr_t, uint32_t, void *, void *, void *, void *, void *, void *)'),
    read: api.func('int __stdcall RegGetValueW(uintptr_t, str16, str16, uint32_t, void *, void *, void *)')
  }
}
let bindings: ReturnType<typeof registry> | undefined

export function renderEndpoints(): Endpoint[] | undefined {
  const api = (bindings ??= registry())
  const key = [0n]
  // HKEY_LOCAL_MACHINE 和 KEY_READ。无权限或缺少原生依赖时由调用方使用兼容查询。
  if (api.open(-2147483646, root, 0, 0x20019, key) !== 0) return
  const rows: Endpoint[] = []
  try {
    const dword = 0x10, string = 0x02
    const data = Buffer.alloc(1026)
    const size = Buffer.alloc(4)
    const read = (path: string, field: string, type: number) => {
      size.writeUInt32LE(data.length)
      return api.read(key[0], path, field, type, null, data, size) === 0
    }
    for (let i = 0; i < 1024 && rows.length < 128; i++) {
      size.writeUInt32LE(data.length / 2)
      const result = api.next(key[0], i, data, size, null, null, null, null)
      if (result === 259) return rows
      if (result !== 0) return
      const name = data.toString('utf16le', 0, size.readUInt32LE() * 2)
      const id = '{0.0.0.00000000}.' + name
      if (!endpointId(id) || !read(name, 'DeviceState', dword) || (data.readUInt32LE() & 15) !== 1) continue
      const text = (field: string) => read(name + '\\Properties', field, string)
        ? data.toString('utf16le', 0, size.readUInt32LE()).split('\0')[0].trim() : ''
      const label = text('{a45c254e-df1c-4efd-8020-67d146a850e0},14') ||
        [text('{a45c254e-df1c-4efd-8020-67d146a850e0},2'), text('{b3f8fa53-0004-438e-9003-51a46e139bfc},6')]
          .filter(Boolean).join(' · ')
      if (label && label.length <= 512) rows.push({ id, label })
    }
    return rows
  } finally {
    api.close(key[0])
  }
}
