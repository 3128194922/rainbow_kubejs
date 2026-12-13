$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$startup = Get-Content -Raw (Join-Path $root 'startup_scripts/fishing_curios/main.js')
$events = Get-Content -Raw (Join-Path $root 'startup_scripts/fishing_curios/events.js')
$server = Get-Content -Raw (Join-Path $root 'server_scripts/fishing_curios/main.js')
$recipes = Get-Content -Raw (Join-Path $root 'server_scripts/fishing_curios/recipes.js')
$tags = Get-Content -Raw (Join-Path $root 'server_scripts/Tag.js')
$tooltip = Get-Content -Raw (Join-Path $root 'client_scripts/tooltips.js')
$clientState = Get-Content -Raw (Join-Path $root 'client_scripts/fishing_curios/main.js')

$items = @(
    'rainbow:cork_charm',
    'rainbow:trap_charm',
    'rainbow:treasure_charm',
    'rainbow:golden_hook_charm',
    'rainbow:angler_medal',
    'rainbow:patience_charm',
    'rainbow:precision_charm',
    'rainbow:combo_charm',
    'rainbow:legendary_hunter_charm',
    'rainbow:chest_magnet_charm',
    'rainbow:sonar_charm',
    'rainbow:tide_heart',
    'rainbow:lunar_pendant',
    'rainbow:magma_pendant',
    'rainbow:abyss_compass',
    'rainbow:storm_bell',
    'rainbow:bait_pouch',
    'rainbow:journal_scholar',
    'rainbow:release_charm'
)

foreach ($id in $items) {
    if ($startup -notmatch [regex]::Escape($id)) { throw "missing fishing curio registration: $id" }
    if ($tags -notmatch [regex]::Escape($id)) { throw "missing fishing curio charm tag: $id" }
    if ($tooltip -notmatch [regex]::Escape($id)) { throw "missing fishing curio tooltip: $id" }
    if ($recipes -notmatch [regex]::Escape($id)) { throw "missing fishing curio recipe: $id" }
}

foreach ($attribute in @(
    'stardew_fishing:bar_size',
    'stardew_fishing:line_strength',
    'stardew_fishing:treasure_chance_bonus',
    'stardew_fishing:golden_chest_bonus',
    'stardew_fishing:exp_multiplier'
)) {
    if ($startup -notmatch [regex]::Escape($attribute)) { throw "missing Stardew attribute: $attribute" }
}

if ($tooltip -notmatch 'FISHING_ATTRIBUTE_TOOLTIPS') { throw 'attribute tooltip value block is missing' }
if ($tooltip -notmatch '当前总值') { throw 'attribute tooltip does not show current value' }
if ($tooltip -notmatch 'FISHING_INFO_TOOL_TOOLTIPS') { throw 'Tide informational tool tooltips are missing' }
if ($tooltip -notmatch 'global\.fishingCuriosClientState') { throw 'tooltip does not read live state' }
if ($clientState -notmatch 'fishing_curios_state') { throw 'client state channel is missing' }
if ($server -notmatch 'FISHING_CURIOS_SYNC_CHANNEL') { throw 'server does not sync tooltip state' }
if ($server -notmatch 'fishingCuriosSyncState') { throw 'server sync function is missing' }

foreach ($event in @(
    'net.minecraftforge.event.entity.player.ItemFishedEvent',
    'com.bonker.stardewfishing.server.event.StardewMinigameStartedEvent',
    'com.bonker.stardewfishing.server.event.StardewMinigameEndedEvent',
    'com.bonker.stardewfishing.server.event.StardewMinigameModifyRewardsEvent'
)) {
    if ($events -notmatch [regex]::Escape($event)) { throw "missing fishing event hook: $event" }
}

if ($server -match 'ForgeEvents') { throw 'ForgeEvents must not be used from server_scripts' }
if ($server -notmatch 'global\.fishingCuriosOnItemFished') { throw 'fishing ItemFished dispatcher is missing' }
if ($server -notmatch 'global\.fishingCuriosOnStardewStarted') { throw 'Stardew start dispatcher is missing' }
if ($server -notmatch 'global\.fishingCuriosOnStardewEnded') { throw 'Stardew end dispatcher is missing' }
if ($server -notmatch 'global\.fishingCuriosOnStardewModifyRewards') { throw 'Stardew reward dispatcher is missing' }

if ($server -notmatch 'TideHookAccessorClass\.getHook') { throw 'Tide hook accessor is missing' }
if ($server -notmatch 'TideModClass\.FISHING_MANAGER\.selectCatch') { throw 'Tide bonus catch roll is missing' }
if ($server -notmatch 'FishingCuriosTideCharge') { throw 'Tide heart charge state is missing' }
if ($server -notmatch 'FishingCuriosPrecision') { throw 'precision reward state is missing' }
if ($server -notmatch 'FISHING_CURIOS_LEGENDARY_KEY') { throw 'legendary reward state is missing' }

foreach ($tool in @(
    'tide:pocket_watch',
    'tide:lunar_calendar',
    'tide:depth_meter',
    'tide:climate_gauge',
    'tide:weather_radio',
    'tide:fish_finder'
)) {
    if ($tags -notmatch [regex]::Escape($tool)) { throw "missing Tide informational charm tag: $tool" }
    if ($startup -notmatch [regex]::Escape($tool)) { throw "missing Tide informational Curios capability: $tool" }
}

if ($startup -match 'Java\.(loadClass|tryLoadClass)') { throw 'Java class loading must stay in CONST.js' }
if ($server -match 'Java\.(loadClass|tryLoadClass)') { throw 'Java class loading must stay in CONST.js' }
if ($startup -match '\?\.' -or $server -match '\?\.') { throw 'optional chaining is forbidden' }

Write-Output 'fishing curios contract: PASS'
