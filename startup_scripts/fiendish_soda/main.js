// priority: 900
// ==========================================
// 🥤 小恶魔苏打（mysticartifacts:fiendish_soda）
// ==========================================
// 由整合包 KubeJS 实现（原 MysticArtifacts 内置内容迁出）：
//   - 物品：可随时饮用的汽水，饥饿 -1、饱和 0，饮用后获得「魔化」效果；
//   - 效果：mysticartifacts:fiendish（自定义药水效果，图标位于 kubejs/assets/mysticartifacts/textures/mob_effect/fiendish.png）；
//   - 结算：魔化期间持有者造成的下一次伤害 ×1.8，随后消耗效果并播放暴击粒子。
// 物品与效果 ID 保持不变，旧存档中的物品与效果继续有效。

global.FIENDISH_SODA = {
    itemId: 'mysticartifacts:fiendish_soda',
    effectId: 'mysticartifacts:fiendish',
    durationTicks: 300,
    damageMultiplier: 1.8
}

const FIENDISH_SODA_EFFECT_ID = global.FIENDISH_SODA.effectId
const FIENDISH_SODA_DAMAGE_MULTIPLIER = global.FIENDISH_SODA.damageMultiplier

// 自定义「魔化」效果；颜色 #FF57F9，图标位于 kubejs/assets/mysticartifacts/textures/mob_effect/fiendish.png。
StartupEvents.registry('mob_effect', event => {
    try {
        event.create(FIENDISH_SODA_EFFECT_ID)
            .beneficial()
            .color(0xFF57F9)
    } catch (error) {
        console.log('[小恶魔苏打] 注册魔化效果失败: ' + error)
    }
})

StartupEvents.registry('item', event => {
    try {
        event.create(global.FIENDISH_SODA.itemId, 'basic')
            .texture('mysticartifacts:item/fiendish_soda')
            .useAnimation('drink')
            .food(foodBuilder => {
                foodBuilder
                    .alwaysEdible()
                    .meat()
                    .hunger(-1)
                    .saturation(0.0)
            })
            .tooltip(Text.gray(Text.translatable('tooltip.mysticartifacts.fiendish_soda.desc')))
    } catch (error) {
        console.log('[小恶魔苏打] 注册物品失败: ' + error)
    }
})

// 放回 MysticArtifacts 创造标签页（KubeJS 注册的物品不会自动进入其他 mod 的标签页）。
StartupEvents.modifyCreativeTab('mysticartifacts:mystic_artifacts_tab', event => {
    try {
        event.add([Item.of(global.FIENDISH_SODA.itemId)])
    } catch (error) {
        console.log('[小恶魔苏打] 加入神秘遗物创造标签失败: ' + error)
    }
})

// 「魔化」伤害结算：持有者造成的下一次伤害乘以倍率，随后消耗效果并播放暴击粒子。
// KubeJS 只在 startup 脚本绑定 ForgeEvents（同 effectification 的 LivingHurtEvent 用法）。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    try {
        // KubeJS 的 DamageSource 包装不暴露 getEntity()，改用其提供的 source.player
        // （取伤害来源实体为玩家时返回该玩家，近战与玩家射出的弹射物都适用）。
        let source = event.getSource()
        let attacker = source == null ? null : source.player
        if (attacker == null || !(attacker instanceof LivingEntity)) return

        let victim = event.getEntity()
        if (victim == null || attacker === victim) return
        if (victim.level.isClientSide()) return

        if (attacker.getEffect(FIENDISH_SODA_EFFECT_ID) == null) return

        event.setAmount(event.getAmount() * FIENDISH_SODA_DAMAGE_MULTIPLIER)
        attacker.removeEffect(FIENDISH_SODA_EFFECT_ID)

        let level = victim.level
        let x = victim.getX()
        let y = victim.getY() + victim.getBbHeight() * 0.5
        let z = victim.getZ()
        let ParticleTypes = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
        level.sendParticles(ParticleTypes.CRIT, x, y, z, 12, 0.3, 0.3, 0.3, 0.2)
        level.sendParticles(ParticleTypes.ENCHANTED_HIT, x, y, z, 6, 0.25, 0.25, 0.25, 0.15)
    } catch (error) {
        console.log('[小恶魔苏打] 魔化伤害结算失败: ' + error)
    }
})
