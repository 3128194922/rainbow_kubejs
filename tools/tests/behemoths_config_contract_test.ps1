$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$configPath = Join-Path $root 'config-manager/behemoths/behemoths-common.toml'
$config = Get-Content -Raw -LiteralPath $configPath
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/version.json') | ConvertFrom-Json).version
$expectedBiomes = @(
    'minecraft:meadow',
    'minecraft:cherry_grove',
    'windswept:lavender_hills'
)

$matches = [regex]::Matches($config, '(?m)^\s*"Enable Pandemonium Voting"\s*=\s*false\s*$')
if ($matches.Count -ne 1) {
    throw 'behemoths managed config must disable Enable Pandemonium Voting exactly once'
}
if ([System.Version]::Parse($version) -le [System.Version]::new(1, 0, 7)) {
    throw "config-manager version was not bumped: $version"
}

foreach ($modifierName in @('overworld_spawns', 'mountain_spawns')) {
    $modifierPath = Join-Path $root "data/behemoths/forge/biome_modifier/$modifierName.json"
    $modifier = Get-Content -Raw -LiteralPath $modifierPath | ConvertFrom-Json
    $actualBiomes = @($modifier.biomes)
    $difference = @(Compare-Object -ReferenceObject $expectedBiomes -DifferenceObject $actualBiomes)
    if ($actualBiomes.Count -ne $expectedBiomes.Count -or $difference.Count -ne 0) {
        throw "$modifierName must only use the three optimal mountain biomes"
    }
}

$overworld = Get-Content -Raw -LiteralPath (Join-Path $root 'data/behemoths/forge/biome_modifier/overworld_spawns.json') | ConvertFrom-Json
$spawners = @($overworld.spawners)
$archzombie = @($spawners | Where-Object { $_.type -eq 'behemoths:archzombie' })
$turret = @($spawners | Where-Object { $_.type -eq 'behemoths:hollowborne_turret' })
if ($spawners.Count -ne 2 -or $archzombie.Count -ne 1 -or $turret.Count -ne 1) {
    throw 'overworld_spawns must contain one Archzombie and one Hollowborne Turret spawner'
}
if ($archzombie[0].minCount -ne 1 -or $archzombie[0].maxCount -ne 2 -or $archzombie[0].weight -ne 15) {
    throw 'overworld_spawns Archzombie weights or counts changed'
}
if ($turret[0].minCount -ne 1 -or $turret[0].maxCount -ne 1 -or $turret[0].weight -ne 5) {
    throw 'overworld_spawns Hollowborne Turret weights or counts changed'
}

$mountain = Get-Content -Raw -LiteralPath (Join-Path $root 'data/behemoths/forge/biome_modifier/mountain_spawns.json') | ConvertFrom-Json
if ($mountain.spawners.type -ne 'behemoths:hollowborne_turret' -or $mountain.spawners.minCount -ne 1 -or
    $mountain.spawners.maxCount -ne 1 -or $mountain.spawners.weight -ne 7) {
    throw 'mountain_spawns Hollowborne Turret weights or counts changed'
}

Write-Output 'Behemoths config contract: PASS'
