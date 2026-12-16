# One case-only correction for this project. Run from the parent when editors release the folder.
param([ValidateRange(0,1440)][int]$WaitMinutes = 0)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$parentPath = Split-Path -Parent $root
$targetName = 'LightMusic-Electron'
$originalName = 'L' + 'IghtMusic-Electron'
if ((Split-Path -Leaf $root) -ine $targetName) { throw 'Unexpected project folder.' }
Set-Location -LiteralPath $parentPath
$stamp = (Get-Item -LiteralPath $root -Force).CreationTimeUtc
$deadline = [DateTime]::UtcNow.AddMinutes($WaitMinutes)
do {
  $folders = @(Get-ChildItem -Directory -Force -LiteralPath $parentPath | Where-Object { $_.Name -ieq $targetName })
  if ($folders.Count -ne 1 -or $folders[0].LinkType -or $folders[0].CreationTimeUtc -ne $stamp) { throw 'Project identity changed.' }
  if ($folders[0].Name -ceq $targetName) { return }
  if ($folders[0].Name -cne $originalName -or $folders[0].FullName -ine $root -or
      !(Test-Path -LiteralPath (Join-Path $root 'CODEX-ELECTRON-REMAKE.md') -PathType Leaf) -or
      (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).name -cne 'lightmusic-electron') {
    throw 'Unrecognized project. No changes made.'
  }
  try {
    Rename-Item -LiteralPath $folders[0].FullName -NewName $targetName -ErrorAction Stop
    $actual = @(Get-ChildItem -LiteralPath $parentPath -Directory | Where-Object Name -CEQ $targetName)
    if ($actual.Count -ne 1) { throw 'Case update could not be verified.' }
    Write-Output $actual[0].FullName
    return
  } catch [System.IO.IOException] {
    if (($_.Exception.HResult -band 65535) -notin 32,33 -or [DateTime]::UtcNow -ge $deadline) { throw }
  }
  Start-Sleep -Seconds 15
} while ([DateTime]::UtcNow -lt $deadline)
