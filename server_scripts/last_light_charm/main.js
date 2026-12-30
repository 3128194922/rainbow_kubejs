// priority: -100
// Skillwheel.js 先加载，余命图腾仅接受实际佩戴玩家的轮盘激活。
registerSkill(global.LAST_LIGHT_CHARM.id, (event, player) => {
    let charm = global.LAST_LIGHT_CHARM
    let equipped = getCuriosItem(player, charm.id)
    if (!player.isAlive() || equipped == null || equipped.isEmpty()) return
    if (player.cooldowns.isOnCooldown(charm.id)) return

    player.cooldowns.addCooldown(charm.id, charm.cooldown)
    // 保命状态由自定义药水效果计时，图标显示饰品图案。
    player.potionEffects.add(charm.effectId, charm.duration, 0, false, false)
    global.curioStatus(player, Text.gold('[余命图腾] 保命已就绪 · 持续 3 秒'))
})

// 重新登录时结束上一会话尚未用完的短窗口。
PlayerEvents.loggedIn(event => {
    event.player.removeEffect(global.LAST_LIGHT_CHARM.effectId)
})

ServerEvents.recipes(event => {
    event.shapeless(global.LAST_LIGHT_CHARM.id, [
        'minecraft:totem_of_undying', 'minecraft:echo_shard', 'minecraft:blaze_powder',
        'minecraft:gold_ingot', 'minecraft:gold_ingot'
    ]).id(global.LAST_LIGHT_CHARM.id)
})
