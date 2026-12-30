$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$startup = Get-Content -Raw (Join-Path $root 'startup_scripts/cac_curios/main.js')
$server = Get-Content -Raw (Join-Path $root 'server_scripts/cac_curios/main.js')
$tooltip = Get-Content -Raw (Join-Path $root 'client_scripts/cac_curios/tooltips.js')

$items = @(
    'rainbow:watchers_eye',
    'rainbow:rewind_talisman',
    'rainbow:rat_king_whistle',
    'rainbow:reflux_ring',
    'rainbow:copper_golem_key'
)

foreach ($id in $items) {
    if ($startup -notmatch [regex]::Escape($id)) { throw "missing CAC curio registration: $id" }
    if ($server -notmatch [regex]::Escape($id)) { throw "missing CAC curio logic: $id" }
    if ($tooltip -notmatch [regex]::Escape($id)) { throw "missing CAC curio tooltip: $id" }
}

if ($startup -notmatch "'curios:charm'") { throw 'charm curio tag is missing' }
if ($startup -match "'curios:(ring|rings|necklace|body|hands|feet|belt)'") { throw 'unsupported curio slot remains' }
if ($startup -notmatch 'attachCuriosCapability') { throw 'Curios capability is missing' }
if ($startup -notmatch 'curioTick') { throw 'curioTick callbacks are missing' }
if ($startup -match 'Java\.(loadClass|tryLoadClass)') { throw 'Java class loading must stay in CONST.js' }
if ($server -match 'Java\.(loadClass|tryLoadClass)') { throw 'Java class loading must stay in CONST.js' }
if ($startup -match '\?\.' -or $server -match '\?\.') { throw 'optional chaining is forbidden' }
if ($server -match 'Math\.PI') { throw 'Math.PI is undefined in Rhino; use a numeric constant' }

$skillHandlers = @{
    'rainbow:rewind_talisman' = 'CAC_REWIND_TALISMAN_ID'
    'rainbow:rat_king_whistle' = 'CAC_RAT_KING_WHISTLE_ID'
    'rainbow:copper_golem_key' = 'CAC_COPPER_GOLEM_KEY_ID'
}
foreach ($id in $skillHandlers.Keys) {
    if ($server -notmatch ('registerSkill\(' + [regex]::Escape($skillHandlers[$id]))) { throw "missing skill wheel handler: $id" }
}
if ($server -notmatch "event\.add\('skillwheel:skills', \[CAC_RAT_KING_WHISTLE_ID, CAC_COPPER_GOLEM_KEY_ID\]\)") { throw 'rat king whistle / copper golem key missing from skillwheel:skills' }
if ($server -notmatch "event\.add\('skillwheel:skills_ui', \[CAC_RAT_KING_WHISTLE_ID, CAC_COPPER_GOLEM_KEY_ID\]\)") { throw 'rat king whistle / copper golem key missing from skillwheel:skills_ui' }
$golemSummon = [regex]::Match($server, 'function cacSummonGolem[\s\S]*?(?=\nfunction cacSetRewindAnchor)').Value
if ($golemSummon -match '\.setYRot\(') { throw 'copper golem summon uses unsupported setYRot' }
if ($golemSummon -notmatch '\.setRotation\(') { throw 'copper golem summon must use setRotation(yaw, pitch)' }
if ($golemSummon -match 'cacNbt\(') { throw 'copper golem summon must not mutate equipped Curios stack NBT' }
$golemTick = [regex]::Match($server, 'function cacTickCopperGolemSpring[\s\S]*?(?=\n// 卸下窥视者之眼)').Value
if ($golemTick -match 'cacNbt\(|nbt\.put') { throw 'copper golem tick must not write equipped stack NBT (Curios treats NBT changes as unequip)' }
if ($golemTick -notmatch 'cacActiveGolems\(') { throw 'copper golem tick must scan owned golems instead of stack NBT' }
$ratSummon = [regex]::Match($server, 'function cacSummonRats[\s\S]*?(?=\nfunction cacActiveGolem)').Value
if ($ratSummon -match '\.setYRot\(') { throw 'rat summon uses unsupported setYRot' }
if ($ratSummon -notmatch '\.setRotation\(') { throw 'rat summon must use setRotation(yaw, pitch)' }
if ($ratSummon -notmatch 'setPersistenceRequired\(') { throw 'rat summon must mark rats persistence required' }
if ($ratSummon -notmatch 'cacFindRatSpawn\(') { throw 'rat summon must pick a collision-free spawn position' }
if ($ratSummon -notmatch "new ResourceLocation\('rainbow', 'off_work_time'\)") { throw 'rat summon must resolve the off_work_time effect' }
if ($ratSummon -notmatch 'potionEffects\.add\(offWorkEffect, CAC_RAT_COOLDOWN_TICKS, 0, false, false\)') { throw 'rat summon must apply off_work_time with the active cooldown duration' }
if ($ratSummon -notmatch "putDouble\('CACCurioExpire', level\.getTime\(\) \+ CAC_RAT_COOLDOWN_TICKS\)") { throw 'rat fallback expiry must match the active cooldown' }
if ($server -notmatch 'function cacActiveRats\(player\)') { throw 'rat lookup must scan by owner instead of UUID map' }
if ($server -notmatch "String\(entity\.getType\(\)\) !== 'caverns_and_chasms:rat'") { throw 'rat lookup must filter rat entity type' }
if ($ratSummon -match 'cacNbt\(') { throw 'rat summon must not mutate equipped Curios stack NBT' }
$ratTick = [regex]::Match($server, 'function cacTickRatKingWhistle[\s\S]*?(?=\nfunction cacTickCopperGolemSpring)').Value
if ($ratTick -match 'cacNbt\(|nbt\.put') { throw 'rat tick must not write equipped stack NBT (Curios treats NBT changes as unequip)' }
if ($ratTick -notmatch 'now \+ CAC_RAT_COOLDOWN_TICKS') { throw 'rat fallback lifetime must match the active cooldown' }
if ($server -match "putString\('ratUuids'") { throw 'rat code must not write ratUuids into item NBT' }

