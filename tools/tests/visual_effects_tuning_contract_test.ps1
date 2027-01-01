$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/version.json') | ConvertFrom-Json).version
if ([System.Version]::Parse($version) -le [System.Version]::new(1, 0, 13)) {
    throw "config-manager version was not bumped: $version"
}

function Assert-Value([object]$Actual, [object]$Expected, [string]$Message) {
    if ($Actual -ne $Expected) {
        throw "$Message (actual=$Actual expected=$Expected)"
    }
}

function Assert-Number([double]$Actual, [double]$Expected, [string]$Message) {
    if ([Math]::Abs($Actual - $Expected) -gt 0.000001) {
        throw "$Message (actual=$Actual expected=$Expected)"
    }
}

function Assert-TomlLine([string]$Text, [string]$Key, [string]$Expected, [string]$File) {
    $pattern = '(?m)^\s*' + [regex]::Escape($Key) + '\s*=\s*' + [regex]::Escape($Expected) + '\s*$'
    if ([regex]::Matches($Text, $pattern).Count -lt 1) {
        throw "$File must contain $Key = $Expected"
    }
}

$propertiesPath = Join-Path $root 'config-manager/let_there_be_atmosphere/settings.properties'
$properties = @{}
foreach ($line in Get-Content -LiteralPath $propertiesPath) {
    if ($line -notmatch '^\s*[^#].*=') { continue }
    $index = $line.IndexOf('=')
    $properties[$line.Substring(0, $index).Trim()] = $line.Substring($index + 1).Trim()
}

$expectedProperties = @{
    'fx.groundMist' = 'false'
    'fx.swampMist' = 'false'
    'fx.groundLitter' = 'true'
    'fx.groundLitterAmount' = '0.0'
    'fx.fallingLeaves' = 'false'
    'fx.fallingLeavesAmount' = '0.0'
    'fx.litterSounds' = 'false'
    'fx.shadowResolution' = '0'
    'fx.waterReflections' = 'false'
    'fx.skyReflection' = 'true'
    'fx.indoorSunbeams' = 'false'
    'fx.grade' = 'true'
    'fx.ambientOcclusion' = 'true'
    'fx.bloom' = 'true'
    'fx.sunShadows' = 'false'
    'fx.cloudShadows' = 'false'
    'fx.caustics' = 'true'
    'fx.waterSparkles' = 'true'
    'fx.wetSurfaces' = 'true'
    'fx.starSky' = 'true'
    'fx.windSway' = 'true'
    'fx.stemPulse' = 'false'
    'fx.grassBlades' = 'false'
    'fx.ripples' = 'false'
    'fx.rainRings' = 'false'
    'fx.rainSplashes' = 'false'
    'fx.shoreFoam' = 'false'
    'fx.waterWake' = 'false'
    'fx.waterfallFoam' = 'false'
    'fx.fishJumps' = 'false'
    'fx.wetPlayer' = 'false'
    'fx.underwaterBubbles' = 'false'
    'fx.caveDust' = 'false'
    'fx.caveDrips' = 'false'
    'fx.fireflies' = 'false'
    'fx.breathPuffs' = 'false'
    'fx.footstepPuffs' = 'false'
    'fx.butterflies' = 'false'
    'fx.rainbows' = 'false'
    'fx.tumbleweeds' = 'false'
    'fx.blizzard' = 'false'
    'fx.sandstorm' = 'false'
    'fx.stormRain' = 'false'
    'fx.stormRange' = 'false'
    'fx.stormClouds' = 'false'
    'fx.stormBolts' = 'false'
    'fx.stormWind' = 'false'
    'fx.lensDrops' = 'false'
    'fx.livingWind' = 'false'
}
foreach ($key in $expectedProperties.Keys) {
    Assert-Value $properties[$key] $expectedProperties[$key] "Let There Be Atmosphere $key"
}

