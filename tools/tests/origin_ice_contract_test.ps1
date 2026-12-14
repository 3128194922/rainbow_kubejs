$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$blockRegistry = Get-Content -Raw (Join-Path $root 'startup_scripts/Registry/Registry_block.js')
$itemRegistry = Get-Content -Raw (Join-Path $root 'startup_scripts/Registry/Registry_item.js')
$const = Get-Content -Raw (Join-Path $root 'startup_scripts/CONST.js')
$loot = Get-Content -Raw (Join-Path $root 'server_scripts/Loot.js')
$lang = Get-Content -Raw (Join-Path $root 'assets/rainbow/lang/zh_cn.json')
$blockTexture = Join-Path $root 'assets/rainbow/textures/block/origin_ice_ore.png'
$itemTexture = Join-Path $root 'assets/rainbow/textures/item/origin_ice.png'

if ($const -notmatch "const MapColor = Java\.loadClass\('net\.minecraft\.world\.level\.material\.MapColor'\)") {
    throw 'MapColor class is not loaded in CONST.js'
}
$originIceRegistration = [regex]::Match($blockRegistry, 'event\.create\("rainbow:origin_ice_ore"[^\r\n]*').Value
if (-not $originIceRegistration) {
    throw 'origin ice ore registration is missing'
}
if ($originIceRegistration -match '\.default(?:Translucent|Cutout)\(\)') {
    throw 'origin ice ore must use opaque rendering'
}
if ($originIceRegistration -notmatch '\.mapColor\(MapColor\.ICE\)') {
    throw 'origin ice ore does not use the ice map color'
}
if ($itemRegistry -notmatch 'event\.create\("rainbow:origin_ice",\s*"basic"\)') {
    throw 'origin ice item is not registered'
}
if ($loot -notmatch "event\.addBlock\('rainbow:origin_ice_ore'[\s\S]*?pool\.addItem\('rainbow:origin_ice'\)") {
    throw 'origin ice ore loot table does not drop rainbow:origin_ice'
}
if ($loot -match 'legendary_monsters:primal_ice_shard') {
    throw 'origin ice ore still references the removed legendary_monsters shard'
}
if ($lang -notmatch '"block\.rainbow\.origin_ice_ore":\s*"始冰矿"') {
    throw 'origin ice ore lang entry is missing'
}
if ($lang -notmatch '"item\.rainbow\.origin_ice":\s*"始冰"') {
    throw 'origin ice item lang entry is missing'
}

foreach ($texture in @($blockTexture, $itemTexture)) {
    if (-not (Test-Path -LiteralPath $texture)) { throw "missing texture: $texture" }
}

Add-Type -AssemblyName System.Drawing
$bitmap = [System.Drawing.Bitmap]::FromFile($blockTexture)
try {
    if ($bitmap.Width -ne 16 -or $bitmap.Height -ne 16) { throw 'origin ice ore texture is not 16x16' }
    $nonOpaque = 0
    for ($y = 0; $y -lt $bitmap.Height; $y++) {
        for ($x = 0; $x -lt $bitmap.Width; $x++) {
            $alpha = $bitmap.GetPixel($x, $y).A
            if ($alpha -ne 255) { $nonOpaque++ }
        }
    }
    if ($nonOpaque -gt 0) { throw "origin ice ore texture has $nonOpaque non-opaque pixels" }
}
finally { $bitmap.Dispose() }

Write-Output 'origin ice contract: PASS'
