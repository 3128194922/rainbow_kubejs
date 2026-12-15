// priority: 5000
// 破冰：shiledattack 蓄力攻击命中冰冻目标时，伤害 ×1.35、解除冻结，
// 并给目标附加 5 秒 TheBuff「易伤」（后续受到的伤害 ×1.5）。
const FREEZE_SHATTER_VULNERABILITY_ID = 'rainbow:vulnerability'
const FREEZE_SHATTER_VULNERABILITY_TICKS = 100
const FREEZE_SHATTER_VULNERABILITY_AMP = 1.5
const FREEZE_SHATTER_APPLIED_TICK_KEY = 'FreezeShatterVulnerabilityTick'

StartupEvents.registry('thebuff:buff', event => {
    event.create(FREEZE_SHATTER_VULNERABILITY_ID)
        .name('易伤')
        .color('#E05A47')
        .category('harmful')
        .maxLevel(1)
        .applyImmediately(false)
        .showInHud(true)
})

function freezeShatterApplyVulnerability(player, target) {
    if (player == null || target == null) return false
    try {
        if (!target.isAlive()) return false

        // 4 参 String 重载无歧义；apply 对已有效果取 max 时长，随后显式刷新为完整 5 秒。
        let applied = TheBuff.apply(target, FREEZE_SHATTER_VULNERABILITY_ID,
            FREEZE_SHATTER_VULNERABILITY_TICKS, 0)
        if (!applied) return false
        try {
            TheBuff.setDuration(target, FREEZE_SHATTER_VULNERABILITY_ID,
                FREEZE_SHATTER_VULNERABILITY_TICKS)
        } catch (durationError) {
            console.log('[破冰] 刷新易伤时长失败: ' + durationError)
        }

        let instance = TheBuff.getInstance(target, FREEZE_SHATTER_VULNERABILITY_ID)
        if (instance != null) {
            instance.setSource(player.getUuid(), player.getDisplayName().getString())
        }
        if (target.persistentData != null && target.level != null) {
            target.persistentData.putLong(FREEZE_SHATTER_APPLIED_TICK_KEY, target.level.getTime())
        }
        return true
    } catch (e) {
        console.log('[破冰] 附加易伤失败: ' + e)
        return false
    }
}

ForgeEvents.onEvent('com.shiledattack.combat.ChargeAttackEvent', event => {
    try {
        if (event.isCanceled()) return
        let target = event.getTarget()
        if (target == null) return
        if (!global.isFrozen || !global.isFrozen(target)) return
        event.setDamage(event.getDamage() * 1.35)
        if (global.breakFreeze) global.breakFreeze(target)
        freezeShatterApplyVulnerability(event.getPlayer(), target)
    } catch (e) {
        console.log('[破冰] 蓄力攻击处理失败: ' + e)
    }
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    try {
        if (event.isCanceled() || event.getAmount() <= 0) return
        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        if (!TheBuff.has(victim, FREEZE_SHATTER_VULNERABILITY_ID)) return

        // 破冰触发的那一击发生在同一 tick，只吃 ×1.35，不叠加本次易伤。
        let data = victim.persistentData
        let appliedTick = data != null ? data.getLong(FREEZE_SHATTER_APPLIED_TICK_KEY) : 0
        if (appliedTick > 0 && appliedTick === victim.level.getTime()) {
            return
        }
        event.setAmount(event.getAmount() * FREEZE_SHATTER_VULNERABILITY_AMP)
    } catch (e) {
        console.log('[破冰] 易伤增伤失败: ' + e)
    }
})
