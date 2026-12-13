// priority: 500
// ==========================================
// 🌪️ 风暴精华（cataclysm:essence_of_the_storm）
// 头部 Curios 饰品：玩家视角位于风向 ±45° 或风向 +180° ±45° 内时，
// 附加移动速度 +50%、attributeslib:arrow_velocity +50%。
// 属性由 curioTick 每 5 tick 直接维护临时修饰符，脱离风向时立即移除。
// ==========================================

const ESSENCE_OF_THE_STORM_ITEM_ID = 'cataclysm:essence_of_the_storm'
const ESSENCE_OF_THE_STORM_ALIGN_COS = 0.7071067811865476
const ESSENCE_OF_THE_STORM_MIN_WIND = 0.01
const ESSENCE_OF_THE_STORM_ATTR_INTERVAL = 5
const ESSENCE_OF_THE_STORM_ACTIVE_KEY = 'EssenceStormBuffActive'
const ESSENCE_OF_THE_STORM_BONUS = 0.5
const ESSENCE_OF_THE_STORM_SPEED_UUID = UUID.fromString('9a2f6c14-7b3d-4e58-8a1c-5d6e7f809a1b')
const ESSENCE_OF_THE_STORM_ARROW_UUID = UUID.fromString('b3c7e825-1f4a-4d69-9e02-7c8b5a6d3f24')
const ESSENCE_OF_THE_STORM_SPEED_NAME = 'essence_of_the_storm_speed'
const ESSENCE_OF_THE_STORM_ARROW_NAME = 'essence_of_the_storm_arrow_velocity'

// 读取玩家所在位置的风快照；客户端/无 Living Wind 时返回 null
function essenceOfTheStormGetWind(player) {
    try {
        if (player == null || player.level == null) return null
        if (player.level.isClientSide()) return null
        if (LivingWindApi == null) return null

        return LivingWindApi.getAt(player.level, player.blockPosition())
    } catch (e) {
        console.log('[风暴精华] 读取风向失败: ' + e)
        return null
    }
}

// 水平视角是否在风向或风向 +180° 的 45° 范围内
function essenceOfTheStormIsAligned(player, wind) {
    try {
        if (player == null || wind == null) return false
        if (wind.strength() < ESSENCE_OF_THE_STORM_MIN_WIND) return false

        let look = player.getLookAngle()
        if (look == null) return false

        let lookX = look.x()
        let lookZ = look.z()
        let windX = wind.windX()
        let windZ = wind.windZ()

        let lookLength = Math.sqrt(lookX * lookX + lookZ * lookZ)
        let windLength = Math.sqrt(windX * windX + windZ * windZ)
        if (lookLength < 1.0e-4 || windLength < 1.0e-4) return false

        let dot = (lookX * windX + lookZ * windZ) / (lookLength * windLength)
        return Math.abs(dot) >= ESSENCE_OF_THE_STORM_ALIGN_COS
    } catch (e) {
        console.log('[风暴精华] 计算风向夹角失败: ' + e)
        return false
    }
}

// 按 active 状态添加或移除一条临时属性修饰符
function essenceOfTheStormSetModifier(player, attributeId, uuid, name, active) {
    try {
        let attribute = player.getAttribute(attributeId)
        if (attribute == null) return

        let existing = attribute.getModifier(uuid)
        if (!active) {
            if (existing != null) attribute.removeModifier(uuid)
            return
        }

        if (existing == null) {
            attribute.addTransientModifier(new AttributeModifier(uuid, name, ESSENCE_OF_THE_STORM_BONUS, AttributeModifierOperation.MULTIPLY_TOTAL))
            return
        }

        if (Math.abs(existing.getAmount() - ESSENCE_OF_THE_STORM_BONUS) > 1.0e-6) {
            attribute.removeModifier(uuid)
            attribute.addTransientModifier(new AttributeModifier(uuid, name, ESSENCE_OF_THE_STORM_BONUS, AttributeModifierOperation.MULTIPLY_TOTAL))
        }
    } catch (e) {
        console.log('[风暴精华] 更新属性失败: ' + e)
    }
}

// 统一移除两条临时属性；卸下或不再背风时调用
function essenceOfTheStormRemoveModifiers(player) {
    if (player == null) return
    essenceOfTheStormSetModifier(player, 'minecraft:generic.movement_speed', ESSENCE_OF_THE_STORM_SPEED_UUID, ESSENCE_OF_THE_STORM_SPEED_NAME, false)
    essenceOfTheStormSetModifier(player, 'attributeslib:arrow_velocity', ESSENCE_OF_THE_STORM_ARROW_UUID, ESSENCE_OF_THE_STORM_ARROW_NAME, false)
}

// 每 5 tick 检查背风状态：生效时加属性，脱离风向时收回
function essenceOfTheStormTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || player.level == null) return
        if (!player.isPlayer()) return
        if (player.level.isClientSide()) return
        if (!everyTicks(player, ESSENCE_OF_THE_STORM_ATTR_INTERVAL)) return
        if (stack == null) return

        if (stack.nbt == null) stack.nbt = {}

        let wind = essenceOfTheStormGetWind(player)
        let active = essenceOfTheStormIsAligned(player, wind)
        let wasActive = stack.nbt.getBoolean(ESSENCE_OF_THE_STORM_ACTIVE_KEY)

        essenceOfTheStormSetModifier(player, 'minecraft:generic.movement_speed', ESSENCE_OF_THE_STORM_SPEED_UUID, ESSENCE_OF_THE_STORM_SPEED_NAME, active)
        essenceOfTheStormSetModifier(player, 'attributeslib:arrow_velocity', ESSENCE_OF_THE_STORM_ARROW_UUID, ESSENCE_OF_THE_STORM_ARROW_NAME, active)
        stack.nbt.putBoolean(ESSENCE_OF_THE_STORM_ACTIVE_KEY, active)

        if (active && !wasActive) {
            player.setStatusMessage('§e[风暴精华] 风向加成生效：移动速度 +50%，弹射物速度 +50%')
        }
    } catch (e) {
        console.log('[风暴精华] 刷新属性失败: ' + e)
    }
}

// onUnequip 的两个 stack 参数顺序随 KubeJS-Curios 版本变化，按物品 ID 取回本体
function essenceOfTheStormPickStack(firstStack, secondStack) {
    if (firstStack != null && firstStack.id === ESSENCE_OF_THE_STORM_ITEM_ID) return firstStack
    if (secondStack != null && secondStack.id === ESSENCE_OF_THE_STORM_ITEM_ID) return secondStack
    return null
}

// 卸下时清掉激活标记并收回属性，重新佩戴且仍处于风向范围时能再次提示
function essenceOfTheStormOnUnequip(slotContext, firstStack, secondStack) {
    try {
        let player = slotContext.entity()
        essenceOfTheStormRemoveModifiers(player)

        let stack = essenceOfTheStormPickStack(firstStack, secondStack)
        if (stack == null || stack.nbt == null) return
        stack.nbt.putBoolean(ESSENCE_OF_THE_STORM_ACTIVE_KEY, false)
    } catch (e) {
        console.log('[风暴精华] 清理激活标记失败: ' + e)
    }
}

ItemEvents.modification(event => {
    event.modify(ESSENCE_OF_THE_STORM_ITEM_ID, item => {
        item.attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .curioTick(essenceOfTheStormTick)
                .onUnequip(essenceOfTheStormOnUnequip)
        )
    })
})
