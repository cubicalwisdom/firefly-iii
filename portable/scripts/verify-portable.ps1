$ErrorActionPreference = 'Stop'

$repoRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')
Set-Location -LiteralPath $repoRoot

npm --workspace portable/electron test