$peeperTick = [regex]::Match($server, 'function cacTickPeeperEye[\s\S]*?(?=\nfunction cacTickRewindCharm)').Value
if ($peeperTick -match 'MobEffects\.MOVEMENT_SPEED') { throw 'watchers eye speed must use attribute modifier instead of potion effect' }
if ($peeperTick -notmatch 'cacSetPeeperSpeed\(') { throw 'watchers eye tick must toggle speed attribute' }
if ($server -notmatch 'function cacSetPeeperSpeed\(') { throw 'watchers eye attribute helper is missing' }
if ($server -notmatch 'unequipPeeperEye') { throw 'watchers eye unequip cleanup is missing' }
if ($startup -notmatch "cacCurioUnequip\('unequipPeeperEye'") { throw 'watchers eye unequip hook is missing' }
if ($server -notmatch 'EntityEvents\.hurt') { throw 'reflux ring hurt hook is missing' }
if ($server -notmatch 'CAC_REFLUX_COOLDOWN_TICKS = 60') { throw 'reflux ring cooldown is missing' }
if ($server -notmatch 'CAC_SUMMON_LIFETIME_TICKS = 1200') { throw 'summon lifetime is missing' }
if ($server -notmatch 'CAC_RAT_COOLDOWN_TICKS = 1200') { throw 'rat king whistle cooldown is missing' }
$ratUse = [regex]::Match($server, 'function cacUseRatKingWhistle[\s\S]*?(?=\nfunction cacUseCopperGolemSpring)').Value
if ($ratUse -notmatch 'addCooldown\(CAC_RAT_KING_WHISTLE_ID, CAC_RAT_COOLDOWN_TICKS\)') { throw 'rat active skill must use CAC_RAT_COOLDOWN_TICKS' }
if ($server -notmatch 'setTuningForkPos') { throw 'copper golem follow target is missing' }
if ($server -notmatch "caverns_and_chasms:rat") { throw 'rat summon is missing' }
if ($server -notmatch "caverns_and_chasms:copper_golem") { throw 'copper golem summon is missing' }

Write-Output 'CAC curios contract: PASS'
