// priority: 1000
// ==========================================
// ❄️ 霜冻饰品
// 霜咬指环 / 永冻王冠 / 霜纹披风 / 雪行护符 / 冰灯坠饰 / 霜心护符 / 恒温护符
// 与 server_scripts/freeze_util.js 的 TicksFrozen 冻结闭环联动。
// ==========================================

const FROSTBITE_RING_ID = 'rainbow:frostbite_ring'
const PERMAFROST_CROWN_ID = 'rainbow:permafrost_crown'
const FROSTWEAVE_CLOAK_ID = 'rainbow:frostweave_cloak'
const SNOWSTRIDER_CHARM_ID = 'rainbow:snowstrider_charm'
const GLACIAL_LANTERN_ID = 'rainbow:glacial_lantern'
const FROSTHEART_AMULET_ID = 'rainbow:frostheart_amulet'
const THERMAL_WARD_ID = 'rainbow:thermal_ward'

const SNOWSTRIDER_SPEED_UUID = UUID.fromString('7f0c5a1e-3b7e-4a5c-9d2b-6e8f1a2b3c4d')
const FROSTWEAVE_LAST_TICKS_TAG = 'FrostweaveLastTicks'
const THERMAL_WARD_LAST_TICKS_TAG = 'ThermalWardLastTicks'
const FROST_CROWN_WEAKNESS_ID = 'rainbow:cold_weakness'
const FROST_CROWN_WEAKNESS_TICKS = 60
const FROST_CROWN_COLD_RESISTANCE_MODIFIER_UUID =
    '9e4b2f61-7c3d-4a58-b1d6-2f8c7e5a9d10'
const FROST_CROWN_COLD_RESISTANCE_REDUCTION = -0.25
const FROST_CURIO_DEBUG = false
const FrostMineTeamUtil = Java.tryLoadClass('com.xiaohunao.mine_team.common.util.TeamUtil')

function frostCurioCanEquip(slotContext, stack) {
    try {
        let entity = slotContext.entity()
        if (entity == null || !entity.isPlayer()) return false
        return !hasCurios(entity, String(stack.id))
    } catch (e) {
        console.log('[霜冻饰品] 检查佩戴条件失败: ' + e)
        return false
    }
}

function frostCurioGiveFrostResistance(entity, ticks) {
    try {
        if (entity == null) return
        let effect = ForgeRegistries.MOB_EFFECTS.getValue(new ResourceLocation('windswept', 'frost_resistance'))
        if (effect != null) entity.potionEffects.add(effect, ticks, 0, false, false)
    } catch (e) {
        console.log('[霜冻饰品] 施加霜抗失败: ' + e)
    }
}

// 冻结积累倍率：霜心护符让佩戴者造成的叠冻 +25%。
global.frostCurioBuildupAmount = function (base, hasAmulet) {
    let amount = Math.max(1, Math.floor(base))
    return hasAmulet ? Math.max(1, Math.floor(amount * 1.25)) : amount
}

global.frostCurioApplyBuildup = function (target, amount) {
    try {
        if (target == null || amount == null) return 0
        if (!target.isLiving() || !target.isAlive()) return 0
        if (global.canFreezeEntity != null && !global.canFreezeEntity(target)) return 0

        let add = Math.max(1, Math.floor(amount))
        target.setTicksFrozen(target.getTicksFrozen() + add)
        return add
    } catch (e) {
        console.log('[霜冻饰品] 施加冻结积累失败: ' + e)
        return 0
    }
}

global.frostCurioIsFrozen = function (entity) {
    try {
        if (entity == null) return false
        if (global.isFrozen != null && global.isFrozen(entity)) return true
        return entity.isPlayer() && entity.getTicksFrozen() >= 140
    } catch (e) {
        return false
    }
}

global.frostCurioTryFreeze = function (source, target, hasAmulet) {
    try {
        if (target == null || global.tryTriggerFreeze == null) return false
        let froze = global.tryTriggerFreeze(target)
        if (froze && hasAmulet && source != null && source.isPlayer()) {
            frostCurioGiveFrostResistance(source, 100)
        }
        return froze
    } catch (e) {
        console.log('[霜冻饰品] 触发冻结失败: ' + e)
        return false
    }
}

