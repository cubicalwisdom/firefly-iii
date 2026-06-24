$ErrorActionPreference = 'Stop'

$repoRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')
Set-Location -LiteralPath $repoRoot

if (-not $env:FIREFLY_PORTABLE_PHP) {
    Write-Host 'FIREFLY_PORTABLE_PHP is not set. The wrapper will look for portable\runtime\php\php.exe.'
}

npm --workspace portable/electron run dev
