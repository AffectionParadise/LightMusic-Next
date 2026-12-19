# Exercise the actual cleaner against an isolated project with synthetic files.
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$parent = Join-Path $project '.scratch'
if (!(Test-Path -LiteralPath $parent)) { New-Item -Path $parent -ItemType Directory | Out-Null }
if ((Get-Item -LiteralPath $parent -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected link' }
$name = 'dist-test-' + [guid]::NewGuid().ToString('N')
$folder = (New-Item -Path (Join-Path $parent $name) -ItemType Directory).FullName
$cleaner = Join-Path $folder 'scripts/clean-dist.ps1'
$zip = 'LightMusic-Next-win-x64.zip'
$dist = Join-Path $folder 'dist'
function Save-FixtureFile($file, $value) { [IO.File]::WriteAllText((Join-Path $folder $file), $value) }
function Assert-Retained($file) { if (!(Test-Path -LiteralPath (Join-Path $folder $file))) { throw "Unexpected removal: $file" } }
try {
  New-Item -ItemType Directory -Path "$folder/scripts","$folder/dist" | Out-Null
  Copy-Item -LiteralPath "$project/scripts/clean-dist.ps1" -Destination $cleaner
  Save-FixtureFile 'package.json' '{"version":"0.20.0"}'
  $app = Join-Path $folder 'app'
  New-Item -ItemType Directory -Path "$app/resources" | Out-Null
  foreach ($f in 'LightMusic.exe','portable.flag','resources/app.asar') { Save-FixtureFile "app/$f" 'test' }
  & "$env:SystemRoot/System32/tar.exe" -a -cf "$dist/$zip" -C $app .
  if ($LASTEXITCODE) { throw 'Fixture archive failed' }
  $hash = (Get-FileHash -LiteralPath "$dist/$zip").Hash
  Save-FixtureFile "dist/$zip.sha256" "$hash  $zip"
  $installer = 'LightMusic-Next-win-x64.exe'
  Save-FixtureFile "dist/$installer" 'fixture'
  $setupHash = (Get-FileHash -LiteralPath "$dist/$installer").Hash
  Save-FixtureFile "dist/$installer.sha256" "$setupHash  $installer"
  Save-FixtureFile "dist/$installer.version" "0.20.0 $setupHash"
  foreach ($v in '0.8.0','0.9.0','0.10.0','0.11.0','0.12.0','0.13.0','0.14.0','0.20.0','0.21.0','notes') {
    New-Item -Path "$dist/$v" -ItemType Directory | Out-Null
    Copy-Item -LiteralPath "$dist/$zip","$dist/$zip.sha256" -Destination "$dist/$v"
  }
  Copy-Item -LiteralPath $app -Destination "$dist/0.8.0/win-unpacked" -Recurse
  Save-FixtureFile 'dist/0.10.0/user.txt' 'keep'
  New-Item -Path "$dist/0.11.0/win-unpacked/LightMusic Data" -ItemType Directory | Out-Null
  Save-FixtureFile 'dist/0.11.0/win-unpacked/LightMusic Data/library.json' '{}'
  Save-FixtureFile "dist/0.12.0/$zip" 'corrupt'
  Copy-Item -LiteralPath $app -Destination "$dist/0.13.0/win-unpacked" -Recurse
  Save-FixtureFile 'dist/0.13.0/win-unpacked/LightMusic.exe' 'edit'
  $link = "$dist/0.14.0/win-unpacked"
  New-Item -ItemType Junction -Path $link -Target "$dist/notes" | Out-Null
  try {
    Save-FixtureFile "dist/$installer.version" "0.19.0 $setupHash"
    $blocked = $false
    try { & $cleaner -Apply } catch { $blocked = $_.Exception.Message -like '*Build this version*' }
    if (!$blocked) { throw 'Missing current-build guard' }
    Save-FixtureFile "dist/$installer.version" "0.20.0 $setupHash"
    & $cleaner
    Assert-Retained 'dist/0.8.0/win-unpacked/LightMusic.exe'
    Assert-Retained "dist/0.9.0/$zip"
    & $cleaner -Apply
    if ((Test-Path -LiteralPath "$dist/0.9.0") -or (Test-Path -LiteralPath "$dist/0.8.0")) { throw 'Old version not removed' }
    foreach ($v in '0.10.0','0.11.0','0.12.0','0.13.0','0.14.0','0.20.0','0.21.0','notes') { Assert-Retained "dist/$v/$zip" }
    Assert-Retained 'dist/0.11.0/win-unpacked/LightMusic Data/library.json'
    Assert-Retained 'dist/0.10.0/user.txt'
    Assert-Retained 'dist/0.13.0/win-unpacked/LightMusic.exe'
    Write-Output 'PASS selective cleanup, preview, stamp, versions, unknown files, portable data, tampering and links'
  } finally {
    if ((Get-Item -LiteralPath $link -Force).LinkType -eq 'Junction') { [IO.Directory]::Delete($link, $false) }
  }
} finally {
  if ($folder -eq "$project\.scratch\$name" -and !(Get-Item -LiteralPath $folder -Force).LinkType -and
      !@(Get-ChildItem -LiteralPath $folder -Recurse -Force -Attributes ReparsePoint).Count) {
    Remove-Item -LiteralPath $folder -Recurse -Force
  }
}
