// priority: 900
// 在死亡结算前消耗保护窗口。手持图腾在 LivingDeathEvent 之前完成原版判定。
global.LAST_LIGHT_CHARM = {
    id: 'rainbow:last_light_charm',
    effectId: 'rainbow:last_light_guard',
    duration: 60,
    cooldown: 1200
}

// 保命状态改用自定义药水效果计时，图标资源位于 rainbow:textures/mob_effect/last_light_guard.png。
StartupEvents.registry('mob_effect', event => {
    event.create(global.LAST_LIGHT_CHARM.effectId)
        .beneficial()
        .color(0xFFD24A)
})

StartupEvents.registry('item', event => {
    event.create(global.LAST_LIGHT_CHARM.id)
        .displayName('余命图腾')
        .texture('rainbow:item/last_light_charm')
        .maxStackSize(1)
        .rarity('epic')
        .tag('curios:charm')
        .tag('skillwheel:skills')
        .tag('skillwheel:skills_ui')
        .attachCuriosCapability(CuriosJSCapabilityBuilder.create()
            .canEquip(slotContext => !hasCurios(slotContext.entity(), global.LAST_LIGHT_CHARM.id))
            .onUnequip(slotContext => {
                let entity = slotContext.entity()
                if (entity != null && !entity.level.isClientSide()) {
                    entity.removeEffect(global.LAST_LIGHT_CHARM.effectId)
                }
            }))
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDeathEvent', event => {
    try {
        let player = event.getEntity()
        if (!player.isPlayer() || player.level.isClientSide() || player.getHealth() > 0) return

        let charm = global.LAST_LIGHT_CHARM
        // 保命窗口由自定义药水效果计时，效果不存在即视为未激活或已过期。
        if (player.getEffect(charm.effectId) == null) return
        // 无论本次是否成功保护，死亡结算都结束当前窗口。
        player.removeEffect(charm.effectId)
        if (!hasCurios(player, charm.id)) return
        if (event.getSource().is(DamageTypeTags.BYPASSES_INVULNERABILITY)) return

        // 沿用 1.20.1 原版图腾的效果等级、时长和实体事件 35。
        player.setHealth(1)
        event.setCanceled(true)
        player.removeAllEffects()
        player.potionEffects.add('minecraft:regeneration', 900, 1)
        player.potionEffects.add('minecraft:absorption', 100, 1)
        player.potionEffects.add('minecraft:fire_resistance', 800, 0)
        player.level.broadcastEntityEvent(player, 35)
    } catch (error) {
        console.error('[余命图腾] 保命结算失败: ' + error)
    }
})
