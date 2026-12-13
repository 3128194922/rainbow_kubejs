// priority: 500
// ==========================================
// 🌬️ 风属性饰品（Living Wind）
// 4 件 charm：风压护符、静风坠饰、风蚀护符、风眼罗盘
// 2 件 back：逆风之盾、风语者披风
// 所有判定读取服务端 WindApi.getAt()，客户端只做展示。
// 约定：本文件把「背风」定义为移动/视线方向与风向同向（风从背后吹来）。
// ==========================================

const WIND_PRESSURE_CHARM_ID = 'rainbow:wind_pressure_charm'
const STILL_AIR_PENDANT_ID = 'rainbow:still_air_pendant'
const WIND_EROSION_CHARM_ID = 'rainbow:wind_erosion_charm'
const WIND_EYE_COMPASS_ID = 'rainbow:wind_eye_compass'
const HEADWIND_SHIELD_ID = 'rainbow:headwind_shield'
const WINDWHISPER_CLOAK_ID = 'rainbow:windwhisper_cloak'

const WIND_ARTIFACT_ALIGN_COS = 0.7071067811865476
const WIND_ARTIFACT_MIN_WIND = 0.01
const WIND_ARTIFACT_TICK_INTERVAL = 20
const WINDWHISPER_TICK_INTERVAL = 10
const WINDWHISPER_DISTANCE_BONUS = 1.5

const WIND_SHIELD_UNTIL_KEY = 'WindShieldUntil'
const WINDWHISPER_ACTIVE_KEY = 'WindwhisperDownwind'

const WIND_PRESSURE_ARMOR_UUID = UUID.fromString('4f0c2a51-6d3b-4c8e-9a21-7b5d3e8f1a02')
const WIND_PRESSURE_KB_UUID = UUID.fromString('5a1d3b62-7e4c-4d9f-8b32-8c6e4f9a2b13')
const WIND_PRESSURE_SPEED_UUID = UUID.fromString('6b2e4c73-8f5d-4e0a-9c43-9d7f5a0b3c24')
const STILL_AIR_SPEED_UUID = UUID.fromString('7c3f5d84-9a6e-4f1b-8d54-ae806b1c4d35')
const STILL_AIR_STEP_UUID = UUID.fromString('8d406e95-ab7f-4a2c-9e65-bf917c2d5e46')
const WINDWHISPER_DISTANCE_UUID = UUID.fromString('9e517fa6-bc80-4b3d-8f76-c0a28d3e6f57')

// 读取玩家所在位置的服务端风快照；客户端/无 Living Wind 时返回 null。
function windArtifactGetWind(player) {
    try {
        if (player == null || player.level == null) return null
        if (player.level.isClientSide()) return null
        if (LivingWindApi == null) return null
        return LivingWindApi.getAt(player.level, player.blockPosition())
    } catch (e) {
        console.log('[风属性饰品] 读取风数据失败: ' + e)
        return null
    }
}

// 统一获取属性：优先 Forge 注册表（combatroll 等模组属性只在这里可靠），
// 再回退 KubeJS 的字符串包装。
function windArtifactGetAttribute(player, attributeId) {
    try {
        let registered = ForgeRegistries.ATTRIBUTES.getValue(new ResourceLocation(attributeId))
        if (registered != null) {
            let attribute = player.minecraftEntity.getAttribute(registered)
            if (attribute != null) return attribute
        }
    } catch (e) {
        // 继续尝试 KubeJS 字符串包装。
    }
    try {
        return player.getAttribute(attributeId)
    } catch (e) {
        console.log('[风属性饰品] 获取属性失败 ' + attributeId + ': ' + e)
        return null
    }
}

// 按 active 状态添加/移除一条临时属性修饰符。
function windArtifactSetModifier(player, attributeId, uuid, name, amount, operation, active) {
    try {
        let attribute = windArtifactGetAttribute(player, attributeId)
        if (attribute == null) return

        let existing = attribute.getModifier(uuid)
        if (!active) {
            if (existing != null) attribute.removeModifier(uuid)
            return
        }

        if (existing == null) {
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, operation))
            return
        }

        if (Math.abs(existing.getAmount() - amount) > 1.0e-6) {
            attribute.removeModifier(uuid)
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, operation))
        }
    } catch (e) {
        console.log('[风属性饰品] 更新属性失败 ' + attributeId + ': ' + e)
    }
}