$living = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/livinghorizons.json') | ConvertFrom-Json
$expectedLivingTrue = @(
    'enabled', 'waterRipples', 'shoreWaves', 'surfSpray', 'oceanSwells', 'boatWakes',
    'footprints', 'crystalGlints', 'floatingLeaves', 'wetDrips',
    'swampBubbles', 'elytraTrails', 'butterflies', 'birds', 'waterLife', 'livingWorld'
)
$expectedLivingFalse = @(
    'depthFog', 'softFogEdge', 'caveFog', 'colorGrading', 'skyGradient', 'cloudShading',
    'aerialPerspective', 'groundFog', 'biomeAtmosphere', 'biomeFog', 'heatShimmer',
    'wetSurfaces', 'lightningGlow', 'slantedRain', 'twinklingStars', 'milkyWay', 'aurora',
    'shootingStars', 'sunShading', 'sunShadows', 'cloudShadows', 'contactShadows',
    'lightShafts', 'sunGlare', 'sunRays', 'vignette', 'warmLight', 'moonlight',
    'torchFlicker', 'sunGlitter', 'snowGlitter', 'moonGlitter', 'waterCaustics',
    'cloudTint', 'rainRipples', 'grassTufts', 'miniFlowers', 'pebbles', 'groundTwigs',
    'mushrooms', 'shells', 'fallenLeaves', 'windGusts', 'smokeWind', 'waterfalls',
    'leafSnow', 'fireEmbers', 'lavaSteam', 'fallingLeaves', 'windStreaks', 'fireflies',
    'airParticles', 'desertLife', 'coldLife', 'treeTwigs', 'plantSway', 'leavesSway'
)
foreach ($key in $expectedLivingTrue) {
    Assert-Value ([bool]$living.$key) $true "Living Horizons $key"
}
foreach ($key in $expectedLivingFalse) {
    Assert-Value ([bool]$living.$key) $false "Living Horizons $key"
}
Assert-Number ([double]$living.tuftDensity) 0.75 'Living Horizons tuftDensity'
Assert-Number ([double]$living.tuftDistance) 32 'Living Horizons tuftDistance'

$particular = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/particular-common.toml')
Assert-TomlLine $particular 'fallingLeaves' 'false' 'particular-common.toml'
Assert-TomlLine $particular 'rainRipples' 'false' 'particular-common.toml'
Assert-TomlLine $particular 'waterSplash' 'true' 'particular-common.toml'
Assert-TomlLine $particular 'cascades' 'true' 'particular-common.toml'
Assert-TomlLine $particular 'fireflies' 'true' 'particular-common.toml'
Assert-TomlLine $particular 'caveDust' 'true' 'particular-common.toml'
Assert-TomlLine $particular 'rainbows' 'true' 'particular-common.toml'

$particleRain = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/particlerain/config.json') | ConvertFrom-Json
Assert-Number $particleRain.perf.particleAmount 1500 'Particle Rain particleAmount'
Assert-Number $particleRain.perf.particleStormDensity 1.5 'Particle Rain particleStormDensity'
Assert-Number $particleRain.perf.particleDistance 16 'Particle Rain particleDistance'
Assert-Number $particleRain.perf.surfaceRange 100 'Particle Rain surfaceRange'
Assert-Value ([bool]$particleRain.compat.renderDefaultRain) $false 'Particle Rain renderDefaultRain'
Assert-Value ([bool]$particleRain.compat.renderDefaultSnow) $false 'Particle Rain renderDefaultSnow'
Assert-Value ([bool]$particleRain.compat.doDefaultSplashing) $false 'Particle Rain doDefaultSplashing'

$hoarfrost = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/hoarfrost-client.toml')
Assert-TomlLine $hoarfrost 'quality' '"LOW"' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'density' '1.0' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'particleRain' 'true' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'livingWind' 'true' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'footprints' 'true' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'powder' 'true' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'cover' 'false' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'distant' 'false' 'hoarfrost-client.toml'
Assert-TomlLine $hoarfrost 'snowyLeaves' 'false' 'hoarfrost-client.toml'

$explosive = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/explosiveenhancement.toml')
Assert-TomlLine $explosive 'modEnabled' 'true' 'explosiveenhancement.toml'
Assert-TomlLine $explosive 'showDefaultExplosion' 'false' 'explosiveenhancement.toml'
Assert-TomlLine $explosive 'showDefaultExplosionUnderwater' 'false' 'explosiveenhancement.toml'

$visuality = Get-Content -Raw -LiteralPath (Join-Path $root 'config-manager/visuality/config.toml')
if ($visuality -notmatch '(?ms)\[waterCircle\].*?enabled\s*=\s*true.*?density\s*=\s*16') {
    throw 'visuality/config.toml must keep waterCircle enabled at density 16'
}

Write-Output 'Visual effects tuning contract: PASS'
