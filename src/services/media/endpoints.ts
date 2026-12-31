import { renderEndpoints } from './renderEndpoints'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { endpointId, type Endpoint } from '../../shared/output'

// 仅查询音频输出端点，禁止将渲染进程输入传给 PowerShell。
const query = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$root = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render'
$rows = foreach ($key in Get-ChildItem -LiteralPath $root) {
  if (($key.GetValue('DeviceState') -band 15) -ne 1) { continue }
  $props = $key.OpenSubKey('Properties')
  if (!$props) { continue }
  try {
    $name = $props.GetValue('{a45c254e-df1c-4efd-8020-67d146a850e0},14')
    if (!$name) {
      $title = $props.GetValue('{a45c254e-df1c-4efd-8020-67d146a850e0},2')
      $adapter = $props.GetValue('{b3f8fa53-0004-438e-9003-51a46e139bfc},6')
      $name = (@($title, $adapter) | Where-Object { $_ }) -join ' · '
    }
    if ($name) { [pscustomobject]@{ id = '{0.0.0.00000000}.' + $key.PSChildName; label = $name } }
  } finally { $props.Dispose() }
}
ConvertTo-Json -InputObject @($rows) -Compress
`
let pending: Promise<Endpoint[]> | undefined
export function endpoints(): Promise<Endpoint[]> {
  if (process.platform !== 'win32') return Promise.resolve([])
  if (pending) return pending
  try {
    const devices = renderEndpoints()
    if (devices) return Promise.resolve(devices)
  } catch {
    // 兼容未提供本机绑定的构建，保持原查询的隐藏窗口、超时和结果校验。
  }
  const exe = join(
    process.env.SystemRoot || 'C:/Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  )
  pending = new Promise<Endpoint[]>((resolve) => {
    execFile(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', query],
      { windowsHide: true, timeout: 5000, maxBuffer: 131072, encoding: 'utf8' },
      (err, out) => {
        if (err) return resolve([])
        try {
          const rows: unknown = JSON.parse(out)
          if (!Array.isArray(rows)) return resolve([])
          resolve(
            rows
              .filter(
                (r) =>
                  endpointId(r?.id) &&
                  typeof r.label === 'string' &&
                  r.label.trim() &&
                  r.label.length <= 512
              )
              .slice(0, 128)
          )
        } catch {
          resolve([])
        }
      }
    )
  }).finally(() => {
    pending = undefined
  })
  return pending
}
