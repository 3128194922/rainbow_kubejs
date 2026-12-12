// priority: 1000
// ==========================================
// 创造背包首次打开预建
// ==========================================
// 创造模式背包构造函数会调用 CreativeModeTabs.tryRebuildTabContents，
// 首次构建 61 个物品页约 3.8–5.3 秒。这里在玩家刚进入世界、仍处于
// ReceivingLevelScreen 时先构造一次并丢弃，把耗时留在加载界面内；
// 之后正常打开背包时 tryRebuildTabContents 直接返回 false。
//
// 只对创造模式玩家执行，生存玩家不承担这笔开销。

var creativePrewarmDone = false

function creativePrewarmLog(message) {
    console.log("[CreativePrewarm] " + message)
}

ClientEvents.tick(event => {
    // 离开世界时重置，下一次进入世界重新预建
    if (Client.level == null || event.player == null) {
        creativePrewarmDone = false
        return
    }
    if (creativePrewarmDone) return
    if (!event.player.isCreative()) return

    var screen = Client.screen
    var screenName = screen == null ? "null" : screen.getClass().getName()
    // 只在世界加载界面执行；脚本热重载时不要在当前游戏中途冻结
    if (screenName != "net.minecraft.client.gui.screens.ReceivingLevelScreen") return
    creativePrewarmDone = true

    try {
        var flags = event.player.connection.enabledFeatures()
        var operatorTab = Client.options.operatorItemsTab().get().booleanValue()
        // 构造函数会临时改写 player.containerMenu；预建后恢复，避免影响正常背包
        var oldMenu = event.player.containerMenu
        var started = Date.now()
        new CreativeModeInventoryScreen(event.player, flags, operatorTab)
        event.player.containerMenu = oldMenu
        creativePrewarmLog("prewarmed in " + (Date.now() - started) + "ms screen=" + screenName)
    } catch (e) {
        creativePrewarmLog("failed: " + e)
    }
})
