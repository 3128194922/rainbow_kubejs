// priority: 700
// ==========================================
// Caverns & Chasms themed Curios registration
// Gameplay logic lives in server_scripts/cac_curios/main.js.
// No new textures are added; existing vanilla/C&C textures are reused.
// ==========================================

const CAC_WATCHERS_EYE_ID = 'rainbow:watchers_eye'
const CAC_REWIND_TALISMAN_ID = 'rainbow:rewind_talisman'
const CAC_RAT_KING_WHISTLE_ID = 'rainbow:rat_king_whistle'
const CAC_REFLUX_RING_ID = 'rainbow:reflux_ring'
const CAC_COPPER_GOLEM_KEY_ID = 'rainbow:copper_golem_key'

// 同一件饰品只允许装备一个，避免多个同类效果叠加。
function cacCurioCanEquip(slotContext, stack) {
    let entity = slotContext.entity()
    if (entity == null) return false
    return !hasCurios(entity, String(stack.id))
}

// 启动脚本只注册回调，具体逻辑由 server 脚本挂到 global.CACCurios。
// Rhino 的 optional chaining 不可靠，这里显式判空。
function cacCurioTick(name, slotContext, stack) {
    let api = global.CACCurios
    if (api == null) return
    let fn = api[name]
    if (typeof fn !== 'function') return
    fn(slotContext, stack)
}

function cacCurioUnequip(name, slotContext, firstStack, secondStack) {
    let api = global.CACCurios
    if (api == null) return
    let fn = api[name]
    if (typeof fn !== 'function') return
    fn(slotContext, firstStack, secondStack)
}

StartupEvents.registry('item', event => {
    // 窥视者之眼：静止时压制附近敌对生物，移动时给自己加速（移速属性修饰器）。
    event.create(CAC_WATCHERS_EYE_ID)
        .displayName('窥视者之眼')
        .texture('rainbow:item/watchers_eye')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canEquip(cacCurioCanEquip)
                .curioTick((slotContext, stack) => cacCurioTick('tickPeeperEye', slotContext, stack))
                .onUnequip((slotContext, firstStack, secondStack) => cacCurioUnequip('unequipPeeperEye', slotContext, firstStack, secondStack))
        )

    // 回溯符：记录一个锚点，右键返回；潜行右键重设锚点。
    event.create(CAC_REWIND_TALISMAN_ID)
        .displayName('回溯符')
        .texture('rainbow:item/rewind_talisman')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canEquip(cacCurioCanEquip)
                .curioTick((slotContext, stack) => cacCurioTick('tickRewindCharm', slotContext, stack))
                .onUnequip((slotContext, firstStack, secondStack) => cacCurioUnequip('unequipRewindCharm', slotContext, firstStack, secondStack))
        )

    // 鼠王哨子：召唤 3 只驯服鼠，右键召回。
    event.create(CAC_RAT_KING_WHISTLE_ID)
        .displayName('鼠王哨子')
        .texture('rainbow:item/rat_king_whistle')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canEquip(cacCurioCanEquip)
                .curioTick((slotContext, stack) => cacCurioTick('tickRatKingWhistle', slotContext, stack))
                .onUnequip((slotContext, firstStack, secondStack) => cacCurioUnequip('unequipRatKingWhistle', slotContext, firstStack, secondStack))
        )

    // 反流指环：短冷却弹反投射物。
    event.create(CAC_REFLUX_RING_ID)
        .displayName('反流指环')
        .texture('rainbow:item/reflux_ring')
        .rarity('epic')
        .maxStackSize(1)
        // 统一栏位策略：非 charm/back/head 的自定义饰品回退到 charm。
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(cacCurioCanEquip)
        )

    // 铜傀儡发条：召唤一只跟随 60 秒的铜傀儡，右键召回。
    event.create(CAC_COPPER_GOLEM_KEY_ID)
        .displayName('铜傀儡发条')
        .texture('rainbow:item/copper_golem_key')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canEquip(cacCurioCanEquip)
                .curioTick((slotContext, stack) => cacCurioTick('tickCopperGolemSpring', slotContext, stack))
                .onUnequip((slotContext, firstStack, secondStack) => cacCurioUnequip('unequipCopperGolemSpring', slotContext, firstStack, secondStack))
        )
})
