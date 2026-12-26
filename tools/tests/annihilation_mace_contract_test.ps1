$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$registry = Get-Content -Raw (Join-Path $root 'startup_scripts/Registry/Registry_item.js')
$weaponEffects = Get-Content -Raw (Join-Path $root 'startup_scripts/ForgeEvents/handleWeaponEffects.js')
$recipes = Get-Content -Raw (Join-Path $root 'server_scripts/Recipes.js')
$tooltips = Get-Content -Raw (Join-Path $root 'client_scripts/tooltips.js')
$startupConst = Get-Content -Raw (Join-Path $root 'startup_scripts/CONST.js')
$startupForgeEvents = Get-Content -Raw (Join-Path $root 'startup_scripts/ForgeEvents/main.js')
$lang = Get-Content -Raw (Join-Path $root 'assets/rainbow/lang/zh_cn.json')
$modelPath = Join-Path $root 'assets/rainbow/models/item/annihilation_mace.json'
$baseTexturePath = Join-Path $root 'assets/rainbow/textures/item/annihilation_mace.png'
$glowTexturePath = Join-Path $root 'assets/rainbow/textures/item/annihilation_mace_glow.png'

if ($startupConst -notmatch 'const ANNIHILATION_MACE_MAX_CHARGE_TICKS = 72000') {
    throw 'annihilation mace max charge duration is missing'
}
if ($registry -notmatch 'createAnnihilationMaceItem\(\)[\s\S]*?new JavaAdapter\(MaceItem,[\s\S]*?m_8105_[\s\S]*?m_7203_[\s\S]*?startUsingItem[\s\S]*?m_5551_') {
    throw 'annihilation mace MTI MaceItem adapter or right-click charge hooks are missing'
}
if ($registry -notmatch 'event\.createCustom\("rainbow:annihilation_mace",\s*\(\)\s*=>\s*createAnnihilationMaceItem\(\)\)') {
    throw 'annihilation mace custom registration is missing'
}
if ($lang -notmatch '"item\.rainbow\.annihilation_mace":\s*"歼灭重锤"') {
    throw 'annihilation mace lang entry is missing'
}
if ($weaponEffects -notmatch 'mainHand\.id == "rainbow:annihilation_mace"[\s\S]*?attacker\.fallDistance \* 0\.5[\s\S]*?kineticValue \* 2[\s\S]*?attacker\.fallDistance = 0') {
    throw 'annihilation mace kinetic damage effect is missing'
}
if ($recipes -notmatch 'event\.shaped\("rainbow:annihilation_mace",\s*\[\s*\[''[^'']*'',\s*''species:kinetic_core''[\s\S]*?''minecraft:blaze_rod''') {
    throw 'annihilation mace recipe is missing'
}
if ($tooltips -notmatch 'event\.addAdvanced\(''rainbow:annihilation_mace''[\s\S]*?下落距离[\s\S]*?动能伤害属性[\s\S]*?72000') {
    throw 'annihilation mace tooltip is missing'
}
if ($startupConst -notmatch 'const ANNIHILATION_MACE_ID = "rainbow:annihilation_mace"') {
    throw 'startup annihilation mace id is missing'
}
if ($startupForgeEvents -notmatch 'function handleAnnihilationMaceChargeEvent\(event, elapsedTicks\)[\s\S]*?LivingEntityUseItemEvent\$Tick') {
    throw 'empty annihilation mace charge tick event hook is missing'
}

foreach ($path in @($modelPath, $baseTexturePath, $glowTexturePath)) {
    if (-not (Test-Path -LiteralPath $path)) { throw "missing annihilation mace asset: $path" }
}

$model = Get-Content -Raw -LiteralPath $modelPath | ConvertFrom-Json
if ($model.textures.'0' -ne 'rainbow:item/annihilation_mace') {
    throw 'base texture reference is not rainbow:item/annihilation_mace'
}
if ($model.textures.glow -ne 'rainbow:item/annihilation_mace_glow') {
    throw 'glow texture reference is not rainbow:item/annihilation_mace_glow'
}

$expectedGlowParts = @('core', 'core_part', 'core_part0')
foreach ($part in $expectedGlowParts) {
    $basePart = $model.elements | Where-Object { $_.name -eq $part }
    $glowPart = $model.elements | Where-Object { $_.name -eq "${part}_glow" }
    if ($null -eq $basePart -or $null -eq $glowPart) {
        throw "missing base or glow element for $part"
    }
    if (($basePart.from -join ',') -ne ($glowPart.from -join ',') -or ($basePart.to -join ',') -ne ($glowPart.to -join ',')) {
        throw "glow element geometry differs from $part"
    }
    if ($glowPart.forge_data.block_light -ne 15 -or $glowPart.forge_data.sky_light -ne 15) {
        throw "glow element $part does not use full-bright forge_data"
    }
    foreach ($face in $glowPart.faces.PSObject.Properties) {
        if ($face.Value.texture -ne '#glow') {
            throw "glow element $part face $($face.Name) does not use #glow"
        }
    }
}

foreach ($element in $model.elements | Where-Object { $_.name -like '*_glow' }) {
    if ($element.name -notin ($expectedGlowParts | ForEach-Object { "${_}_glow" })) {
        throw "unexpected glow element: $($element.name)"
    }
}

$firstPerson = $model.display.firstperson_righthand
if ($firstPerson.rotation[1] -ne -90 -or $firstPerson.scale[0] -gt 0.7) {
    throw 'first-person display transform does not fit the enlarged hammer model'
}
if ($model.display.gui.rotation[0] -ne 25 -or $model.display.gui.scale[0] -gt 0.7) {
    throw 'gui display transform does not fit the enlarged hammer model'
}

Add-Type -AssemblyName System.Drawing
$baseBitmap = [System.Drawing.Bitmap]::FromFile($baseTexturePath)
$glowBitmap = [System.Drawing.Bitmap]::FromFile($glowTexturePath)
try {
    if ($baseBitmap.Width -ne 64 -or $baseBitmap.Height -ne 64) {
        throw 'base texture is not 64x64'
    }
    if ($glowBitmap.Width -ne 64 -or $glowBitmap.Height -ne 64) {
        throw 'glow texture is not 64x64'
    }

    $opaqueGlowPixels = 0
    for ($y = 0; $y -lt $glowBitmap.Height; $y++) {
        for ($x = 0; $x -lt $glowBitmap.Width; $x++) {
            $glowPixel = $glowBitmap.GetPixel($x, $y)
            if ($glowPixel.A -eq 0) { continue }
            if ($glowPixel.A -ne 255) {
                throw "glow texture has partial alpha at $x,$y"
            }
            $basePixel = $baseBitmap.GetPixel($x, $y)
            if ($basePixel.R -ne $glowPixel.R -or $basePixel.G -ne $glowPixel.G -or $basePixel.B -ne $glowPixel.B) {
                throw "glow texture color differs from base texture at $x,$y"
            }
            $saturation = $glowPixel.GetSaturation()
            $hue = if ($saturation -gt 0) { $glowPixel.GetHue() } else { 0 }
            if ($saturation -lt 0.18 -or $hue -lt 144 -or $hue -gt 198) {
                throw "non-cyan pixel leaked into glow texture at $x,$y"
            }
            $opaqueGlowPixels++
        }
    }

    if ($opaqueGlowPixels -ne 676) {
        throw "unexpected glow mask pixel count: $opaqueGlowPixels"
    }
}
finally {
    $baseBitmap.Dispose()
    $glowBitmap.Dispose()
}

Write-Output 'annihilation mace contract: PASS'
