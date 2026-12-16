import { execFileSync } from 'node:child_process'
if (process.platform === 'win32' && process.arch === 'x64')
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', 'scripts/clean-dist.ps1', '-Apply'],
    { stdio: 'inherit', windowsHide: true }
  )
