$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$frost = Get-Content -Raw (Join-Path $root 'startup_scripts/frost_curios/main.js')
$tags = Get-Content -Raw (Join-Path $root 'server_scripts/Tag.js')
$skillwheel = Get-Content -Raw (Join-Path $root 'server_scripts/curios_skill_system/Skillwheel.js')
$tooltip = Get-Content -Raw (Join-Path $root 'client_scripts/tooltips.js')

$charmItems = @(
    'rainbow:frostbite_ring',
    'rainbow:permafrost_crown',
    'rainbow:snowstrider_charm',
    'rainbow:glacial_lantern',
    'rainbow:frostheart_amulet',
    'rainbow:thermal_ward'
)

foreach ($id in $charmItems) {
    if ($frost -notmatch [regex]::Escape($id)) { throw "missing frost curio registration: $id" }
    if ($tags -notmatch [regex]::Escape($id)) { throw "missing frost curio tag: $id" }
}
if ($frost -notmatch 'rainbow:frostweave_cloak') { throw 'missing frostweave cloak registration' }
if ($tags -notmatch "curios:back.*rainbow:frostweave_cloak") { throw 'frostweave cloak is not in curios:back' }
if ($tags -notmatch "curios:charm.*rainbow:frostbite_ring") { throw 'charm slot tag for frost curios is missing' }

if ($frost -notmatch 'global\.frostCurioAttack' -or $frost -notmatch 'global\.frostCurioHurt') {
    throw 'frost curio attack/hurt hooks are missing'
}
if ($frost -notmatch 'frostCurioCrownTick' -or $frost -notmatch 'frostCurioCloakTick' -or $frost -notmatch 'frostCurioThermalTick') {
    throw 'frost curio tick handlers are missing'
}
if ($frost -notmatch '\.curioTick\(frostCurioCrownTick\)') {
    throw 'permafrost crown is not driven by curioTick'
}
$ringStart = $frost.IndexOf('event.create(FROSTBITE_RING_ID)')
$crownStart = $frost.IndexOf('event.create(PERMAFROST_CROWN_ID)')
$cloakStart = $frost.IndexOf('event.create(FROSTWEAVE_CLOAK_ID)')
if ($ringStart -lt 0 -or $crownStart -le $ringStart -or $cloakStart -le $crownStart) {
    throw 'frost curio registration order changed; cannot verify curioTick binding'
}
$ringBlock = $frost.Substring($ringStart, $crownStart - $ringStart)
$crownBlock = $frost.Substring($crownStart, $cloakStart - $crownStart)
if ($ringBlock -match 'curioTick') { throw 'frostbite ring must not own the crown curioTick' }
if ($crownBlock -notmatch '\.curioTick\(frostCurioCrownTick\)') {
    throw 'permafrost crown block is missing curioTick(frostCurioCrownTick)'
}
if ($frost -notmatch 'getBoundingBox\(\)\.inflate\(' -or $frost -notmatch 'getEntitiesWithin') {
    throw 'permafrost crown AABB scan is missing'
}
if ($frost -notmatch 'isSameTeam' -or $frost -notmatch 'isOwnedBy') {
    throw 'permafrost crown friend filter is missing MineTeam checks'
}
if ($frost -notmatch 'setTicksFrozen\(Math\.max') {
    throw 'permafrost crown does not fill the target threshold'
}
if ($frost -notmatch 'canApplySnowSpeed') { throw 'snowstrider does not reuse Windswept snow speed' }
if ($frost -notmatch 'freezeThreshold' -and $frost -notmatch 'tryTriggerFreeze') { throw 'frost curios are not linked to the freeze pipeline' }

if ($skillwheel -notmatch "registerSkill\('rainbow:glacial_lantern'") { throw 'glacial lantern skill is missing' }
if ($skillwheel -notmatch 'GLACIAL_LANTERN_RADIUS\s*=\s*6') { throw 'glacial lantern radius is not 6' }
if ($skillwheel -notmatch 'SecoundToTick\(25\)') { throw 'glacial lantern cooldown is not 25s' }
if ($tags -notmatch "'skillwheel:skills'.*rainbow:glacial_lantern") { throw 'glacial lantern is not in skillwheel:skills' }
if ($tags -notmatch "'skillwheel:skills_ui'.*rainbow:glacial_lantern") { throw 'glacial lantern is not in skillwheel:skills_ui' }

foreach ($id in @('frostbite_ring','permafrost_crown','frostweave_cloak','snowstrider_charm','glacial_lantern','frostheart_amulet','thermal_ward')) {
    if ($tooltip -notmatch [regex]::Escape("rainbow:$id")) { throw "missing tooltip: $id" }
    $texture = Join-Path $root "assets/rainbow/textures/item/$id.png"
    if (-not (Test-Path -LiteralPath $texture)) { throw "missing texture: $id" }
}

Write-Output 'frost curios contract: PASS'