// 玩家水平视线与风向的单位点积；1 = 完全同向，-1 = 完全逆风。
function windArtifactHorizontalDot(player, wind) {
    try {
        if (player == null || wind == null) return 0
        let look = player.getLookAngle()
        if (look == null) return 0

        let windX = wind.windX()
        let windZ = wind.windZ()
        let lookLength = Math.sqrt(look.x() * look.x() + look.z() * look.z())
        let windLength = Math.sqrt(windX * windX + windZ * windZ)
        if (lookLength < 1.0e-4 || windLength < 1.0e-4) return 0

        return (look.x() * windX + look.z() * windZ) / (lookLength * windLength)
    } catch (e) {
        console.log('[风属性饰品] 风向夹角计算失败: ' + e)
        return 0
    }
}

// 背风：视线与风向同向 45° 内（风从背后吹来）。
function windArtifactIsDownwind(player, wind) {
    if (wind == null || wind.strength() < WIND_ARTIFACT_MIN_WIND) return false
    return windArtifactHorizontalDot(player, wind) >= WIND_ARTIFACT_ALIGN_COS
}

// 通用卸下判定；Utils_Curios.js 可能晚于本文件加载，运行时再解析。
function windArtifactCanUnequip(slotContext, stack) {
    if (typeof canUnequipNotOnCooldown === 'function') {
        return canUnequipNotOnCooldown(slotContext, stack)
    }
    return true
}

// ==========================================
// 风压护符：强风给护甲与击退抗性，风暴前沿给移速
// ==========================================
function windPressureTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, WIND_ARTIFACT_TICK_INTERVAL)) return

        let wind = windArtifactGetWind(player)
        let strong = wind != null && wind.strength() >= 0.8
        let storm = wind != null && wind.stormFront()

        windArtifactSetModifier(player, 'minecraft:generic.armor', WIND_PRESSURE_ARMOR_UUID,
            'wind_pressure_armor', 3, AttributeModifierOperation.ADDITION, strong)
        windArtifactSetModifier(player, 'minecraft:generic.knockback_resistance', WIND_PRESSURE_KB_UUID,
            'wind_pressure_knockback', 0.3, AttributeModifierOperation.ADDITION, strong)
        windArtifactSetModifier(player, 'minecraft:generic.movement_speed', WIND_PRESSURE_SPEED_UUID,
            'wind_pressure_speed', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, storm)
    } catch (e) {
        console.log('[风压护符] 刷新属性失败: ' + e)
    }
}

function windPressureUnequip(slotContext) {
    try {
        let player = slotContext.entity()
        if (player == null) return
        windArtifactSetModifier(player, 'minecraft:generic.armor', WIND_PRESSURE_ARMOR_UUID,
            'wind_pressure_armor', 3, AttributeModifierOperation.ADDITION, false)
        windArtifactSetModifier(player, 'minecraft:generic.knockback_resistance', WIND_PRESSURE_KB_UUID,
            'wind_pressure_knockback', 0.3, AttributeModifierOperation.ADDITION, false)
        windArtifactSetModifier(player, 'minecraft:generic.movement_speed', WIND_PRESSURE_SPEED_UUID,
            'wind_pressure_speed', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, false)
    } catch (e) {
        console.log('[风压护符] 卸下清理失败: ' + e)
    }
}

// ==========================================
// 静风坠饰：无风时移速与台阶高度提升
// ==========================================
function stillAirTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, WIND_ARTIFACT_TICK_INTERVAL)) return

        let wind = windArtifactGetWind(player)
        let calm = wind != null && wind.strength() <= 0.10

        windArtifactSetModifier(player, 'minecraft:generic.movement_speed', STILL_AIR_SPEED_UUID,
            'still_air_speed', 0.12, AttributeModifierOperation.MULTIPLY_TOTAL, calm)
        windArtifactSetModifier(player, 'forge:step_height_addition', STILL_AIR_STEP_UUID,
            'still_air_step_height', 0.5, AttributeModifierOperation.ADDITION, calm)
    } catch (e) {
        console.log('[静风坠饰] 刷新属性失败: ' + e)
    }
}

