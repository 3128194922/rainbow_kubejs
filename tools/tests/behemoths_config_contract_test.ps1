$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$configPath = Join-Path $root 'config-manager/behemoths/behemoths-common.toml'
$config = Get-Content -Raw -LiteralPath $configPath
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/version.json') | ConvertFrom-Json).version

$matches = [regex]::Matches($config, '(?m)^\s*"Enable Pandemonium Voting"\s*=\s*false\s*$')
if ($matches.Count -ne 1) {
    throw 'behemoths managed config must disable Enable Pandemonium Voting exactly once'
}
if ([System.Version]::Parse($version) -le [System.Version]::new(1, 0, 7)) {
    throw "config-manager version was not bumped: $version"
}

Write-Output 'Behemoths config contract: PASS'
