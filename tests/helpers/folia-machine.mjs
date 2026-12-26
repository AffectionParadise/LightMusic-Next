import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'

const run = promisify(execFile)
const sysctl = (name) => execFileSync('/usr/sbin/sysctl', ['-in', name], { encoding: 'utf8' }).trim()

// Identify the hardware used by Electron, not just the architecture of the
// terminal. Never log machine identifiers, network addresses or serials.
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

// This is whole-device use, not the CPU time of the GPU helper process.
// Some drivers and virtual machines do not expose hardware counters.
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
    /* unavailable */
  }
  return null
}