function frostCurioIsFriendly(target, player) {
    if (target == null || player == null) return true
    if (target.getId() === player.getId()) return true
    if (!target.isLiving() || !target.isAlive()) return true

    try {
        if (FrostMineTeamUtil != null) {
            if (FrostMineTeamUtil.isSameTeam(player, target)) return true
            if (FrostMineTeamUtil.isOwnedBy(target, player.getUuid())) return true
        }
    } catch (e) {
        // MineTeam 缺失或目标没有队伍时继续用原版队伍/owner 兜底。
    }

    try {
        if (player.team != null && target.team != null
            && String(player.team.name) === String(target.team.name)) return true
        let playerUuid = player.getUuid().toString()
        if (target.persistentData != null && String(target.persistentData.OwnerName) === playerUuid) return true
        if (target.owner != null && target.owner.getId() === player.getId()) return true
    } catch (e) {
        // 非驯服实体没有 owner 字段，保持可被冻结。
    }

    return false
}

function frostCrownApplyColdWeakness(ctx) {
    try {
        let entity = ctx != null ? ctx.entity : null
        if (entity == null) return
        let attribute = entity.getAttribute('moreattribute:frost_immunity')
        if (attribute == null) return
        let uuid = UUID.fromString(FROST_CROWN_COLD_RESISTANCE_MODIFIER_UUID)
        attribute.removeModifier(uuid)
        attribute.addTransientModifier(new AttributeModifier(
            uuid,
            'permafrost_crown_cold_weakness',
            FROST_CROWN_COLD_RESISTANCE_REDUCTION,
            AttributeModifierOperation.ADDITION
        ))
    } catch (e) {
        console.log('[永冻王冠] 降低寒冷抗性失败: ' + e)
    }
}

function frostCrownRemoveColdWeakness(ctx) {
    try {
        let entity = ctx != null ? ctx.entity : null
        if (entity == null) return
        let attribute = entity.getAttribute('moreattribute:frost_immunity')
        if (attribute == null) return
        attribute.removeModifier(UUID.fromString(FROST_CROWN_COLD_RESISTANCE_MODIFIER_UUID))
    } catch (e) {
        console.log('[永冻王冠] 清理寒冷抗性降低失败: ' + e)
    }
}

StartupEvents.registry('thebuff:buff', event => {
    event.create(FROST_CROWN_WEAKNESS_ID)
        .name('寒冷脆弱')
        .color('#6FC3FF')
        .category('harmful')
        .maxLevel(1)
        .applyImmediately(false)
        .showInHud(false)
        .onApply(frostCrownApplyColdWeakness)
        .onExpire(frostCrownRemoveColdWeakness)
})

// 霜咬指环：AttackEntityEvent 阶段先叠冻，随后 LivingHurtEvent 的 handleFreezeEffects 会按阈值结算。
global.frostCurioAttack = function (context, attacker, target) {
    try {
        if (attacker == null || target == null || !attacker.isPlayer()) return
        if (!hasContextCurio(context, 'attacker', attacker, FROSTBITE_RING_ID)) return

        let hasAmulet = hasContextCurio(context, 'attacker', attacker, FROSTHEART_AMULET_ID)
        let amount = global.frostCurioBuildupAmount(25, hasAmulet)
        global.frostCurioApplyBuildup(target, amount)
    } catch (e) {
        console.log('[霜咬指环] 攻击叠冻失败: ' + e)
    }
}

// 霜咬指环伤害加成 / 霜心护符成功冻结后的霜抗。
global.frostCurioHurt = function (event, attacker, victim, context) {
    try {
        if (attacker == null || victim == null || !attacker.isPlayer()) return

        let hasRing = hasContextCurio(context, 'attacker', attacker, FROSTBITE_RING_ID)
        let hasAmulet = hasContextCurio(context, 'attacker', attacker, FROSTHEART_AMULET_ID)
        if (!hasRing && !hasAmulet) return

        let frozen = global.frostCurioIsFrozen(victim)
        if (hasRing && frozen && context != null
            && !context.isRangeDamage && !context.isThrownDamage
            && !context.isMagicDamage && !context.isExplosionDamage) {
            event.setAmount(event.getAmount() * 1.10)
        }

        if (hasAmulet && frozen) {
            frostCurioGiveFrostResistance(attacker, 100)
        }
    } catch (e) {
        console.log('[霜冻饰品] 伤害联动失败: ' + e)
    }
}

