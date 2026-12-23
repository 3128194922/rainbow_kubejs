$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$managed = Join-Path $root 'config-manager'
$modsDir = Join-Path $root '..\mods'

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function Get-ManagedPath([string]$RelativePath) {
    $path = Join-Path $managed $RelativePath
    Assert-True (Test-Path -LiteralPath $path -PathType Leaf) "缺少受管配置: $RelativePath"
    return $path
}

function Get-TomlValue([string]$RelativePath, [string]$Section, [string]$Key) {
    $path = Get-ManagedPath $RelativePath
    $text = Get-Content -Raw -LiteralPath $path
    $sectionPattern = '(?ms)^[ \t]*\[' + [regex]::Escape($Section) + '\][ \t]*\r?\n(.*?)(?=^[ \t]*\[|\z)'
    $sectionMatch = [regex]::Match($text, $sectionPattern)
    if (-not $sectionMatch.Success) { throw "$RelativePath 缺少节 [$Section]" }
    $keyPattern = '(?m)^[ \t]*' + [regex]::Escape($Key) + '[ \t]*=[ \t]*([^#\r\n]+)'
    $keyMatch = [regex]::Match($sectionMatch.Groups[1].Value, $keyPattern)
    if (-not $keyMatch.Success) { throw "$RelativePath [$Section] 缺少 $Key" }
    $value = $keyMatch.Groups[1].Value.Trim()
    if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) {
        return $value.Substring(1, $value.Length - 2)
    }
    return $value
}

function Get-PropertyMap([string]$RelativePath) {
    $map = @{}
    foreach ($line in Get-Content -LiteralPath (Get-ManagedPath $RelativePath)) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#') -or $trimmed.StartsWith('!')) { continue }
        $index = $trimmed.IndexOf('=')
        if ($index -lt 1) { continue }
        $map[$trimmed.Substring(0, $index).Trim()] = $trimmed.Substring($index + 1).Trim()
    }
    return $map
}

function Get-TopLevelTomlMap([string]$RelativePath) {
    $map = @{}
    foreach ($line in Get-Content -LiteralPath (Get-ManagedPath $RelativePath)) {
        if ($line -match '^\s*\[') { break }
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
        $index = $trimmed.IndexOf('=')
        if ($index -lt 1) { continue }
        $value = $trimmed.Substring($index + 1).Trim()
        if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        $map[$trimmed.Substring(0, $index).Trim()] = $value
    }
    return $map
}

$version = (Get-Content -Raw -LiteralPath (Join-Path $managed 'version.json') | ConvertFrom-Json).version
Assert-True ([System.Version]::Parse($version) -gt [System.Version]::new(1, 0, 14)) "config-manager version not bumped: $version"

$byepregen = 'byepregen.toml'
$expectedByePregen = @{
    'debug.disable-worldgen-features' = 'False'
    'worldgen.placed-features.enabled' = 'False'
    'worldgen.placed-features.local-optimizations' = 'True'
    'worldgen.placed-features.memoized-disk-plan' = 'True'
    'worldgen.arena.enabled' = 'True'
    'worldgen.arena.density-column-compiler' = 'True'
    'worldgen.arena.server-runtime' = 'False'
    'worldgen.surface.biome-cache' = 'True'
    'worldgen.misc.flat-cache-access' = 'True'
    'worldgen.misc.palette-lock' = 'True'
    'server.fast-chunk-ticking.enabled' = 'False'
    'chunk-saving.gc-free-worldgen' = 'False'
    'chunk-saving.retain-buffer' = 'True'
    'lighting.ya.enabled' = 'False'
}
foreach ($entry in $expectedByePregen.GetEnumerator()) {
    $parts = $entry.Key.Split('.')
    $section = ($parts[0..($parts.Length - 2)] -join '.')
    $key = $parts[$parts.Length - 1]
    $actual = Get-TomlValue $byepregen $section $key
    Assert-True ($actual -eq $entry.Value) "ByePreGen $($entry.Key)=$actual (expected $($entry.Value))"
}

