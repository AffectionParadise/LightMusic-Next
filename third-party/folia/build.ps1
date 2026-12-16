$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '../..')
try {
    npm.cmd run build:folia
    if ($LASTEXITCODE -ne 0) { throw 'Folia build failed' }
} finally {
    Pop-Location
}
