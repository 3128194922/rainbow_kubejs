// Priority: 5000
/**
 * 处理攻击者佩戴饰品或拥有特定状态时的效果
 * @param {Internal.LivingHurtEvent} event
 * @param {Internal.Entity} attacker
 * @param {Internal.Entity} victim
 * @param {Internal.Entity} source
 * @param {Object} range_damage 远程伤害类型键集合
 * @param {Object} thrown_damage 投掷伤害类型键集合
 * @param {Object} soure_magic 魔法伤害类型键集合
 * @param {Object} boom_damage 爆炸伤害类型键集合
 */
function handleCuriosEffects(event, attacker, victim, source, range_damage, thrown_damage, soure_magic, boom_damage, context) {
    if (!attacker || !attacker.isLiving()) return;
    // 牢大饮料/曼巴效果：速度加成伤害倍率
    if (hasContextCurio(context, "attacker", attacker, "rainbow:ice_tea") || attacker.hasEffect("rainbow:manba")) {
        event.setAmount(event.getAmount() * attacker.getSpeed().toFixed(2) * 10);
        // 音效降低音量并通过原生冷却系统限制短时间触发次数
        if (!attacker.cooldowns.isOnCooldown("rainbow:ice_tea")) {
            attacker.level.playSound(null, attacker.getX(), attacker.getY(), attacker.getZ(), "rainbow:voice.man", "voice", 0.3, 1)
            attacker.cooldowns.addCooldown("rainbow:ice_tea", SecoundToTick(1));
        }
    }

    // 屠夫之钉：远程攻击暴击引发爆炸
    /*if (hasCurios(attacker, "rainbow:clawofhorus") &&
        range_damage.indexOf(source.getType()) != -1 &&
        !attacker.cooldowns.isOnCooldown("rainbow:clawofhorus")) {

        // 幸运值影响触发概率
        if (randomBool(attacker.getAttribute("generic.luck").getValue() / 10.0)) {
            attacker.level.createExplosion(victim.x, victim.y + 1, victim.z)
                .causesFire(false)
                .exploder(attacker)
                .explosionMode("none")
                .strength(0)
                .explode();
            attacker.cooldowns.addCooldown("rainbow:clawofhorus", SecoundToTick(6));
            attacker.cooldowns.removeCooldown(offHand.id);
        }
    }*/

    // 已停用：闪电瓶的攻击链式闪电效果。
    /*
    if (hasContextCurio(context, "attacker", attacker, "rainbow:bottled_lightning")) {
        if(!attacker.cooldowns.isOnCooldown("rainbow:bottled_lightning")) {
        let lightning = attacker.level.createEntity('domesticationinnovation:chain_lightning');
        lightning.setCreatorEntityID(attacker.getId());
        lightning.setFromEntityID(attacker.getId());
        lightning.setToEntityID(victim.getId());
        if (attacker.level.isRaining()) {
            lightning.setChainsLeft(10);
        } else {
            lightning.setChainsLeft(5);
        }
        victim.level.addFreshEntity(lightning);
        //attacker.server.runCommandSilent(`/playsound domesticationinnovation:chain_lightning voice @p ${attacker.x} ${attacker.y} ${attacker.z}`);
        attacker.level.playSound(null, attacker.getX(), attacker.getY(), attacker.getZ(), "domesticationinnovation:chain_lightning", "voice", 1, 1)
        attacker.cooldowns.addCooldown("rainbow:bottled_lightning", SecoundToTick(0.25));
        }
    }
    */

    // 被标记目标（tag）受到远程攻击双倍伤害
    /*if (victim.hasEffect("rainbow:tag") && range_damage.indexOf(source.getType().toString()) != -1) {
        event.setAmount(event.getAmount() * 2);
    }*/

    // 霜冻饰品：霜咬指环对冻结目标的伤害加成、霜心护符冻结后的霜抗。
    if (global.frostCurioHurt) {
        global.frostCurioHurt(event, attacker, victim, context);
    }
}