$fast = 'fastchunkgen.toml'
$expectedFast = @{
    'generalOptimizations.reduceAllocations' = 'true'
    'generalOptimizations.optimizeAsyncChunkRequest' = 'true'
    'generalOptimizations.optimizeScheduling' = 'true'
    'generalOptimizations.midTickChunkTasksInterval' = '100000'
    'generalOptimizations.autoSave.mode' = 'ENHANCED'
    'generalOptimizations.autoSave.delay' = '20000'
    'ioSystem.optimizations' = 'true'
    'ioSystem.gcFreeChunkSerializer' = 'false'
    'ioSystem.replaceImpl' = 'true'
    'ioSystem.async' = 'true'
    'ioSystem.fireForgeChunkDataEvents' = 'true'
    'ioSystem.forgeChunkDataEventsOnMainThread' = 'true'
    'ioSystem.serializeBlockEntitiesOnMainThread' = 'true'
    'vanillaWorldGenOptimizations.enabled' = 'true'
    'vanillaWorldGenOptimizations.optimizeAquifer' = 'true'
    'threadedLighting.enabled' = 'true'
    'threadedWorldGen.enabled' = 'true'
    'threadedWorldGen.allowThreadedFeatures' = 'true'
    'threadedWorldGen.reduceLockRadius' = 'true'
    'threadedWorldGen.asyncScheduling' = 'true'
    'threadedWorldGen.allowGenerationCancellation' = 'true'
}
foreach ($entry in $expectedFast.GetEnumerator()) {
    $parts = $entry.Key.Split('.')
    $section = ($parts[0..($parts.Length - 2)] -join '.')
    $key = $parts[$parts.Length - 1]
    $actual = Get-TomlValue $fast $section $key
    Assert-True ($actual -eq $entry.Value) "FastChunkGen $($entry.Key)=$actual (expected $($entry.Value))"
}

$radium = Get-PropertyMap 'lithium.properties'
Assert-True ($radium['mixin.alloc.blockstate'] -eq 'false') 'Radium alloc.blockstate must yield to FerriteCore'
Assert-True ($radium['mixin.block.redstone_wire'] -eq 'false') 'Radium redstone wire optimization must yield to Alternate Current'
Assert-True ($radium['mixin.alloc.enum_values.redstone_wire'] -eq 'false') 'Radium redstone allocation patch must yield to Alternate Current'
Assert-True ($radium['mixin.world.chunk_access'] -eq 'false') 'Radium chunk access must yield to FastChunkGen'
Assert-True ($radium['mixin.chunk.no_locking'] -eq 'false') 'Radium must yield palette no-locking to ByePreGen 1.1.3.3'

function Get-TomlKey([string]$RelativePath, [string]$Key) {
    $text = Get-Content -Raw -LiteralPath (Get-ManagedPath $RelativePath)
    $pattern = '(?m)^[ \t]*' + [regex]::Escape($Key) + '[ \t]*=[ \t]*([^#\r\n]+)'
    $match = [regex]::Match($text, $pattern)
    if (-not $match.Success) { throw "$RelativePath 缺少 $Key" }
    $value = $match.Groups[1].Value.Trim()
    if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) {
        return $value.Substring(1, $value.Length - 2)
    }
    return $value
}

$collections = 'collections_of_optimizations-common.toml'
Assert-True ((Get-TomlValue $collections 'general' 'enabled') -eq 'true') 'Collections Of Optimizations master switch must stay enabled'
Assert-True ((Get-TomlValue $collections 'vanilla' 'dryRaycast') -eq 'true') 'CoO dryRaycast must remain enabled: mixin occupancy cannot be released by config'
Assert-True ((Get-TomlValue $collections 'vanilla' 'leanRaycast') -eq 'true') 'CoO leanRaycast must remain enabled alongside dryRaycast'

$solix = 'solix.toml'
$expectedSolix = @{
    parallel = 'true'
    parallelism = '0'
    throttle_ms = '10'
    propagation = 'targeted'
    safe_light_view = 'true'
    recheck_block_entity_emitters = 'true'
}
foreach ($entry in $expectedSolix.GetEnumerator()) {
    $actual = Get-TomlKey $solix $entry.Key
    Assert-True ($actual -eq $entry.Value) "Solix $($entry.Key)=$actual (expected $($entry.Value))"
}

