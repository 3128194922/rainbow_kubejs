// priority: 5000
// 破冰：shiledattack 蓄力攻击命中冰冻目标时，伤害 ×1.35、解除冻结，
// 并给目标叠加 TheBuff「冻结脆弱」（每级后续受到的伤害 +10%，最高 100 层）。
const FREEZE_SHATTER_VULNERABILITY_ID = 'rainbow:vulnerability'
const FREEZE_SHATTER_VULNERABILITY_TICKS = 100
const FREEZE_SHATTER_VULNERABILITY_INHERIT_RATE = 0.3
const FREEZE_SHATTER_VULNERABILITY_DAMAGE_PER_LEVEL = 0.1
const FREEZE_SHATTER_VULNERABILITY_MAX_LEVEL = 100
const FREEZE_SHATTER_APPLIED_TICK_KEY = 'FreezeShatterVulnerabilityTick'

StartupEvents.registry('thebuff:buff', event => {
    event.create(FREEZE_SHATTER_VULNERABILITY_ID)
        .name('冻结脆弱')
        .color('#E05A47')
        .category('harmful')
        .maxLevel(FREEZE_SHATTER_VULNERABILITY_MAX_LEVEL)
        .applyImmediately(false)
        .showInHud(true)
})

function freezeShatterApplyVulnerability(player, target) {
    if (player == null || target == null) return false
    try {
        if (!target.isAlive()) return false

        let existing = TheBuff.getInstance(target, FREEZE_SHATTER_VULNERABILITY_ID)
        let oldAmplifier = existing != null ? existing.amplifier : -1
        let oldRemaining = existing != null ? existing.duration : 0
        let wasPermanent = existing != null
            && typeof existing.isPermanent === 'function'
            && existing.isPermanent()
        let newAmplifier = Math.max(0, oldAmplifier + 1)
        if (newAmplifier > FREEZE_SHATTER_VULNERABILITY_MAX_LEVEL - 1) {
            newAmplifier = FREEZE_SHATTER_VULNERABILITY_MAX_LEVEL - 1
        }
        // 叠加时继承剩余时间的 30%，再加本次基础 5 秒。
        let newDuration = wasPermanent ? -1
            : FREEZE_SHATTER_VULNERABILITY_TICKS
                + Math.floor(Math.max(0, oldRemaining) * FREEZE_SHATTER_VULNERABILITY_INHERIT_RATE)

        // 4 参 String 重载无歧义；apply 对已有效果取 max 时长，随后显式写入计算出的时长。
        let applied = TheBuff.apply(target, FREEZE_SHATTER_VULNERABILITY_ID,
            newDuration, newAmplifier)
        if (!applied) return false
        try {
            TheBuff.setDuration(target, FREEZE_SHATTER_VULNERABILITY_ID,
                newDuration)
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
        let instance = TheBuff.getInstance(victim, FREEZE_SHATTER_VULNERABILITY_ID)
        if (instance == null) return

        // 破冰触发的那一击发生在同一 tick，只吃 ×1.35，不叠加本次易伤。
        let data = victim.persistentData
        let appliedTick = data != null ? data.getLong(FREEZE_SHATTER_APPLIED_TICK_KEY) : 0
        if (appliedTick > 0 && appliedTick === victim.level.getTime()) {
            return
        }
        let level = Math.max(1, instance.amplifier + 1)
        event.setAmount(event.getAmount()
            * (1.0 + level * FREEZE_SHATTER_VULNERABILITY_DAMAGE_PER_LEVEL))
    } catch (e) {
        console.log('[破冰] 易伤增伤失败: ' + e)
    }
})
