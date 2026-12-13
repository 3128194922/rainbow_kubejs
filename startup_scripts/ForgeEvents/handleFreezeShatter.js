// priority: 5000
// 破冰：shiledattack 蓄力攻击命中冰冻目标时，伤害 ×1.35 并解除冻结。
ForgeEvents.onEvent('com.shiledattack.combat.ChargeAttackEvent', event => {
    try {
        let target = event.getTarget()
        if (target == null) return
        if (!global.isFrozen || !global.isFrozen(target)) return
        event.setDamage(event.getDamage() * 1.35)
        if (global.breakFreeze) global.breakFreeze(target)
    } catch (e) {
        console.log('[破冰] 蓄力攻击处理失败: ' + e)
    }
})