$ferrite = 'ferritecore-mixin.toml'
$expectedFerrite = @{
    compactFastMap = 'false'
    useSmallThreadingDetector = 'false'
    cacheMultipartPredicates = 'true'
    multipartDeduplication = 'true'
    blockstateCacheDeduplication = 'true'
    modelResourceLocations = 'true'
    modelSides = 'true'
    replaceNeighborLookup = 'true'
    populateNeighborTable = 'false'
    replacePropertyMap = 'true'
    bakedQuadDeduplication = 'true'
}
foreach ($entry in $expectedFerrite.GetEnumerator()) {
    $actual = Get-TomlKey $ferrite $entry.Key
    Assert-True ($actual -eq $entry.Value) "FerriteCore $($entry.Key)=$actual (expected $($entry.Value))"
}

$flerovium = Get-Content -Raw -LiteralPath (Get-ManagedPath 'flerovium.json') | ConvertFrom-Json
Assert-True ([bool]$flerovium.entityBackFaceCulling) 'Flerovium entityBackFaceCulling must stay enabled'
Assert-True ([bool]$flerovium.itemBackFaceCulling) 'Flerovium itemBackFaceCulling must stay enabled'
Assert-True ([bool]$flerovium.reduceTerrainParticles) 'Flerovium reduceTerrainParticles must stay enabled'
Assert-True (-not [bool]$flerovium.disableSoundDistanceCull) 'Flerovium sound-distance culling must stay enabled'

$ixeris = 'ixeris.toml'
$expectedIxeris = @{
    enabledOnWindows = 'true'
    allowBusyWaitInFramerateLimiter = 'true'
    aggressiveCaching = 'false'
    flexibleThreading = 'true'
    fullyBlockingMode = 'false'
    eventPollingThreadPriority = '0'
    mouse = 'true'
    keyboard = 'false'
    messageOptimizationStrategy = 'DEFAULT'
}
foreach ($entry in $expectedIxeris.GetEnumerator()) {
    $actual = Get-TomlKey $ixeris $entry.Key
    Assert-True ($actual -eq $entry.Value) "Ixeris $($entry.Key)=$actual (expected $($entry.Value))"
}

$lazy = 'lazy_render_targets-client.toml'
$expectedLazy = @{
    enabled = 'true'
    idleSeconds = '20'
    log = 'false'
    smallFontPages = 'true'
}
foreach ($entry in $expectedLazy.GetEnumerator()) {
    $actual = Get-TomlKey $lazy $entry.Key
    Assert-True ($actual -eq $entry.Value) "Lazy Render Targets $($entry.Key)=$actual (expected $($entry.Value))"
}

$thread = 'thread_priorities-client.toml'
$expectedThread = @{
    driverThreads = 'true'
    backgroundThreads = 'true'
    renderThread = 'true'
    topPriorityWhileFocused = 'true'
    sharedPool = 'false'
    log = 'false'
}
foreach ($entry in $expectedThread.GetEnumerator()) {
    $actual = Get-TomlKey $thread $entry.Key
    Assert-True ($actual -eq $entry.Value) "Thread Priorities $($entry.Key)=$actual (expected $($entry.Value))"
}

$vmp = Get-PropertyMap 'vmp.properties'
$expectedVmp = @{
    deprecated_precache_biome_lookup = 'false'
    exp3_use_packet_priority_system = 'false'
    exp_use_packet_priority_system_block_update_consolidation = 'false'
    exp_use_optimized_chunk_ticking_iteration = 'false'
    optimized_entity_tracking_use_staging_area = 'true'
    show_async_loading_messages = 'true'
    show_chunk_tracking_messages = 'true'
    target_chunk_send_rate = '-1'
    use_async_chunks_on_login = 'true'
    use_async_chunks_on_some_commands = 'false'
    use_async_logging = 'true'
    use_async_portals = 'true'
    use_multiple_netty_event_loops = 'true'
    use_optimized_entity_tracking = 'true'
}
foreach ($entry in $expectedVmp.GetEnumerator()) {
    Assert-True ($vmp[$entry.Key] -eq $entry.Value) "HariPlayer/VMP $($entry.Key)=$($vmp[$entry.Key]) (expected $($entry.Value))"
}

