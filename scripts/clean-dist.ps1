# Run from this checkout only. Inspect the entire old version before removing any files.
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$dist = Join-Path $project 'dist'
if (!(Test-Path -LiteralPath $dist -PathType Container)) { return }
$current = [version](Get-Content -Raw -LiteralPath (Join-Path $project 'package.json') -Encoding UTF8 | ConvertFrom-Json).version
$win = 'LightMusic-Next-win-x64.zip'
$installer = 'LightMusic-Next-win-x64.exe'
$source = 'LightMusic-Next-source.zip'
function Assert-LocalEntry($item, $parent) {
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      [IO.Path]::GetDirectoryName($item.FullName) -ne $parent) { throw "Unexpected path or link: $($item.Name)" }
}
function Get-ArchiveHash($path, $stream) {
  $sha = [Security.Cryptography.SHA256]::Create()
  if ($path) { $stream = [IO.File]::OpenRead($path) }
  try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
  finally { $sha.Dispose(); if ($path) { $stream.Dispose() } }
}
function Test-ArchivePair($folder, $name) {
  $path = Join-Path $folder $name
  $checksum = "$path.sha256"
  foreach ($file in @($path, $checksum)) {
    $item = Get-Item -Force -LiteralPath $file
    Assert-LocalEntry $item $folder
    if ($item.PSIsContainer) { throw "Expected file: $name" }
  }
  if ((Get-Content -Raw -LiteralPath $checksum).Trim() -ne ((Get-ArchiveHash $path) + '  ' + $name)) {
    throw "Checksum mismatch: $name"
  }
}
function Get-CheckedTree($dir) {
  foreach ($item in Get-ChildItem -Force -LiteralPath $dir) {
    Assert-LocalEntry $item $dir
    if ($item.Name -eq 'LightMusic Data' -and
        (!$item.PSIsContainer -or @(Get-ChildItem -Force -LiteralPath $item.FullName).Count)) { throw 'Portable data present' }
    if ($item.PSIsContainer) { Get-CheckedTree $item.FullName }
    $item
  }
}
function Test-ExtractedFiles($folder, $items) {
  $base = Join-Path $folder 'win-unpacked'
  if (!(Test-Path -LiteralPath $base -PathType Container)) { return }
  $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $folder $win))
  try {
    $entries = @{}
    foreach ($entry in $zip.Entries) {
      $key = ($entry.FullName -replace '^\./','').TrimEnd('/')
      if ($key) { $entries[$key] = $entry }
    }
    foreach ($key in @('LightMusic.exe','resources/app.asar','portable.flag')) {
      if (!$entries.ContainsKey($key)) { throw 'Unrecognized portable archive' }
    }
    foreach ($item in $items) {
      if (!$item.FullName.StartsWith($base + [IO.Path]::DirectorySeparatorChar)) { continue }
      $key = $item.FullName.Substring($base.Length+1).Replace('\','/')
      if ($key -eq 'LightMusic Data' -and $item.PSIsContainer) { continue }
      if (!$entries.ContainsKey($key)) { throw "Unexpected content: $key" }
      if ($item.PSIsContainer) { continue }
      $entry = $entries[$key]
      if ($entry.Length -ne $item.Length) { throw "Modified file: $key" }
      $inputStream = $entry.Open()
      try { $expected = Get-ArchiveHash $null $inputStream } finally { $inputStream.Dispose() }
      if ((Get-ArchiveHash $item.FullName) -ne $expected) { throw "Modified file: $key" }
    }
  } finally { $zip.Dispose() }
}
Assert-LocalEntry (Get-Item -LiteralPath $dist -Force) $project
# Never discard an older build if the new archive hasn't finished.
Test-ArchivePair $dist $installer
$stamp = Get-Item -LiteralPath (Join-Path $dist "$installer.version") -Force
Assert-LocalEntry $stamp $dist
$hash = (Get-Content -Raw -LiteralPath (Join-Path $dist "$installer.sha256")).Split(' ')[0]
if ((Get-Content -Raw -LiteralPath $stamp.FullName).Trim() -ne "$current $hash") { throw 'Build this version before pruning' }
$total = 0L
foreach ($dir in Get-ChildItem -LiteralPath $dist -Directory -Force) {
  if ($dir.Name -notmatch '^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$' -or [version]$dir.Name -ge $current) { continue }
  try {
    Assert-LocalEntry $dir $dist
    $folder = $dir.FullName
    $names = @(Get-ChildItem -LiteralPath $folder -Force -Name)
    $binary = if ($installer -in $names) { $installer } else { $win }
    if ($binary -eq $installer -and 'win-unpacked' -in $names) { throw 'Unverified extracted files' }
    if (@($names | Where-Object { $_ -notin @($binary,"$binary.sha256",$source,"$source.sha256",'win-unpacked') }).Count) {
      throw 'Unknown files or directories'
    }
    if ('win-unpacked' -in $names -and !(Test-Path -LiteralPath (Join-Path $folder 'win-unpacked') -PathType Container)) { throw 'Unexpected layout' }
    $items = @(Get-CheckedTree $folder)
    Test-ArchivePair $folder $binary
    if ($source -in $names -or "$source.sha256" -in $names) { Test-ArchivePair $folder $source }
    Test-ExtractedFiles $folder $items
    $size = ($items | Where-Object { !$_.PSIsContainer } | Measure-Object -Property Length -Sum).Sum
    if ($Apply) {
      foreach ($item in $items) {
        # Delete only inspected files and empty directories. Never recurse into late arrivals.
        if (!$item.FullName.StartsWith($folder + [IO.Path]::DirectorySeparatorChar)) { throw 'Outside version directory' }
        if ($item.PSIsContainer) { [IO.Directory]::Delete($item.FullName, $false) }
        else { [IO.File]::Delete($item.FullName) }
      }
      [IO.Directory]::Delete($folder, $false)
    }
    $total += $size
    Write-Output ('{0} {1} {2:N1} MiB' -f $(if ($Apply) {'Removed'} else {'Preview'}),$dir.Name,($size/1MB))
  } catch { Write-Warning ("Kept {0} - {1}" -f $dir.Name,$_.Exception.Message) }
}
Write-Output ('Total {0:N1} MiB' -f ($total/1MB))
