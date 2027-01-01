import { execFileSync } from 'node:child_process'
import { release } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

export const targets = {
  'win10-mixed': 'Windows 10 本机与混合缩放扩展屏',
  win10: 'Windows 10 本机',
  mixed: '混合缩放扩展屏',
  local: '当前本机单屏检查'
}

// 只在内存中用显示接口名与 WMI 连接核对。报告不保存硬件标识、序列号和桌面图像。
export function connectionKey(name) {
  return name.replace(/^\\\\\?\\/, '').replace(/#\{[^}]+\}$/, '')
    .replaceAll('#', '\\').replace(/_\d+$/, '').toUpperCase()
}

export function inspectTarget(machine, target) {
  assert(Object.hasOwn(targets, target), '未知测试目标')
  const issues = []
  const { windows, build, workstation, remote, virtual, displays } = machine
  const win10 = windows && workstation && build >= 10240 && build < 22000
  const mixed = target === 'mixed' || target === 'win10-mixed'
  if (!windows || !workstation || build < 10240) issues.push('需要 Windows 10 或更新的桌面系统')
  if (target.startsWith('win10') && !win10) issues.push('需要 Windows 10 真机')
  if (remote || virtual) issues.push('需要本地物理桌面，检测到远程会话或虚拟机')
  const primary = displays.find((d) => d.primary)
  if (!primary?.physical) issues.push('无法确认主屏连接到物理输出')
  const second = mixed && primary && displays.find((d) =>
    !d.primary && d.physical && d.dpi !== primary.dpi &&
    (d.left >= primary.right || d.right <= primary.left || d.top >= primary.bottom || d.bottom <= primary.top))
  if (mixed && !second) issues.push('需要扩展模式的第二块物理屏幕，且缩放比例须与主屏不同')
  const route = [primary, second].filter(Boolean)
  return { issues, route, win10 }
}

// 移动与验收使用物理坐标。允许副屏位于主屏左侧或上方。
export function centered(work, width, height) {
  return [
    Math.round((work.left + work.right - width) / 2),
    Math.round((work.top + work.bottom - height) / 2)
  ]
}

let callbackType
function readDisplays(ffi, outputs) {
  const user = ffi.load('user32.dll')
  const context = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
  const info = user.func('int __stdcall GetMonitorInfoW(uintptr_t,void*)')
  const device = user.func('int __stdcall EnumDisplayDevicesW(str16,uint32,void*,uint32)')
  const metrics = user.func('int __stdcall GetSystemMetrics(int)')
  const dpi = ffi.load('shcore.dll').func('int __stdcall GetDpiForMonitor(uintptr_t,int,void*,void*)')
  callbackType ??= ffi.proto('int __stdcall EdgeMonitorCallback(uintptr_t,uintptr_t,void*,intptr_t)')
  const enumerate = user.func('int __stdcall EnumDisplayMonitors(uintptr_t,void*,EdgeMonitorCallback*,intptr_t)')
  const displays = []
  const old = context(-4n)
  try {
    const ok = enumerate(0, null, (handle) => {
      const mi = Buffer.alloc(104)
      const dx = Buffer.alloc(4)
      mi.writeUInt32LE(mi.length)
      if (!info(handle, mi) || dpi(handle, 0, dx, Buffer.alloc(4)) !== 0) return 0
      const name = mi.toString('utf16le', 40).split('\0')[0]
      const ids = []
      // DISPLAY_DEVICEW 的活动标志与设备接口，忽略已拔出但仍保存在系统里的屏幕。
      for (let i = 0; ; i++) {
        const child = Buffer.alloc(840)
        child.writeUInt32LE(child.length)
        if (!device(name, i, child, 1)) break
        if (child.readUInt32LE(324) & 1)
          ids.push(connectionKey(child.toString('utf16le', 328, 584).split('\0')[0]))
      }
      const box = (i) => ({
        left: mi.readInt32LE(i), top: mi.readInt32LE(i + 4),
        right: mi.readInt32LE(i + 8), bottom: mi.readInt32LE(i + 12)
      })
      displays.push({
        name, ...box(4), work: box(20), dpi: dx.readUInt32LE(),
        primary: !!mi.readUInt32LE(36), physical: ids.length === 1 && outputs.has(ids[0])
      })
      return 1
    }, 0)
    assert(ok && displays.length === metrics(80), '读取活动显示器失败，请检查扩展模式')
    return { displays, remote: !!metrics(0x1000) }
  } finally {
    context(old)
  }
}

export async function readHardware() {
  if (process.platform !== 'win32') return { windows: false, displays: [] }
  const { default: ffi } = await import('koffi')
  const probe = [
    '$ErrorActionPreference="Stop"',
    '$pc=Get-CimInstance Win32_ComputerSystem',
    '$os=Get-CimInstance Win32_OperatingSystem',
    '$m=@(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams | Where-Object Active)',
    '[pscustomobject]@{ workstation=($os.ProductType -eq 1)',
    'virtual=(($pc.Manufacturer+" "+$pc.Model) -match "Virtual Machine|VMware|VirtualBox|QEMU|KVM|Xen|Parallels|Amazon EC2|Virtual Platform")',
    'outputs=@($m|Select-Object InstanceName,VideoOutputTechnology) } | ConvertTo-Json -Depth 3 -Compress'
  ].join('; ')
  const facts = JSON.parse(execFileSync(
    join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', probe],
    { windowsHide: true, encoding: 'utf8', timeout: 20000 }
  ))
  // 只接受能对应活动设备的本地显示连接。镜像、无线、间接虚拟和无法识别的输出均不作双屏证据。
  const local = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 16, 18, 0x80000000])
  const outputs = new Set(facts.outputs.filter(d => local.has(d.VideoOutputTechnology >>> 0))
    .map(d => connectionKey(d.InstanceName)))
  return {
    windows: true, build: Number(release().split('.')[2]),
    workstation: facts.workstation, virtual: facts.virtual, ...readDisplays(ffi, outputs)
  }
}