$ruok = Get-TopLevelTomlMap 'RuOK.toml'
$expectedRuok = @{
    Hud = 'true'
    HudFPS = 'true'
    ParticlePerformance = 'false'
    VisibleCulling = 'false'
    onCull = 'false'
    CullEntity = 'false'
    CullBlockEntity = 'false'
    CullParticle = 'false'
    SoftCull = 'false'
    DynamicEntityBudget = 'false'
    EntityRenderPerformance = 'false'
    AsyncCompute = 'false'
    MaxEntityEntities = '8'
    EntityDistance = '4'
    MaxBlockEntityCount = '16'
    BlockEntityDistance = '4'
}
foreach ($entry in $expectedRuok.GetEnumerator()) {
    Assert-True ($ruok[$entry.Key] -eq $entry.Value) "RuOK $($entry.Key)=$($ruok[$entry.Key]) (expected $($entry.Value))"
}

$gnetum = Get-Content -Raw -LiteralPath (Get-ManagedPath 'gnetum.json') | ConvertFrom-Json
Assert-True ($gnetum.enabled.value -eq 'ON') 'Gnetum must be enabled'
Assert-True ($gnetum.showHudFps.value -eq 'ON') 'Gnetum showHudFps default must stay ON'
Assert-True ($gnetum.downscale.value -eq 'OFF') 'Gnetum downscale must stay OFF for HUD clarity'
Assert-True ([int]$gnetum.numberOfPasses -eq 3) 'Gnetum defaults to 3 HUD passes'
Assert-True ([int]$gnetum.maxFps -eq 60) 'Gnetum HUD FPS cap must be 60'
Assert-True ([int]$gnetum.screenMaxFps -eq 20) 'Gnetum screen HUD FPS cap must be 20'
Assert-True ($gnetum.mapVanillaElements.'gnetum:minecraft_hand'.enabled.value -eq 'AUTO') 'Gnetum hand element must remain AUTO'
Assert-True ([int]$gnetum.mapVanillaElements.'gnetum:minecraft_hand'.pass -eq 1) 'Gnetum hand element pass must remain 1'

$text = 'ModernUI/text.toml'
Assert-True ((Get-TomlKey $text 'useTextShadersInWorld') -eq 'true') 'ModernUI world text optimization must stay enabled'
Assert-True ((Get-TomlKey $text 'useComponentCache') -eq 'true') 'ModernUI component cache must stay enabled'
Assert-True ((Get-TomlKey $text 'allowAsyncLayout') -eq 'true') 'ModernUI async text layout must stay enabled'
Assert-True ((Get-TomlKey $text 'allowSDFTextIn2D') -eq 'true') 'ModernUI 2D SDF text must stay enabled'
Assert-True ((Get-TomlKey $text 'linearSamplingA8Atlas') -eq 'false') 'ModernUI A8 linear atlas sampling must stay disabled for perf'
Assert-True ((Get-TomlKey $text 'smartSDFShaders') -eq 'true') 'ModernUI smartSDFShaders must stay enabled after in-game A/B regression'
Assert-True ((Get-TomlKey 'ModernUI/client.toml' 'blurWithBackground') -eq 'true') 'ModernUI blur optimization must stay restricted to background screens'
Assert-True ((Get-TomlKey 'ModernUI/client.toml' 'useColorEmoji') -eq 'true') 'ModernUI color emoji must stay enabled after in-game A/B regression'

$apothic = Get-Content -Raw -LiteralPath (Get-ManagedPath 'apothic_attributes_categories.json') | ConvertFrom-Json
Assert-True (@($apothic.categories).Count -gt 0) 'Apothic Attributes Categories config must keep categories'
$apothicClient = 'apothic_attributes_categories-client.toml'
Assert-True ((Get-TomlKey $apothicClient 'enabled') -eq 'true') 'Apothic Attributes Categories UI must stay enabled'
Assert-True ((Get-TomlKey $apothicClient 'hideEmptyCategories') -eq 'true') 'Apothic Attributes Categories hide-empty must stay enabled'
Assert-True ((Get-TomlKey $apothicClient 'rememberSelectedCategory') -eq 'true') 'Apothic Attributes Categories remembers tab selection'

