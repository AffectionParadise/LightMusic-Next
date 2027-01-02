import { createRequire } from 'node:module'
import { isAbsolute } from 'node:path'

type Target = { pid: number; creationTime: number }
type ProcessApi = {
  create: (exe: string, command: Buffer, processAttributes: null, threadAttributes: null, inherit: number,
    flags: number, environment: Buffer, directory: null, startup: Buffer, info: Buffer) => number
  close: (handle: bigint) => void
}

function windows(): ProcessApi {
  const kernel = (createRequire(import.meta.url)('koffi') as typeof import('koffi')).load('kernel32.dll')
  const create = kernel.func('int __stdcall CreateProcessW(str16,void*,void*,void*,int,uint32,void*,void*,void*,void*)')
  const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
  return { create, close }
}

// 仅供 Windows x64 确认退出后启动随包的调度助手。此时主进程不能再等待异步启动回执。
export function startExitProcess(entry: string, targets: Target[], system?: ProcessApi) {
  const exe = process.execPath
  const root = process.env.SystemRoot
  if (!root || !isAbsolute(exe) || !isAbsolute(entry) || /["\0]/.test(exe + entry)) return
  const started = Date.now()
  if (!system) {
    if (process.platform !== 'win32' || process.arch !== 'x64') return
    system = windows()
  }
  // 指定完整可执行文件，不经命令解释器。CreateProcessW 可能原地修改命令行。
  const command = Buffer.from(`"${exe}" "${entry}"\0`, 'utf16le')
  const request = JSON.stringify({ owner: process.pid, started, targets })
  const environment = Buffer.from(
    `ELECTRON_RUN_AS_NODE=1\0LIGHTMUSIC_EXIT_ASSIST=${request}\0SystemRoot=${root}\0\0`, 'utf16le')

  // x64 STARTUPINFOW 和 PROCESS_INFORMATION。隐藏启动窗口，不接管父进程的标准流。
  const startup = Buffer.alloc(104), info = Buffer.alloc(24)
  startup.writeUInt32LE(startup.length)
  startup.writeUInt32LE(1, 60) // STARTF_USESHOWWINDOW，wShowWindow 的初值为 SW_HIDE
  const flags = 0x08000000 | 0x400 // 不创建控制台，使用 Unicode 环境块
  // libuv 的 detached 可保留助手的独立寿命，但当前运行时仍传递可继承的管道和调试套接字。
  // 直接关闭句柄继承，不改变父进程的句柄标志，也不脱离系统已有的作业约束。
  if (!system.create(exe, command, null, null, 0, flags, environment, null, startup, info)) return
  try {
    return info.readUInt32LE(16)
  } finally {
    try { system.close(info.readBigInt64LE(8)) }
    finally { system.close(info.readBigInt64LE()) }
  }
}
