import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'

const run = promisify(execFile)
const sysctl = (name) => execFileSync('/usr/sbin/sysctl', ['-in', name], { encoding: 'utf8' }).trim()

// 确定 Electron 实际使用的硬件，不能只看终端架构。禁止记录机器标识、网络地址或序列号。
export function verifyMachine(device, args = process.argv) {
  const intel = args.includes('--intel-mac')
  const apple = args.includes('--apple-silicon')
  if (intel || apple) assert.equal(process.platform, 'darwin', 'macOS required')
  if (process.platform !== 'darwin') return
  const model = sysctl('hw.model')
  device.translated = sysctl('sysctl.proc_translated') === '1'
  device.virtual = /virtual|paravirtual|vmware|parallels|qemu/i.test(model + ' ' + device.renderer)
  device.model = /^(Mac|iMac)[A-Za-z0-9]+,\d+$/.test(model) ? model : 'unknown'
  if (!intel && !apple) return
  assert.ok(device.hardware && !device.translated, 'native hardware WebGL2 is required')
  if (intel) {
    assert.equal(device.arch, 'x64')
    assert.equal(sysctl('machdep.cpu.vendor'), 'GenuineIntel')
  }
  if (apple) {
    assert.equal(device.arch, 'arm64')
    assert.equal(sysctl('hw.optional.arm64'), '1')
    assert.ok(
      !device.virtual && device.model !== 'unknown' && /Apple M\d/i.test(device.renderer),
      'A physical Apple Silicon Mac with an identified Apple GPU is required'
    )
  }
}

// 这里是整台设备的使用量，与 GPU 辅助进程的 CPU 时间分开计算。部分驱动及虚拟机不提供硬件计数器。
export async function gpuBusy() {
  const options = { windowsHide: true, timeout: 2500, maxBuffer: 4000000 }
  try {
    let values
    if (process.platform === 'darwin') {
      const { stdout } = await run(
        '/usr/sbin/ioreg',
        ['-rc', 'IOAccelerator', '-d', '1', '-w', '0'],
        options
      )
      values = [...stdout.matchAll(/"Device Utilization %"\s*=\s*(\d+)/g)].map((match) => +match[1])
    } else {
      const { stdout } = await run(
        'nvidia-smi',
        ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'],
        options
      )
      values = stdout
        .trim()
        .split(/\r?\n/)
        .filter((line) => /^\d+$/.test(line))
        .map(Number)
    }
    if (values.length && values.every((v) => v >= 0 && v <= 100)) return Math.max(...values)
  } catch {
    /* 暂不可用。 */
  }
  return null
}
