// priority: 0
// 永冻王冠：用服务端 PlayerEvents.tick 驱动，避免依赖 Curios curioTick 的调用时机。

PlayerEvents.tick(event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        if (!everyTicks(player, 40)) return
        if (!hasCurios(player, 'rainbow:permafrost_crown')) return
        if (global.frostCurioCrownPulse) global.frostCurioCrownPulse(player)
    } catch (e) {
        console.log('[永冻王冠] tick 入口失败: ' + e)
    }
})
