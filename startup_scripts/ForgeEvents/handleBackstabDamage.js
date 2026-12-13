// priority: 10000
// ==========================================
// 背刺判定 - 最高优先级处理
// Backstab Judgment - highest priority handler
// ==========================================
// 逻辑：佩戴 rainbow:assassination_dagger 的玩家处于隐匿状态（isStealth）
//   且从目标背后攻击（背刺角度判定）时，伤害 ×1.2；未佩戴者不触发背刺。
// 隐匿状态读取：global.getStealthState（startup_scripts/stealth_system/main.js）
// 背面判定：复用 FarmersDelight 背刺附魔的静态方法
//   BackstabbingEnchantment.isLookingBehindTarget(target, attackerPosition)，
//   判定水平夹角 > 120°（点积 < -0.5）。
// 伤害类型黑名单：命中 BACKSTAB_DAMAGE_TYPE_BLACKLIST 的伤害不参与背刺，
//   不乘倍率、不记录“背刺”飘字，也不触发泣血之刃回血。
// 位置：LivingHurtEvent（玩家受伤时主入口）中第一个执行，防止被后续伤害组乘影响。
// ==========================================

// 背刺伤害类型黑名单：键为 DamageSource#getType() 返回的伤害类型 ID。
// KubeJS 1.20.1 下 getType() 映射到原版 getMsgId()（伤害类型 JSON 的 message_id），
// 例如原版为 "arrow"、"magic"，模组可能为 "irons_artifice.bullet"、"soulBullet"。
// 新增屏蔽类型时按游戏内日志/伤害类型 JSON 的 message_id 原样写入，值设为 true 即可。
const BACKSTAB_DAMAGE_TYPE_BLACKLIST = {
    // 原版远程、投掷与弹射物
    'arrow': true,
    'trident': true,
    'thrown': true,
    'mob_projectile': true,
    'fireball': true,
    'unattributed_fireball': true,
    'wither_skull': true,
    'fireworks': true,
    // 原版魔法、元素与范围伤害
    'magic': true,
    'indirectMagic': true,
    'indirect_magic': true,
    'dragon_breath': true,
    'wither': true,
    'freeze': true,
    'sting': true,
    'lightningBolt': true,
    'sonic_boom': true,
    'explosion': true,
    'explosion.player': true,
    // 整合包内已知枪械、弹丸、投掷物与爆炸
    'atmospheric.passionFruitSeed': true,
    'soulBullet': true,
    'lead_bolt': true,
    'create.potato_cannon': true,
    'dungeonsdelight.cleaver': true,
    'spirit_dinosaur': true,
    'irons_artifice.bullet': true,
    'tkgun.bolt': true,
    'tkgun.sonic': true,
    'ec_ad.pusArrow': true,
    'mutant_shulker_bullet': true,
    'mutant_blaze_rod_projectile': true,
    'mutantmore.fire_resistance_bypassing_fireball': true,
    'mutantmore.wither_slash': true,
    'shotgunExplosion': true,
    'shotgun_pellet': true,
    'volatileScoriaExplosion': true,
    // 整合包内已知法术、激光与电系伤害
    'cataclysm.laser': true,
    'cataclysm.deathlaser': true,
    'cataclysm.lightning': true,
    'cataclysm.maledictio_magicae': true,
    'clanginghowl.fire_stream': true,
    'clanginghowl.lightning': true,
    'eeeabsmobs.immortal_magic': true,
    'death.attack.mysticartifacts.lightning_bottle_chain': true,
    'mysticartifacts:lightning_bottle_chain': true,
    'lightning_bottle_chain': true,
    // 非近战的自定义伤害段
    'holy_magic': true,
    'holy_true': true,
    'rainbow:unholy_cross': true,
    'unholy_cross': true,
    'rainbow:ancient_skull': true,
    'ancient_skull': true
};

