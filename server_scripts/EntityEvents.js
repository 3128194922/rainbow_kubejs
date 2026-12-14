// priority: 500
// ==========================================
// 👹 实体事件处理脚本
// ==========================================

// ParticleJS custom 管线文字 API 统一通过 global.sendParticleTextInFront 提供。

// 监听实体受伤事件
EntityEvents.hurt(event => {
    const { entity, source } = event;

    // 黏液棒攻击逻辑
    if (source.player && entity) {
        // 如果攻击者手持黏液棒
        if (source.player.getMainHandItem().id === "rainbow:slime_rod") {
            // 移除受害者所有护甲（头、胸、腿、脚）
            ["chest", "feet", "head", "legs"].forEach(slot => {
                let armorItem = entity.getItemBySlot(slot);
                if (armorItem && !armorItem.isEmpty()) {
                    entity.popItem(armorItem.id); // 掉落护甲
                    armorItem.shrink(1); // 移除护甲
                }
            });

            // 消耗黏液棒耐久
            source.player.getMainHandItem().shrink(1);
        }
    }
    //撼俑免疫动能伤害（不然会崩溃）
    if(entity.getType() == "species:quake" && source.getType() == "generic")
        {
            event.cancel(); // 取消伤害
        }

    //大哥怒了！
    /*if (source.player) {
        let nbt = entity.nbt;
        let germoniumState = nbt.getString("Germonium");
        let luck = source.player.getAttribute("minecraft:generic.luck").getValue();

        if (germoniumState && germoniumState === "normal" && luck < 0) {
            // 获取玩家幸运值并计算触发概率 (绝对值/100)
            let probability = Math.abs(luck) / 100.0;

            // 只有满足概率才触发
            if (randomBool(probability)) {
                // 50% 概率决定形态
                let isInfernium = randomBool(0.5);
                let newForm = isInfernium ? "infernium" : "celestium";
                
                // 更新 NBT
                entity.mergeNbt({ Germonium: newForm });
                
                Utils.server.scheduleInTicks(1,event=>{
                    // 恢复满血
                    entity.setHealth(entity.getMaxHealth());
                })
            }
        }
    }*/

});

// 大师球 + 莉莉丝拥抱：灵魂替死
EntityEvents.hurt(event => {
    let entity = event.entity;
    if (!entity || !entity.isPlayer()) return;
    if (entity.level.isClientSide()) return;

    let healthAfter = entity.health - event.damage;
    if (healthAfter > 0) return;

    if (!hasCurios(entity, 'rainbow:dead_river')) return;
    if (!hasCurios(entity, 'rainbow:lilith_hug')) return;

    let necklace = getCuriosItem(entity, 'rainbow:dead_river');
    if (!necklace) return;

    let nbt = necklace.getNbt();
    if (!nbt) return;

    let souls = nbt.getInt("Souls");
    if (souls <= 0) return;

    nbt.putInt("Souls", souls - 1);
    event.cancel();
    entity.setHealth(entity.getMaxHealth());
    entity.level.runCommandSilent(`/playsound entity.player.levelup voice ${entity.displayName.string} ${entity.x} ${entity.y} ${entity.z} 0.5 1.2`);
});

// --- 自爆背包 ---
// 背部饰品栏中的引信炸弹：死亡时用 API 生成绑定 owner 的炸弹实体，
// 由原版/模组的原生爆炸结算把伤害归属到佩戴者，不再使用会丢失 owner 的 /summon。
// strength / mode 仅用于实体构造失败时的兜底爆炸。
const BACK_BOMB_DEFINITIONS = {
    'minecraft:tnt': { strength: 4, mode: 'tnt' },
    'oreganized:shrapnel_bomb': { strength: 4, mode: 'none' },
    'savage_and_ravage:spore_bomb': { strength: 4, mode: 'none' }
}

// 只扫描 back 槽，返回实际佩戴的炸弹 id 与槽位索引；没有则返回 null。
function findBackBombSlot(entity) {
    let handler = getCuriosHandler(entity, 'back')
    if (!handler) return null
    let stacks = handler.getStacks()
    let size = stacks.getSlots()
    for (let i = 0; i < size; i++) {
        let stack = stacks.getStackInSlot(i)
        if (stack == null || stack.isEmpty()) continue
        let id = String(stack.getId())
        if (BACK_BOMB_DEFINITIONS[id]) return { id: id, slot: i }
    }
    return null
}

// 用实体构造器直接绑定 owner；模组缺失时对应类为 null。
function createOwnedBackBomb(entity, id) {
    let level = entity.level
    let x = entity.x
    let y = entity.y
    let z = entity.z
    if (id === 'minecraft:tnt') return new PrimedTnt(level, x, y, z, entity)
    if (id === 'oreganized:shrapnel_bomb' && ShrapnelBomb) return new ShrapnelBomb(level, x, y, z, entity)
    if (id === 'savage_and_ravage:spore_bomb' && SporeBomb) return new SporeBomb(level, x, y, z, entity)
    return null
}

