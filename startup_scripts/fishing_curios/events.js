// priority: 300
// ForgeEvents 只能在 startup 脚本绑定；具体业务逻辑仍在 server_scripts/fishing_curios/main.js。

function fishingCuriosDispatch(name, event) {
    try {
        let handler = global[name]
        if (handler != null) handler(event)
    } catch (e) {
        console.log('[钓鱼饰品] ' + name + ' 分发失败: ' + e)
    }
}

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.ItemFishedEvent', event => {
    fishingCuriosDispatch('fishingCuriosOnItemFished', event)
})

ForgeEvents.onEvent('com.bonker.stardewfishing.server.event.StardewMinigameStartedEvent', event => {
    fishingCuriosDispatch('fishingCuriosOnStardewStarted', event)
})

ForgeEvents.onEvent('com.bonker.stardewfishing.server.event.StardewMinigameEndedEvent', event => {
    fishingCuriosDispatch('fishingCuriosOnStardewEnded', event)
})

ForgeEvents.onEvent('com.bonker.stardewfishing.server.event.StardewMinigameModifyRewardsEvent', event => {
    fishingCuriosDispatch('fishingCuriosOnStardewModifyRewards', event)
})