/**
 * 判断本次伤害类型是否在背刺黑名单中。
 * 同时兼容 getType() 返回 message_id（如 "arrow"）或注册表 ID（如 "minecraft:arrow"）。
 * @param {Object} context 伤害事件上下文，可为空
 * @param {Object} event   LivingHurtEvent 事件对象
 * @returns {boolean} true 表示该伤害类型禁止触发背刺
 */
function isBackstabDamageTypeBlacklisted(context, event) {
    let damageType = null;
    try {
        if (context != null && context.damageType != null) {
            damageType = String(context.damageType);
        } else if (event != null && event.getSource != null) {
            damageType = String(event.getSource().getType());
        }
    } catch (e) {
        console.log(`[背刺判定] 读取伤害类型失败: ${e}`);
        return false;
    }

    if (damageType == null || damageType.length === 0) return false;
    if (BACKSTAB_DAMAGE_TYPE_BLACKLIST[damageType] === true) return true;

    // 兼容带命名空间的注册表 ID：
    //   minecraft:arrow -> arrow
    //   cataclysm:lightning -> cataclysm.lightning（message_id 形态）
    let colonIndex = damageType.indexOf(':');
    if (colonIndex >= 0) {
        let namespace = damageType.substring(0, colonIndex);
        let path = damageType.substring(colonIndex + 1);
        if (BACKSTAB_DAMAGE_TYPE_BLACKLIST[path] === true) return true;
        return BACKSTAB_DAMAGE_TYPE_BLACKLIST[namespace + '.' + path] === true;
    }
    return false;
}

/**
 * 背刺伤害处理（最高优先级）。
 * @param {Object} event    LivingHurtEvent 事件对象
 * @param {Object} attacker 攻击者实体
 * @param {Object} victim   受害者实体
 */
function handleBackstabDamage(event, attacker, victim, context) {
    try {
        // 未加载到 FarmersDelight 类（未装 mod）时直接跳过
        if (BackstabbingEnchantment === null) return;
        if (BackstabbingEnchantment === undefined) return;

        // 攻击者必须是玩家
        if (attacker === null) return;
        if (attacker === undefined) return;
        if (typeof attacker.isPlayer !== 'function') return;
        if (!attacker.isPlayer()) return;

        // 只有佩戴暗杀短刀的玩家才开启背刺机制（不再全局触发）
        if (!hasContextCurio(context, "attacker", attacker, 'rainbow:assassination_dagger')) return;

        // 黑名单内的伤害类型不触发背刺（远程、魔法、爆炸、枪械弹丸等）
        if (isBackstabDamageTypeBlacklisted(context, event)) return;

        // 玩家必须处于隐匿状态（非隐匿不做背刺判定）
        if (global.getStealthState(attacker) !== true) return;

        // 背刺背面判定：攻击者在目标正背后 ±60° 水平锥形内
        let isBackstab = BackstabbingEnchantment.isLookingBehindTarget(victim, attacker.position());
        if (!isBackstab) return;

        // 满足条件：伤害 × 1.2
        let originalAmount = event.getAmount();
        event.setAmount(originalAmount * 1.2);

        // 记录本次背刺，供最终伤害数字合并显示“背刺”提示；提示失败不影响伤害结算。
        try {
            if (global.markBackstabDamageIndicator != null && context != null) {
                global.markBackstabDamageIndicator(victim, context.source);
            }
        } catch (indicatorError) {
            console.log(`[背刺判定] 记录伤害飘字标记失败: ${indicatorError}`);
        }

        // 泣血之刃：背刺时恢复背刺伤害50%的血量
        if (hasContextCurio(context, "attacker", attacker, 'rainbow:blood_collection_bag')) {
            let healAmount = event.getAmount() * 0.5;
            attacker.heal(healAmount);
        }
        //console.log(`[背刺判定] ${String(attacker.getName())} 隐匿背刺 ${String(victim.getName())}，伤害 ${originalAmount} -> ${event.getAmount()}`);
    } catch (err) {
        console.log(`[背刺判定] 执行失败: ${err}`);
    }
}
