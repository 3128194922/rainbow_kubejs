// priority: 10000
// ==========================================
// 非武器近战无敌帧惩罚
// ==========================================
// 玩家造成直接近战伤害时，如果主手为空或主手物品没有 rainbow:weapons 标签，
// 给受伤实体补足 1 秒（20 tick）无敌帧，避免空手/杂物高频连击。
// 只处理近战：伤害类型必须是 player_attack 一类，且排除弹射物、投掷、魔法、爆炸伤害；
// 手持弓弩/枪械等远程武器时也不触发，避免误伤玩家远程输出。

const WEAPON_TAG_ID = 'rainbow:weapons';
const NON_WEAPON_IFRAME_TICKS = 20;
// KubeJS 的 source.getType() 映射到伤害类型 message_id；只接受近战类型。
const WEAPON_IFRAME_MELEE_TYPES = {
    'player_attack': true,
    'playerAttack': true,
    'player': true,
    'mob_attack': true,
    'mob_attack_no_player': true
};

/**
 * 判断伤害类型是否为近战类型。
 * @param {string} damageType 伤害类型 message_id
 * @returns {boolean}
 */
function isMeleeDamageType(damageType) {
    return damageType != null && WEAPON_IFRAME_MELEE_TYPES[String(damageType)] === true;
}

/**
 * 判断主手是否为远程武器；远程武器不参与无敌帧惩罚。
 * @param {Internal.ItemStack} mainHand 主手物品
 * @returns {boolean}
 */
function isRangedMainHand(mainHand) {
    try {
        if (mainHand == null || mainHand.isEmpty()) return false;
        let itemId = String(mainHand.getId());
        if (global.isRangedWeaponId != null && global.isRangedWeaponId(itemId)) return true;
        if (mainHand.hasTag('irons_artifice:guns') || mainHand.hasTag('netherexp:shotguns')) return true;
        if (mainHand.hasTag('forge:tools/bows') || mainHand.hasTag('c:tools/bow')) return true;
        let item = mainHand.item;
        return item != null && item instanceof ProjectileWeaponItem;
    } catch (e) {
        console.log('[武器无敌帧] 远程武器判定失败: ' + e);
        return false;
    }
}

/**
 * 判断主手物品是否带武器标签；空手返回 false。
 * @param {Internal.ItemStack} mainHand 主手物品
 * @returns {boolean}
 */
function hasWeaponTag(mainHand) {
    try {
        if (mainHand == null || mainHand.isEmpty()) return false;
        return mainHand.hasTag(WEAPON_TAG_ID);
    } catch (e) {
        console.log('[武器无敌帧] 读取武器标签失败: ' + e);
        return false;
    }
}

/**
 * 非武器近战给目标补足 1 秒无敌帧。
 * @param {Internal.LivingHurtEvent} event LivingHurtEvent
 * @param {Object} context createDamageContext 生成的伤害上下文
 */
function handleNonWeaponMeleeIFrame(event, context) {
    try {
        if (context == null || context.source == null || context.victim == null) return;
        if (!context.attackerIsPlayer) return;

        let attacker = context.attacker;
        let victim = context.victim;
        let source = context.source;
        if (attacker == null || victim == null) return;

        // 近战判定：伤害的直接实体就是攻击玩家本人。
        let directEntity = source.immediate;
        if (directEntity == null || directEntity.getId() != attacker.getId()) return;

        // 排除弹射物、投掷、魔法和爆炸等非直接近战伤害。
        if (source.is(DamageTypeTags.IS_PROJECTILE)) return;
        if (context.isRangeDamage || context.isThrownDamage) return;
        if (context.isMagicDamage || context.isExplosionDamage) return;
        if (!isMeleeDamageType(context.damageType)) return;

        let mainHand = attacker.getMainHandItem();
        if (isRangedMainHand(mainHand)) return;
        if (hasWeaponTag(mainHand)) return;

        // 只补足，不缩短已有更长的无敌帧（例如圣饼的 30 tick）。
        victim.invulnerableTime = Math.max(victim.invulnerableTime, NON_WEAPON_IFRAME_TICKS);
    } catch (e) {
        console.log('[武器无敌帧] 执行失败: ' + e);
    }
}