$bfcText = Get-Content -Raw -LiteralPath (Get-ManagedPath 'brute_force_culling_revived-client.toml')
function Assert-BfcValue([string]$Header, [string]$Key, [string]$Expected) {
    $sectionPattern = '(?ms)^\[' + [regex]::Escape($Header) + '\]\s*\r?\n(.*?)(?=^\[|\z)'
    $sectionMatch = [regex]::Match($bfcText, $sectionPattern)
    if (-not $sectionMatch.Success) { throw "BFC 缺少节 [$Header]" }
    $keyPattern = '(?m)^[ \t]*' + [regex]::Escape($Key) + '[ \t]*=[ \t]*([^#\r\n]+)'
    $keyMatch = [regex]::Match($sectionMatch.Groups[1].Value, $keyPattern)
    if (-not $keyMatch.Success) { throw "BFC [$Header] 缺少 $Key" }
    $actual = $keyMatch.Groups[1].Value.Trim()
    Assert-True ($actual -eq $Expected) "BFC [$Header] $Key=$actual (expected $Expected)"
}
Assert-BfcValue '"Cull entity"' 'enabled' 'true'
Assert-BfcValue '"Cull block entity"' 'enabled' 'true'
Assert-BfcValue '"Cull chunk"' 'enabled' 'true'
Assert-BfcValue '"Vegetation thinning"' 'enabled' 'true'
Assert-BfcValue '"Vegetation thinning"' '"start percent"' '25'
Assert-BfcValue '"Tick culling"' 'enabled' 'false'
Assert-BfcValue '"Async chunk rebuild"' 'enabled' 'true'
Assert-BfcValue '"Auto disable async rebuild"' 'enabled' 'true'

$version = Get-Content -Raw -LiteralPath (Get-ManagedPath 'fastchunkgen.toml') | Select-String -Pattern 'version\s*=\s*3'
Assert-True ($null -ne $version) 'FastChunkGen config version must be 3'

$groups = @(
    @{ Pattern = 'biomespy'; Files = @() },
    @{ Pattern = 'collections_of_optimizations'; Files = @('collections_of_optimizations-common.toml') },
    @{ Pattern = 'alternate_current'; Files = @() },
    @{ Pattern = 'smrb'; Files = @() },
    @{ Pattern = 'qnm'; Files = @() },
    @{ Pattern = 'radium'; Files = @('lithium.properties') },
    @{ Pattern = 'beefix'; Files = @() },
    @{ Pattern = 'hariplayer|hari_player'; Files = @('vmp.properties') },
    @{ Pattern = 'solix'; Files = @('solix.toml') },
    @{ Pattern = 'ferritecore'; Files = @('ferritecore-mixin.toml') },
    @{ Pattern = 'byepregen'; Files = @('byepregen.toml') },
    @{ Pattern = 'fastchunkgen'; Files = @('fastchunkgen.toml') },
    @{ Pattern = 'puzzleslib'; Files = @() },
    @{ Pattern = 'apothic_attributes_categories'; Files = @('apothic_attributes_categories.json', 'apothic_attributes_categories-client.toml') },
    @{ Pattern = 'ruok'; Files = @('RuOK.toml') },
    @{ Pattern = 'lazy_render_targets'; Files = @('lazy_render_targets-client.toml') },
    @{ Pattern = 'thread_priorities'; Files = @('thread_priorities-client.toml') },
    @{ Pattern = 'flerovium'; Files = @('flerovium.json') },
    @{ Pattern = 'ixeris'; Files = @('ixeris.toml') },
    @{ Pattern = 'modernui'; Files = @('ModernUI/bootstrap.properties', 'ModernUI/client.toml', 'ModernUI/common.toml', 'ModernUI/text.toml') },
    @{ Pattern = 'gnetum'; Files = @('gnetum.json') }
)
$jars = @(Get-ChildItem -LiteralPath $modsDir -File -Filter '*.jar' | Where-Object { $_.Name -match '优化' })
$unregistered = @()
foreach ($jar in $jars) {
    $matched = @($groups | Where-Object { $jar.Name -match $_.Pattern })
    if ($matched.Count -eq 0) { $unregistered += $jar.Name }
}
Assert-True ($unregistered.Count -eq 0) "存在未登记配置归属的“优化”模组: $($unregistered -join ', ')"
foreach ($group in $groups) {
    Assert-True (@($jars | Where-Object { $_.Name -match $group.Pattern }).Count -gt 0) "未找到文件名含优化且匹配 $($group.Pattern) 的模组"
    foreach ($file in $group.Files) { Get-ManagedPath $file | Out-Null }
}

Write-Output 'Optimization configs contract: PASS'