// 霜纹披风：受击时把攻击者冻住一截。
global.frostCurioPlayerHurt = function (event, attacker, victim, context) {
    try {
        if (victim == null || !victim.isPlayer()) return
        if (!hasContextCurio(context, 'victim', victim, FROSTWEAVE_CLOAK_ID)) return
        if (attacker == null || !attacker.isLiving() || !attacker.isAlive() || attacker.isPlayer()) return

        let hasAmulet = hasContextCurio(context, 'victim', victim, FROSTHEART_AMULET_ID)
        let amount = global.frostCurioBuildupAmount(40, hasAmulet)
        if (global.frostCurioApplyBuildup(attacker, amount) > 0) {
            global.frostCurioTryFreeze(victim, attacker, hasAmulet)
        }
    } catch (e) {
        console.log('[霜纹披风] 受击反冻失败: ' + e)
    }
}

function frostCurioCrownTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return
        if (!everyTicks(player, 40)) return

        // 王冠持续给佩戴者粉雪行走与霜抗；不覆盖本包自定义硬控免疫。
        frostCurioGiveFrostResistance(player, 60)

        let radius = 3
        try {
            let temp = global.getTideRawTemperature != null
                ? global.getTideRawTemperature(player.blockPosition(), player.level)
                : null
            if (temp != null && temp < -0.2) radius = 4
        } catch (temperatureError) {
            radius = 3
        }

        let radiusSquared = radius * radius
        let playerUuid = player.getUuid().toString()
        let targets = player.level.getEntitiesWithin(player.getBoundingBox().inflate(radius))
        let affectedCount = 0
        let weakenedCount = 0
        let friendlyCount = 0
        let unsupportedCount = 0

        targets.forEach(target => {
            try {
                if (frostCurioIsFriendly(target, player)) {
                    friendlyCount++
                    return
                }
                let dx = target.getX() - player.getX()
                let dy = target.getY() - player.getY()
                let dz = target.getZ() - player.getZ()
                if (dx * dx + dy * dy + dz * dz > radiusSquared) return
                if (target.persistentData != null && String(target.persistentData.OwnerName) === playerUuid) return
                if (!target.isLiving() || !target.isAlive()) return

                let coldResistance = null
                try {
                    coldResistance = target.getAttribute('moreattribute:frost_immunity')
                } catch (attributeError) {
                    coldResistance = null
                }
                if (coldResistance == null) {
                    unsupportedCount++
                    return
                }

                // 只刷新隐藏的寒冷脆弱状态；离开范围后由 TheBuff 到期清理属性修饰符。
                if (TheBuff.apply(target, FROST_CROWN_WEAKNESS_ID, FROST_CROWN_WEAKNESS_TICKS, 0)) {
                    affectedCount++
                    weakenedCount++
                }
            } catch (targetError) {
                console.log('[永冻王冠] 处理目标失败: ' + targetError)
            }
        })

        if (FROST_CURIO_DEBUG) {
            console.log('[永冻王冠] targets=' + targets.size() + ' friendly=' + friendlyCount
                + ' unsupported=' + unsupportedCount + ' affected=' + affectedCount
                + ' weakened=' + weakenedCount)
        }
    } catch (e) {
        console.log('[永冻王冠] 光环失败: ' + e)
    }
}

function frostCurioCloakTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return

        let data = player.persistentData
        let last = data.getInt(FROSTWEAVE_LAST_TICKS_TAG)
        let current = player.getTicksFrozen()
        if (player.isCrouching() && current > last) {
            let reduced = last + Math.floor((current - last) * 0.5)
            player.setTicksFrozen(reduced)
            current = reduced
        }
        data.putInt(FROSTWEAVE_LAST_TICKS_TAG, current)
    } catch (e) {
        console.log('[霜纹披风] tick 失败: ' + e)
    }
}

function frostCurioCloakUnequip(slotContext, newStack, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        player.persistentData.putInt(FROSTWEAVE_LAST_TICKS_TAG, player.getTicksFrozen())
    } catch (e) {
        console.log('[霜纹披风] 卸下清理失败: ' + e)
    }
}

