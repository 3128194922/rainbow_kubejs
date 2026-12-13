// priority: 5000
/**
 * 冻结效果入口：伤害事件里检查 TicksFrozen 是否达到该实体的体积阈值。
 * 阈值、免疫、硬控时长、UV、定时器全部收口到 server_scripts/freeze_util.js。
 */
function handleFreezeEffects(event, attacker, victim, source, range_damage, thrown_damage, soure_magic, boom_damage) {
    try {
        if (event == null || event.isCanceled() || event.getAmount() <= 0) return;
        if (!victim || victim.isDeadOrDying()) return;

        // 火焰融冰：玩家也走这条。已冻结解冻，未冻结当前积累 ×0.5。
        if (source != null && source.is(DamageTypeTags.IS_FIRE)) {
            if (global.meltFreeze) global.meltFreeze(victim);
            return;
        }

        if (victim.isPlayer()) return;
        if (global.canFreezeEntity && !global.canFreezeEntity(victim)) return;
        if (global.tryTriggerFreeze) global.tryTriggerFreeze(victim);
    } catch (e) {
        console.log('handleFreezeEffects报错:')
        console.log(e)
    }
}
