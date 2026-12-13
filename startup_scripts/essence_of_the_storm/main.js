// priority: 500
// ==========================================
// 🌪️ 风暴精华（cataclysm:essence_of_the_storm）
// 头部 Curios 饰品：玩家视角与 Living Wind 当前风向夹角 ≤45° 时，
// 通过 Curios 附加移动速度 +50%、attributeslib:arrow_velocity +50%。
// 属性由 modifyAttribute 动态计算；curioTick 每 5 tick 翻转 update 触发 Curios 重算。
// ==========================================

const ESSENCE_OF_THE_STORM_ITEM_ID = 'cataclysm:essence_of_the_storm'
const ESSENCE_OF_THE_STORM_SLOT = 'head'
const ESSENCE_OF_THE_STORM_ALIGN_COS = 0.7071067811865476
const ESSENCE_OF_THE_STORM_MIN_WIND = 0.01
const ESSENCE_OF_THE_STORM_ATTR_INTERVAL = 5
const ESSENCE_OF_THE_STORM_ACTIVE_KEY = 'EssenceStormBuffActive'
const ESSENCE_OF_THE_STORM_BONUS = 0.5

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

// 水平视角与风向量夹角是否在 45° 以内（顺风）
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
        return dot >= ESSENCE_OF_THE_STORM_ALIGN_COS
    } catch (e) {
        console.log('[风暴精华] 计算风向夹角失败: ' + e)
        return false
    }
}

// Curios 属性重算时按当前风向附加/不附加两条属性
function essenceOfTheStormModifyAttributes(event) {
    try {
        let slotContext = event.slotContext
        if (slotContext == null) return
        if (slotContext.identifier() !== ESSENCE_OF_THE_STORM_SLOT) return

        let player = slotContext.entity()
        if (player == null) return

        let wind = essenceOfTheStormGetWind(player)
        if (!essenceOfTheStormIsAligned(player, wind)) return

        event.modify('minecraft:generic.movement_speed', 'essence_of_the_storm_speed', ESSENCE_OF_THE_STORM_BONUS, 'multiply_total')
        event.modify('attributeslib:arrow_velocity', 'essence_of_the_storm_arrow_velocity', ESSENCE_OF_THE_STORM_BONUS, 'multiply_total')
    } catch (e) {
        console.log('[风暴精华] 附加属性失败: ' + e)
    }
}

// 每 5 tick 翻转 update，通知 Curios 重新计算本饰品的动态属性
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

        if (active !== wasActive) {
            stack.nbt.putBoolean(ESSENCE_OF_THE_STORM_ACTIVE_KEY, active)
            stack.nbt.putBoolean('update', !stack.nbt.getBoolean('update'))
            if (active) {
                player.tell('§e[风暴精华] 顺风加成生效：移动速度 +50%，弹射物速度 +50%')
            }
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

// 卸下时清掉激活标记，重新佩戴且仍顺风时能再次提示
function essenceOfTheStormOnUnequip(slotContext, firstStack, secondStack) {
    try {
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
                .modifyAttribute(essenceOfTheStormModifyAttributes)
                .curioTick(essenceOfTheStormTick)
                .onUnequip(essenceOfTheStormOnUnequip)
        )
    })
})
