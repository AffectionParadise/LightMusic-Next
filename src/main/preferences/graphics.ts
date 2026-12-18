import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { gpuChoices } from '../../shared/graphics'

// Chromium selects its adapter before Library is constructed. Mirror just this
// setting beside the profile instead of parsing the entire library twice.
const switches = { 'high-performance': 'force_high_performance_gpu', 'low-power': 'force_low_power_gpu' }
export function gpuStartup(
  dir: string,
  command: Pick<Electron.CommandLine, 'hasSwitch' | 'appendSwitch'>,
  platform = process.platform
) {
  const file = join(dir, 'render-gpu')
  let stored = 'auto'
  if (platform === 'win32') {
    try {
      const value = readFileSync(file, 'utf8').trim()
      if (gpuChoices.includes(value)) stored = value
    } catch {
      /* New profile or unavailable startup cache. */
    }
  }
  const explicit = Object.entries(switches).find(([, name]) => command.hasSwitch(name))
  const active = platform !== 'win32' ? 'auto' : (explicit?.[0] ?? stored)
  if (!explicit && (active === 'high-performance' || active === 'low-power'))
    command.appendSwitch(switches[active])
  return {
    active,
    sync(value: string) {
      if (platform !== 'win32' || stored === value || !gpuChoices.includes(value) || !existsSync(dir))
        return
      try {
        writeFileSync(file + '.new', value)
        renameSync(file + '.new', file)
        stored = value
      } catch {
        return false
      }
    }
  }
}
