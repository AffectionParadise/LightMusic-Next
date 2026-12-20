import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { MixDevice } from '../../core/autoMix'

const native = createRequire(import.meta.url)
export function mixRuntime() {
  if (process.platform !== 'win32' || !['x64', 'arm64'].includes(process.arch)) return ''
  if (process.resourcesPath && import.meta.url.includes('app.asar/')) {
    const root = join(process.resourcesPath, 'mix-runtime', 'node_modules', 'onnxruntime-node')
    return existsSync(join(root, 'bin', 'napi-v6', 'win32', process.arch, 'onnxruntime_binding.node'))
      ? root
      : ''
  }
  try {
    return native.resolve('onnxruntime-node')
  } catch {
    return ''
  }
}

// DirectML addresses the IDXGIFactory enumeration, not Chromium's GPU list.
// Keep the native index even when software adapters or driver aliases are omitted.
export function mixDevices(): MixDevice[] {
  const devices: MixDevice[] = []
  if (!mixRuntime()) return devices
  try {
    const ffi = native('koffi') as typeof import('koffi')
    const dxgi = ffi.load('dxgi.dll')
    const d3d = ffi.load('d3d12.dll')
    const create = dxgi.func('int __stdcall CreateDXGIFactory1(void *, _Out_ void **)')
    const supports = d3d.func('int __stdcall D3D12CreateDevice(void *, uint32, void *, void *)')
    const release = ffi.proto('uint32 __stdcall (void *)')
    const enumerate = ffi.proto('int __stdcall (void *, uint32, _Out_ void **)')
    const describe = ffi.proto('int __stdcall (void *, void *)')
    const call = (ptr: unknown, slot: number, type: ReturnType<typeof ffi.proto>, ...args: unknown[]) => {
      const table = ffi.decode(ptr, 'void *')
      return ffi.call(ffi.decode(table, slot * 8, 'void *'), type, ptr, ...args) as number
    }
    const factory = [null]
    if (create(Buffer.from('78ae0a776ff2ba4da829253c83d1b387', 'hex'), factory) < 0 || !factory[0])
      return []
    try {
      for (let index = 0; index < 16; index++) {
        const output = [null]
        if (call(factory[0], 12, enumerate, index, output) < 0 || !output[0]) break
        try {
          // DXGI_ADAPTER_DESC1, 64-bit layout.
          const desc = Buffer.alloc(320)
          if (call(output[0], 10, describe, desc) < 0 || desc.readUInt32LE(304) & 2) continue
          if (![0x10de, 0x1002, 0x1022, 0x8086, 0x5143, 0x4d4f4351].includes(desc.readUInt32LE(256)))
            continue
          const id = desc.subarray(256, 268).toString('hex')
          if (devices.some((device) => device.id === id)) continue
          if (supports(output[0], 0xb000, Buffer.from('f1199818b61d574bbe541821339b85f7', 'hex'), null) < 0)
            continue
          const name = desc.toString('utf16le', 0, 256).split('\0')[0].trim()
          const mib = Number(desc.readBigUInt64LE(272) / 1048576n)
          if (name) devices.push({ index, id, name, mib })
        } finally {
          call(output[0], 2, release)
        }
      }
    } finally {
      call(factory[0], 2, release)
    }
  } catch {
    /* Remote desktop, missing runtime or unavailable driver. */
  }
  return devices
}