function stillAirUnequip(slotContext) {
    try {
        let player = slotContext.entity()
        if (player == null) return
        windArtifactSetModifier(player, 'minecraft:generic.movement_speed', STILL_AIR_SPEED_UUID,
            'still_air_speed', 0.12, AttributeModifierOperation.MULTIPLY_TOTAL, false)
        windArtifactSetModifier(player, 'forge:step_height_addition', STILL_AIR_STEP_UUID,
            'still_air_step_height', 0.5, AttributeModifierOperation.ADDITION, false)
    } catch (e) {
        console.log('[静风坠饰] 卸下清理失败: ' + e)
    }
}

// ==========================================
// 风蚀护符：风越强，摔落伤害越低
// ==========================================
function windErosionReduction(strength) {
    if (strength >= 1.3) return 1.0
    if (strength >= 0.9) return 0.6
    if (strength >= 0.3) return 0.3
    return 0
}

function windErosionUnequip(slotContext) {
    // 纯被动，无临时属性需要清理。
}

// ==========================================
// 风眼罗盘：被动风痕粒子；主动技能在 server_scripts 注册
// ==========================================
function windEyeCompassTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, 40)) return

        let wind = windArtifactGetWind(player)
        if (wind == null || wind.strength() < 0.15) return

        // Java double 没有 toFixed；统一保留两位小数后拼命令。
        // startup 里没有 level 包装对象，统一用 player.runCommandSilent。
        let x = Math.round(player.getX() * 100) / 100
        let y = Math.round((player.getY() + 1.0) * 100) / 100
        let z = Math.round(player.getZ() * 100) / 100
        player.runCommandSilent(
            'particle livingwind:wind_streak ' + x + ' ' + y + ' ' + z + ' 0.6 0.6 0.6 0.02 4'
        )
    } catch (e) {
        console.log('[风眼罗盘] 风痕粒子失败: ' + e)
    }
}

function windEyeCompassUnequip(slotContext) {
    // 纯被动，无临时属性需要清理。
}

// ==========================================
// 逆风之盾：被动减弹射物伤害；主动领域反射弹射物
// ==========================================
function headwindShieldUnequip(slotContext) {
    try {
        let player = slotContext.entity()
        if (player == null) return
        player.persistentData.putLong(WIND_SHIELD_UNTIL_KEY, 0)
    } catch (e) {
        console.log('[逆风之盾] 卸下清理失败: ' + e)
    }
}

// 弹射物是否应被该玩家的逆风领域反射。
function windShieldShouldDeflect(projectile, player, now) {
    try {
        if (projectile == null || player == null) return false

        let until = 0
        try { until = player.persistentData.getLong(WIND_SHIELD_UNTIL_KEY) } catch (e) { return false }
        if (until <= now) return false

        let owner = null
        try { owner = projectile.getOwner() } catch (e) { owner = null }
        if (owner != null && owner.getUuid != null && player.getUuid != null
            && String(owner.getUuid()) === String(player.getUuid())) return false

        let dx = player.getX() - projectile.getX()
        let dy = player.getY() + 0.8 - projectile.getY()
        let dz = player.getZ() - projectile.getZ()
        if (dx * dx + dy * dy + dz * dz > 25) return false

        let motion = projectile.getDeltaMovement()
        if (motion != null) {
            let approach = motion.x() * dx + motion.y() * dy + motion.z() * dz
            if (approach <= 0) return false
        }
        return true
    } catch (e) {
        console.log('[逆风之盾] 反射判定失败: ' + e)
        return false
    }
}

// ==========================================
// 风语者披风：背风时提高 CombatRoll 翻滚距离
// ==========================================
function windwhisperTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, WINDWHISPER_TICK_INTERVAL)) return
        if (stack == null) return
        if (stack.nbt == null) stack.nbt = {}

        let wind = windArtifactGetWind(player)
        let downwind = wind != null && wind.strength() >= 0.05 && windArtifactIsDownwind(player, wind)

        windArtifactSetModifier(player, 'combatroll:distance', WINDWHISPER_DISTANCE_UUID,
            'windwhisper_roll_distance', WINDWHISPER_DISTANCE_BONUS, AttributeModifierOperation.ADDITION, downwind)

        let wasDownwind = stack.nbt.getBoolean(WINDWHISPER_ACTIVE_KEY)
        if (downwind !== wasDownwind) {
            stack.nbt.putBoolean(WINDWHISPER_ACTIVE_KEY, downwind)
            if (downwind) {
                player.setStatusMessage('§b[风语者披风] 背风：翻滚距离 +' + WINDWHISPER_DISTANCE_BONUS)
            } else {
                player.setStatusMessage('§7[风语者披风] 逆风：翻滚距离加成消失')
            }
        }
    } catch (e) {
        console.log('[风语者披风] 刷新翻滚距离失败: ' + e)
    }
}

