// priority: 100
// ==========================================
// 🥤 小恶魔苏打：饮用后获得「魔化」效果
// ==========================================
// 物品与效果由 startup_scripts/fiendish_soda/main.js 注册（rainbow:fiendish_soda / rainbow:fiendish）。
// 进食完成由原版 Item.finishUsingItem 处理（饥饿 -1、消耗物品、DRINK 动画与饮用音效），
// 这里只负责在服务端给饮用者挂上 300 tick（15 秒）的魔化效果；
// 下一次伤害的倍率结算与粒子见 startup 脚本的 LivingHurtEvent。

ItemEvents.foodEaten(event => {
    try {
        let item = event.item
        if (item == null || item.id !== global.FIENDISH_SODA.itemId) return

        let player = event.player
        if (player == null) return

        player.potionEffects.add(global.FIENDISH_SODA.effectId, global.FIENDISH_SODA.durationTicks, 0)
    } catch (error) {
        console.log('[小恶魔苏打] 饮用生效失败: ' + error)
    }
})
