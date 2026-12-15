// priority: 5000
/**
 * 冻结效果入口：伤害事件里检查 TicksFrozen 是否达到该实体的体积阈值。
 * 阈值、免疫、硬控时长、UV、定时器全部收口到 server_scripts/freeze_util.js。
 */
function handleFreezeEffects(event, attacker, victim, source, range_damage, thrown_damage, soure_magic, boom_damage) {
    try {
        if (event == null || event.isCanceled() || event.getAmount() <= 0) return;
        if (!victim || victim.isDeadOrDying()) return;

        // 火焰统一交给元素反应入口：直接火伤融化硬控并附加易伤，环境火仍只融冰。
        if (source != null && source.is(DamageTypeTags.IS_FIRE)) {
            if (global.handleElementalFireReaction) {
                global.handleElementalFireReaction(victim, source);
            } else if (global.meltFreeze) {
                global.meltFreeze(victim);
            }
            return;
        }

        // 电系直接命中硬控冻结目标时触发超导；传播由元素反应模块限制为一跳。
        if (global.isElectricDamageSource != null
            && global.isElectricDamageSource(source)
            && global.handleElementalSuperconduction != null) {
            global.handleElementalSuperconduction(victim, source);
        }

        if (victim.isPlayer()) return;
        if (global.canFreezeEntity && !global.canFreezeEntity(victim)) return;
        if (global.tryTriggerFreeze) global.tryTriggerFreeze(victim);
    } catch (e) {
        console.log('handleFreezeEffects报错:')
        console.log(e)
    }
}