function windwhisperUnequip(slotContext) {
    try {
        let player = slotContext.entity()
        if (player == null) return
        windArtifactSetModifier(player, 'combatroll:distance', WINDWHISPER_DISTANCE_UUID,
            'windwhisper_roll_distance', WINDWHISPER_DISTANCE_BONUS, AttributeModifierOperation.ADDITION, false)
    } catch (e) {
        console.log('[风语者披风] 卸下清理失败: ' + e)
    }
}

// ==========================================
// 物品注册
// ==========================================
StartupEvents.registry('item', event => {
    event.create(WIND_PRESSURE_CHARM_ID)
        .displayName('风压护符')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .curioTick(windPressureTick)
                .onUnequip(windPressureUnequip)
        )

    event.create(STILL_AIR_PENDANT_ID)
        .displayName('静风坠饰')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .curioTick(stillAirTick)
                .onUnequip(stillAirUnequip)
        )

    event.create(WIND_EROSION_CHARM_ID)
        .displayName('风蚀护符')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .onUnequip(windErosionUnequip)
        )

    event.create(WIND_EYE_COMPASS_ID)
        .displayName('风眼罗盘')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .curioTick(windEyeCompassTick)
                .onUnequip(windEyeCompassUnequip)
        )

    event.create(HEADWIND_SHIELD_ID)
        .displayName('逆风之盾')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:back')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .onUnequip(headwindShieldUnequip)
        )

    event.create(WINDWHISPER_CLOAK_ID)
        .displayName('风语者披风')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:back')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(windArtifactCanUnequip)
                .curioTick(windwhisperTick)
                .onUnequip(windwhisperUnequip)
        )
})

// ==========================================
// 受击/弹射物事件（startup 绑定 ForgeEvents）
// ==========================================
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    try {
        let victim = event.getEntity()
        if (victim == null || !victim.isPlayer()) return
        if (victim.level == null || victim.level.isClientSide()) return

        let source = event.getSource()
        let damageType = String(source.getType())

        // 风蚀护符：摔落伤害按风强减免。
        if (damageType === 'fall' && hasCurios(victim, WIND_EROSION_CHARM_ID)) {
            let wind = windArtifactGetWind(victim)
            if (wind != null) {
                let reduction = windErosionReduction(wind.strength())
                if (reduction >= 1.0) {
                    event.setAmount(0)
                    event.setCanceled(true)
                } else if (reduction > 0) {
                    event.setAmount(event.getAmount() * (1.0 - reduction))
                }
            }
        }

        // 逆风之盾：弹射物伤害 -20%。
        if (hasCurios(victim, HEADWIND_SHIELD_ID)) {
            let projectileDamage = false
            try {
                projectileDamage = source.is(DamageTypeTags.IS_PROJECTILE)
            } catch (e) {
                try {
                    projectileDamage = source.getDirectEntity() instanceof Projectile
                } catch (inner) {
                    projectileDamage = false
                }
            }
            if (projectileDamage) {
                event.setAmount(event.getAmount() * 0.8)
            }
        }
    } catch (e) {
        console.log('[风属性饰品] 受伤事件处理失败: ' + e)
    }
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.ProjectileImpactEvent', event => {
    try {
        let projectile = event.getProjectile()
        if (projectile == null || projectile.level == null || projectile.level.isClientSide()) return

        let now = projectile.level.getTime()
        let server = projectile.level.server
        if (server == null) return
        let players = server.players
        for (let i = 0; i < players.size(); i++) {
            let player = players.get(i)
            if (player == null || !player.isPlayer()) continue
            if (!hasCurios(player, HEADWIND_SHIELD_ID)) continue
            if (!windShieldShouldDeflect(projectile, player, now)) continue

            let motion = projectile.getDeltaMovement()
            if (motion != null) {
                projectile.setDeltaMovement(motion.scale(-0.6).add(0, 0.1, 0))
            }
            event.setCanceled(true)
            player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
                'minecraft:item.shield.block', 'players', 1.0, 1.2)
            break
        }
    } catch (e) {
        console.log('[逆风之盾] 弹射物反射失败: ' + e)
    }
})
