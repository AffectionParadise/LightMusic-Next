# Observer for performance-pairs.mjs. Only timestamps and counts leave the loop.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
$buildCommand = 'electron-vite|scripts[\\/](folia|build|release|package)\.mjs|\b(vite|rollup|webpack|tsc|esbuild|electron-builder)(\.js|\.cmd)?(?:["\s]|$)|npm-cli\.js"? (run )?(build|typecheck|package|release)'

# An idle esbuild service exchanges one 13-byte read and 33-byte write every
# second. Timer accounting alone can tick even after hours without a build.
# Any other traffic counts, including a small job between two equal CPU samples.
function Test-IdleService($process, $prior) {
  if (!$prior -or $process.CreationDate -ne $prior.CreationDate -or
      $process.CommandLine -notmatch '--service=' -or ((Get-Date) - $process.CreationDate).TotalSeconds -le 5) { return $false }
  $cpu = $process.KernelModeTime + $process.UserModeTime - $prior.KernelModeTime - $prior.UserModeTime
  $reads = $process.ReadOperationCount - $prior.ReadOperationCount
  $writes = $process.WriteOperationCount - $prior.WriteOperationCount
  return ($cpu -ge 0 -and $cpu -le 312500 -and ($cpu -eq 0 -or $reads + $writes -gt 0) -and
    $reads -ge 0 -and $reads -le 4 -and $writes -ge 0 -and $writes -le 4 -and
    $process.ReadTransferCount - $prior.ReadTransferCount -eq 13 * $reads -and
    $process.WriteTransferCount - $prior.WriteTransferCount -eq 33 * $writes)
}

if ($SelfTest) {
  foreach ($cmd in @('node node_modules/typescript/bin/tsc', 'node tools/tsc.js', 'node "tsc" --noEmit', 'node npm-cli.js run build')) {
    if ($cmd -notmatch $buildCommand) { throw 'Missed build command' }
  }
  if ('node vitest' -match $buildCommand) { throw 'Test runner counted as build' }
  $idle = @{ CommandLine = 'esbuild.exe --service=0'; CreationDate = (Get-Date).AddMinutes(-1)
    KernelModeTime = 0; UserModeTime = 0; ReadOperationCount = 0; WriteOperationCount = 0
    ReadTransferCount = 0; WriteTransferCount = 0 }
  $ping = $idle.Clone()
  $ping.UserModeTime = 156250
  $ping.ReadOperationCount = $ping.WriteOperationCount = 1
  $ping.ReadTransferCount = 13
  $ping.WriteTransferCount = 33
  if (!(Test-IdleService $ping $idle) -or !(Test-IdleService $idle $idle)) { throw 'Idle service' }
  foreach ($change in @(@{ ReadTransferCount = 14; UserModeTime = 0 }, @{ WriteTransferCount = 1800 },
      @{ UserModeTime = 468750 }, @{ CommandLine = 'esbuild.exe' }, @{ CreationDate = Get-Date })) {
    $active = $ping.Clone()
    foreach ($key in $change.Keys) { $active[$key] = $change[$key] }
    if (Test-IdleService $active $idle) { throw 'Missed build activity' }
  }
  'PASS build guard'
  exit 0
}

$previous = @{}
$services = @{}
$streak = @{}
while ($true) {
  $processes = Get-CimInstance -ClassName Win32_Process -Filter "Name='node.exe' OR Name='esbuild.exe' OR Name='rustc.exe' OR Name='MSBuild.exe' OR Name='cl.exe' OR Name='link.exe' OR Name='cargo.exe' OR Name='tsc.exe' OR Name='electron-builder.exe'" -Property Name,CommandLine,ProcessId,ParentProcessId,KernelModeTime,UserModeTime,CreationDate,ReadOperationCount,WriteOperationCount,ReadTransferCount,WriteTransferCount
  $building = 0
  $tests = 0
  $cpu = @{}
  $currentServices = @{}
  $ticks = @{}
  foreach ($process in $processes) {
    $key = $process.ProcessId
    $cpu[$key] = $process.KernelModeTime + $process.UserModeTime
    # Reusable build nodes can stay resident long after the build exits.
    if ($process.Name -eq 'MSBuild.exe' -and $process.CommandLine -match '(?:-|/)nodemode:1\b' -and
        $process.ParentProcessId -notin $processes.ProcessId -and $previous[$key] -eq $cpu[$key]) {
      $ticks[$key] = 1 + $streak[$key]
      if ($ticks[$key] -ge 8) { continue }
    }
    if ($process.Name -eq 'esbuild.exe') {
      $currentServices[$key] = $process
      if (Test-IdleService $process $services[$key]) { continue }
    }
    if ($process.Name -eq 'node.exe' -and $process.CommandLine -match 'vitest|tests[\\/]e2e[\\/]') {
      $tests++
      continue
    }
    if ($process.Name -ne 'node.exe' -or $process.CommandLine -match $buildCommand) {
      $building++
    }
  }
  $previous = $cpu
  $services = $currentServices
  $streak = $ticks
  [Console]::WriteLine(([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString() + ',' + $building + ',' + $tests))
  Start-Sleep -Milliseconds 950
}
