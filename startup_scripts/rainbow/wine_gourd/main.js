// 酒葫芦（rainbow:wine_gourd）：
// 佩戴在 charm 栏位时，玩家成功饮用带酒类标签（#brewinandchewin:fermented_drinks）的饮品后，
// 按当前醉酒效果（brewinandchewin:tipsy）等级附加等间歇 力量 效果，持续 5 秒；
// 触发后给该标签内所有酒类添加 1 秒原版物品冷却，冷却期间无法再饮用任何酒。
const WINE_GOURD_ID = 'rainbow:wine_gourd'
const WINE_GOURD_ALCOHOL_TAG = 'brewinandchewin:fermented_drinks'
const WINE_GOURD_TIPSY_EFFECT = 'brewinandchewin:tipsy'
const WINE_GOURD_STRENGTH_EFFECT = 'rainbow:wine_gourd_strength'
const WINE_GOURD_STRENGTH_DURATION = 100
const WINE_GOURD_COOLDOWN_TICKS = 20

// 按玩家 UUID 记录正在饮用的酒（内存态，饮用结束或中断即清理）。
let wineGourdPendingDrinks = {}

function wineGourdPlayerKey(player) {
    return String(player.getUuid())
}

function wineGourdIsAlcohol(stack) {
    try {
        if (stack == null || stack.isEmpty()) return false
        return stack.hasTag(WINE_GOURD_ALCOHOL_TAG)
    } catch (e) {
        console.log('[酒葫芦] 判断酒类标签失败: ' + e)
        return false
    }
}

function wineGourdIsEquipped(player) {
    let curioIndex = buildCurioIndex(player)
    return curioIndex != null && curioIndex[WINE_GOURD_ID] != null
}

// 给酒类标签内所有物品添加原版冷却（服务端会同步到客户端，客户端同样无法发起饮用）。
function wineGourdApplyAlcoholCooldown(player) {
    try {
        let itemIds = Ingredient.of('#' + WINE_GOURD_ALCOHOL_TAG).getItemIds()
        let iterator = itemIds.iterator()
        while (iterator.hasNext()) {
            let itemId = String(iterator.next())
            player.cooldowns.addCooldown(itemId, WINE_GOURD_COOLDOWN_TICKS)
        }
    } catch (e) {
        console.log('[酒葫芦] 添加酒类冷却失败: ' + e)
    }
}

// 开始饮用：记录本次正在饮用的酒，等待完成事件结算。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Start', event => {
    try {
        let player = event.getEntity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let item = event.getItem()
        if (!wineGourdIsAlcohol(item)) return

        wineGourdPendingDrinks[wineGourdPlayerKey(player)] = String(item.id)
    } catch (e) {
        console.log('[酒葫芦] 饮酒开始事件处理失败: ' + e)
    }
})

// 成功饮用：Finish 事件在食物效果结算完成后触发，此时读取到的醉酒等级已包含本次饮酒结果。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Finish', event => {
    try {
        let player = event.getEntity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let key = wineGourdPlayerKey(player)
        let pendingId = wineGourdPendingDrinks[key]
        if (pendingId == null) return
        delete wineGourdPendingDrinks[key]

        // 饮用期间卸下酒葫芦时不触发效果与冷却
        if (!wineGourdIsEquipped(player)) return

        // 力量等级与当前醉酒效果等级一致（Tipsy I → 力量 I）
        let amplifier = 0
        let tipsy = player.getEffect(WINE_GOURD_TIPSY_EFFECT)
        if (tipsy != null) {
            amplifier = Math.max(0, tipsy.getAmplifier())
        }
        player.potionEffects.add(WINE_GOURD_STRENGTH_EFFECT, WINE_GOURD_STRENGTH_DURATION, amplifier, false, true)

        wineGourdApplyAlcoholCooldown(player)
    } catch (e) {
        console.log('[酒葫芦] 饮酒完成事件处理失败: ' + e)
    }
})

// 未喝完中断：清理本次待结算记录，不触发酒葫芦效果。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Stop', event => {
    try {
        let player = event.getEntity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        delete wineGourdPendingDrinks[wineGourdPlayerKey(player)]
    } catch (e) {
        console.log('[酒葫芦] 停止饮酒事件处理失败: ' + e)
    }
})