// 优先走带 owner 的炸弹实体；构造失败则回退为 exploder(佩戴者) 的 API 爆炸。
function spawnOwnedBackBomb(entity, id) {
    let level = entity.level
    try {
        let bomb = createOwnedBackBomb(entity, id)
        if (bomb != null) {
            level.addFreshEntity(bomb)
            return true
        }
    } catch (e) {
        console.log('[自爆背包] 生成 ' + id + ' 实体失败，改用归属爆炸: ' + e)
    }

    let def = BACK_BOMB_DEFINITIONS[id]
    try {
        level.createExplosion(entity.x, entity.y, entity.z)
            .strength(def.strength)
            .causesFire(false)
            .exploder(entity)
            .explosionMode(def.mode)
            .explode()
        return true
    } catch (e) {
        console.log('[自爆背包] 归属爆炸失败 ' + id + ': ' + e)
        return false
    }
}

// 清空炸弹实际所在的槽位，避免旧实现固定清 0 号槽误删其它饰品。
function clearBackBombSlot(entity, slot) {
    let handler = getCuriosHandler(entity, 'back')
    if (!handler) return
    handler.getStacks().setStackInSlot(slot, ItemStack.EMPTY)
}

// 实体死亡事件
EntityEvents.death(event => {
    const server = event.getServer();
    const entity = event.getEntity();
    const attacker = event.getSource().getPlayer();

    // --- 自爆背包逻辑 ---
    // 只在确实佩戴炸弹时触发；实体生成成功后才消耗，失败则保留物品走正常死亡掉落。
    let backBomb = findBackBombSlot(entity)
    if (backBomb != null) {
        if (spawnOwnedBackBomb(entity, backBomb.id)) {
            clearBackBombSlot(entity, backBomb.slot)
        }
    }
    
    // --- 攻击者触发逻辑 ---
    if (!attacker) return;

    // 赌徒骰子：击杀时随机减少冷却中饰品/主副手 当前剩余冷却的 0%~25%
    // 暴击率与幸运值绑定（幸运25=100%暴击），暴击使减少百分比×2
    // 有趣的设定：摇出 0% 时依旧会暴击 → 会出现「暴击 0%」
    // 骰子自身有 5 秒触发冷却，冷却期间击杀不生效
    // 冷却读取/恢复使用 global.getItemCooldownInfo / global.restoreCooldownByRemaining（startup_scripts/Utils.js 注册，按当前剩余折算）
    if (hasCurios(attacker, "rainbow:dice") && !attacker.cooldowns.isOnCooldown("rainbow:dice")) {
        try {
            // 收集主副手 + Curios 饰品栏中处于冷却的物品（按物品ID去重）
            let cooled = [];
            let seen = {};
            let collect = function (stack) {
                try {
                    if (!stack || stack.isEmpty()) return;
                    let id = String(stack.getId());
                    if (seen[id]) return;
                    seen[id] = true;
                    let info = global.getItemCooldownInfo ? global.getItemCooldownInfo(attacker, stack) : null;
                    if (info && info.remaining > 0) cooled.push(stack);
                } catch (ignored) {}
            };
            collect(attacker.getItemInHand("main_hand"));
            collect(attacker.getItemInHand("off_hand"));
            listCuriosStack(attacker).forEach(function (stack) { collect(stack); });

            // 没有任何冷却中的物品时不触发、不进入冷却（避免空反馈和浪费触发）
            if (cooled.length > 0) {
                // 触发成功，进入 5 秒自身冷却
                attacker.cooldowns.addCooldown("rainbow:dice", SecoundToTick(5));
                // 掷骰：随机减少百分比 0%~25%
                let pct = Math.random() * 0.25;
                // 暴击判定：幸运值/25（幸运≥25必定暴击，幸运<0不暴击）
                let luckAttr = attacker.getAttribute("minecraft:generic.luck");
                let lucky = luckAttr ? luckAttr.getValue() : 0;
                let crit = lucky >= 0 && randomBool(lucky / 25.0);
                // 暴击使减少百分比×2（0% 暴击后数值依然是 0%，但会显示「暴击 0%」）
                let effPct = crit ? pct * 2 : pct;

                if (effPct > 0) {
                    cooled.forEach(function (stack) {
                        if (global.restoreCooldownByRemaining) global.restoreCooldownByRemaining(attacker, stack, effPct);
                    });
                }

                // 反馈：原版经验音效（暴击高音调）+ 文本粒子（暴击显示"暴击"前缀，未暴击只显示百分比）
                let pctText = Math.round(effPct * 100) + "%";
                let msg = crit ? "暴击 -" + pctText : "-" + pctText;
                server.runCommandSilent(`/playsound minecraft:entity.experience_orb.pickup player @a ${attacker.x} ${attacker.y} ${attacker.z} 1 ${crit ? 1.5 : 1.0}`);
                global.sendParticleTextInFront(attacker, msg, crit ? 0xFFAA00 : 0x55FFFF);
            }
        } catch (e) {
            console.log("[赌徒骰子] 触发出错: " + e);
        }
    }
})