function frostCurioSnowstriderActive(player) {
    try {
        let snowBoots = Java.tryLoadClass('com.rosemods.windswept.common.item.SnowBootsItem')
        if (snowBoots != null && snowBoots.canApplySnowSpeed(player)) return true
    } catch (e) {
        // 缺少 Windswept 时退回方块 ID 判断。
    }

    try {
        let belowId = String(player.getBlock().getDown().id)
        return belowId === 'minecraft:ice'
            || belowId === 'minecraft:packed_ice'
            || belowId === 'minecraft:blue_ice'
            || belowId === 'minecraft:frosted_ice'
    } catch (e) {
        return false
    }
}

function frostCurioSnowstriderTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return
        if (!everyTicks(player, 20)) return

        let active = frostCurioSnowstriderActive(player)
        let attribute = player.getAttribute('minecraft:generic.movement_speed')
        if (attribute == null) return

        let modifier = attribute.getModifier(SNOWSTRIDER_SPEED_UUID)
        if (active && modifier == null) {
            attribute.addTransientModifier(new AttributeModifier(
                SNOWSTRIDER_SPEED_UUID,
                'snowstrider_charm_speed',
                0.2,
                AttributeModifierOperation.MULTIPLY_BASE
            ))
        } else if (!active && modifier != null) {
            attribute.removeModifier(SNOWSTRIDER_SPEED_UUID)
        }
    } catch (e) {
        console.log('[雪行护符] tick 失败: ' + e)
    }
}

function frostCurioSnowstriderUnequip(slotContext, newStack, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        let attribute = player.getAttribute('minecraft:generic.movement_speed')
        if (attribute != null) attribute.removeModifier(SNOWSTRIDER_SPEED_UUID)
    } catch (e) {
        console.log('[雪行护符] 卸下清理失败: ' + e)
    }
}

function frostCurioThermalTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return
        if (!everyTicks(player, 5)) return

        let data = player.persistentData
        let last = data.getInt(THERMAL_WARD_LAST_TICKS_TAG)
        let current = player.getTicksFrozen()

        // 冻结积累减半：只看本次 tick 与上次记录的增量。
        if (current > last) {
            let reduced = last + Math.floor((current - last) * 0.5)
            player.setTicksFrozen(reduced)
            current = reduced
        }

        // 每 60 秒一次：满层冻结自动清除，避免玩家吃到原版冻结伤害。
        if (current >= 140 && !player.cooldowns.isOnCooldown(THERMAL_WARD_ID)) {
            player.setTicksFrozen(0)
            current = 0
            player.cooldowns.addCooldown(THERMAL_WARD_ID, SecoundToTick(60))
            frostCurioGiveFrostResistance(player, SecoundToTick(5))
            player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
                'minecraft:block.fire.extinguish', 'players', 0.6, 1.2)
        }

        data.putInt(THERMAL_WARD_LAST_TICKS_TAG, current)
    } catch (e) {
        console.log('[恒温护符] tick 失败: ' + e)
    }
}

function frostCurioThermalUnequip(slotContext, newStack, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        player.persistentData.putInt(THERMAL_WARD_LAST_TICKS_TAG, player.getTicksFrozen())
    } catch (e) {
        console.log('[恒温护符] 卸下清理失败: ' + e)
    }
}

StartupEvents.registry('item', event => {
    event.create(FROSTBITE_RING_ID)
        .displayName('霜咬指环')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
        )

    event.create(PERMAFROST_CROWN_ID)
        .displayName('永冻王冠')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
                .curioTick(frostCurioCrownTick)
        )

    event.create(FROSTWEAVE_CLOAK_ID)
        .displayName('霜纹披风')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:back')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
                .curioTick(frostCurioCloakTick)
                .onUnequip(frostCurioCloakUnequip)
        )

    event.create(SNOWSTRIDER_CHARM_ID)
        .displayName('雪行护符')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
                .curioTick(frostCurioSnowstriderTick)
                .onUnequip(frostCurioSnowstriderUnequip)
        )

    event.create(GLACIAL_LANTERN_ID)
        .displayName('冰灯坠饰')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
        )

    event.create(FROSTHEART_AMULET_ID)
        .displayName('霜心护符')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
        )

    event.create(THERMAL_WARD_ID)
        .displayName('恒温护符')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(frostCurioCanEquip)
                .curioTick(frostCurioThermalTick)
                .onUnequip(frostCurioThermalUnequip)
        )
})
