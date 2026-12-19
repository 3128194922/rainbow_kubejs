// priority: -100
// ==========================================
// 🧭 冒险饰品：基于 RunicLib 药水效果的服务端逻辑
// 物品注册在 startup_scripts/adventure_curios/main.js。
// ==========================================

const ADV_TIDEWALKER_ID = 'rainbow:tidewalker'
const ADV_LAVA_WALKER_EMBLEM_ID = 'rainbow:lava_walker_emblem'
const ADV_WITCH_HUNTERS_LENS_ID = 'rainbow:witch_hunters_lens'
const ADV_HOMEWARD_COMPASS_ID = 'rainbow:homeward_compass'
const ADV_STASIS_HOURGLASS_ID = 'rainbow:stasis_hourglass'
const ADV_HASTE_HOURGLASS_ID = 'rainbow:haste_hourglass'
const ADV_EMBER_HEART_ID = 'rainbow:ember_heart'
const ADV_BLOODLETTING_FANG_ID = 'rainbow:bloodletting_fang'
const ADV_VIPER_FANG_ID = 'rainbow:viper_fang'
const ADV_SPLEEN_SPIKE_ID = 'rainbow:spleen_spike'
const ADV_VENGEANCE_CROWN_ID = 'rainbow:vengeance_crown'

const ADV_EFFECT_WATER_WALKING = 'runiclib:water_walking'
const ADV_EFFECT_LAVA_WALKING = 'runiclib:lava_walking'
const ADV_EFFECT_BRIMSTONE_VISION = 'runiclib:brimstone_vision'
const ADV_EFFECT_PERCEPTION = 'runiclib:perception'
const ADV_EFFECT_TRAVERSAL = 'runiclib:traversal'
const ADV_EFFECT_CHRONOS = 'runiclib:chronos'
const ADV_EFFECT_TEMPUS = 'runiclib:tempus'
const ADV_EFFECT_PYROMANIAC = 'runiclib:pyromaniac'
const ADV_EFFECT_BLEEDING = 'runiclib:bleeding'
const ADV_EFFECT_VENOM = 'runiclib:venom'
const ADV_EFFECT_SHATTERSPLEEN = 'runiclib:shatterspleen'
const ADV_EFFECT_RETALIATION = 'runiclib:retaliation'
const ADV_EFFECT_BURNING_THORNS = 'runiclib:burning_thorns'

const ADV_KEYS = {
    EMBER_READY: 'AdvCurioEmberReadyAt',
    SPLEEN_READY: 'AdvCurioSpleenReadyAt',
    VENGEANCE_READY: 'AdvCurioVengeanceReadyAt'
}

const ADV_COOLDOWN = {
    HOMEWARD_COMPASS: 1200,
    STASIS_HOURGLASS: 600,
    HASTE_HOURGLASS: 400
}

function advNow(player) {
    try {
        return Number(player.level.getTime())
    } catch (e) {
        return 0
    }
}

function advStatus(player, message) {
    if (player == null) return
    try {
        if (typeof global.curioStatus === 'function') {
            global.curioStatus(player, message)
            return
        }
    } catch (e) {
        console.log('[冒险饰品] 状态栏提示失败: ' + e)
    }
    try {
        player.setStatusMessage(message)
    } catch (e) {
        // 忽略状态栏不可用
    }
}

function advGetEffect(effectId) {
    try {
        let sep = effectId.indexOf(':')
        let namespace = sep >= 0 ? effectId.substring(0, sep) : 'minecraft'
        let path = sep >= 0 ? effectId.substring(sep + 1) : effectId
        return ForgeRegistries.MOB_EFFECTS.getValue(new ResourceLocation(namespace, path))
    } catch (e) {
        console.log('[冒险饰品] 解析药水效果失败 ' + effectId + ': ' + e)
        return null
    }
}

// KubeJS 的字符串 ID 查找在不同效果来源下不稳定，统一解析为 MobEffect 对象后施加。
function advGiveEffect(entity, effectId, ticks, amplifier) {
    if (entity == null || ticks <= 0) return false
    let effect = advGetEffect(effectId)
    if (effect == null) {
        console.log('[冒险饰品] 未找到药水效果: ' + effectId)
        return false
    }
    try {
        entity.potionEffects.add(effect, ticks, amplifier, false, false)
        return true
    } catch (e) {
        console.log('[冒险饰品] 施加药水效果失败 ' + effectId + ': ' + e)
        return false
    }
}

function advHasEffectCategory(player, category) {
    if (player == null) return false
    try {
        let effects = player.getActiveEffects()
        for (let instance of effects) {
            if (instance == null) continue
            let effect = instance.getEffect()
            if (effect != null && effect.getCategory() == category) return true
        }
    } catch (e) {
        console.log('[冒险饰品] 读取当前药水效果失败: ' + e)
    }
    return false
}

function advPlaySound(player, soundId, volume, pitch) {
    try {
        player.level.playSound(null, player.getX(), player.getY(), player.getZ(), soundId, 'players', volume, pitch)
    } catch (e) {
        // 音效失败不影响饰品逻辑
    }
}

// ==========================================
// 被动 / 周期效果
// ==========================================

function advTickTidewalker(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || player.level == null || player.level.isClientSide()) return
    if (player.age % 10 !== 0) return
    advGiveEffect(player, ADV_EFFECT_WATER_WALKING, 30, 0)
}

function advTickLavaWalkerEmblem(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || player.level == null || player.level.isClientSide()) return
    if (player.age % 10 !== 0) return
    advGiveEffect(player, ADV_EFFECT_LAVA_WALKING, 30, 0)
    if (player.isInLava()) {
        advGiveEffect(player, ADV_EFFECT_BRIMSTONE_VISION, 60, 0)
    }
}

function advTickWitchHuntersLens(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || player.level == null || player.level.isClientSide()) return
    if (player.age % 200 !== 0) return
    advGiveEffect(player, ADV_EFFECT_PERCEPTION, 60, 0)
}

function advTickEmberHeart(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || player.level == null || player.level.isClientSide()) return
    if (player.age % 5 !== 0) return
    if (!player.isOnFire() && !player.isInLava()) return
    if (player.hasEffect(ADV_EFFECT_PYROMANIAC)) return

    let now = advNow(player)
    let data = player.persistentData
    if (now < data.getLong(ADV_KEYS.EMBER_READY)) return
    if (advGiveEffect(player, ADV_EFFECT_PYROMANIAC, 100, 0)) {
        data.putLong(ADV_KEYS.EMBER_READY, now + 240)
        advStatus(player, '§6[余烬之心] 浴火态势展开：5 秒内免疫火焰伤害')
    }
}

// ==========================================
// 受击 / 攻击触发
// ==========================================

function advHandleAttackCurios(attacker, victim) {
    if (attacker == null || victim == null) return
    if (attacker.level == null || attacker.level.isClientSide()) return
    if (!attacker.isPlayer() || !attacker.isAlive()) return
    if (victim.level == null || victim.level.isClientSide()) return
    if (victim.getId() === attacker.getId()) return
    if (!victim.isLiving() || !victim.isAlive()) return
    if (!isEnemy(attacker, victim)) return

    if (hasCurios(attacker, ADV_BLOODLETTING_FANG_ID) && !victim.hasEffect(ADV_EFFECT_BLEEDING)) {
        advGiveEffect(victim, ADV_EFFECT_BLEEDING, 80, 0)
    }

    if (hasCurios(attacker, ADV_VIPER_FANG_ID) && !victim.hasEffect(ADV_EFFECT_VENOM)) {
        advGiveEffect(victim, ADV_EFFECT_VENOM, 120, 0)
    }

    if (hasCurios(attacker, ADV_SPLEEN_SPIKE_ID) && !victim.hasEffect(ADV_EFFECT_SHATTERSPLEEN)) {
        let now = advNow(attacker)
        let data = attacker.persistentData
        if (now >= data.getLong(ADV_KEYS.SPLEEN_READY)) {
            if (advGiveEffect(victim, ADV_EFFECT_SHATTERSPLEEN, 60, 0)) {
                data.putLong(ADV_KEYS.SPLEEN_READY, now + 300)
                advStatus(attacker, '§d[裂脾钉] 目标陷入易伤：3 秒内受到伤害 +50%')
            }
        }
    }
}

function advHandleVengeanceCrown(victim, attacker) {
    if (victim == null || attacker == null) return
    if (!victim.isPlayer() || victim.level == null || victim.level.isClientSide()) return
    if (attacker.getId() === victim.getId()) return
    if (!attacker.isLiving()) return
    if (!hasCurios(victim, ADV_VENGEANCE_CROWN_ID)) return

    let now = advNow(victim)
    let data = victim.persistentData
    if (now < data.getLong(ADV_KEYS.VENGEANCE_READY)) return

    let retaliationOk = advGiveEffect(victim, ADV_EFFECT_RETALIATION, 80, 0)
    let thornsOk = advGiveEffect(victim, ADV_EFFECT_BURNING_THORNS, 80, 0)
    if (!retaliationOk && !thornsOk) return
    data.putLong(ADV_KEYS.VENGEANCE_READY, now + 200)
    advStatus(victim, '§c[复仇棘冠] 复仇态势展开：4 秒内再次受击将反伤并点燃攻击者')
}

global.adventureCuriosOnHurt = function (event) {
    try {
        if (event == null) return
        let victim = event.entity
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        let source = event.source
        if (source == null) return

        let attacker = null
        try {
            attacker = source.actual
        } catch (e) {
            attacker = null
        }
        if (attacker == null) {
            try {
                attacker = source.getEntity()
            } catch (e) {
                attacker = null
            }
        }

        advHandleAttackCurios(attacker, victim)
        advHandleVengeanceCrown(victim, attacker)
    } catch (e) {
        console.log('[冒险饰品] 处理受伤事件失败: ' + e)
    }
}

EntityEvents.hurt(event => {
    global.adventureCuriosOnHurt(event)
})

// ==========================================
// 主动技能（技能轮盘）
// ==========================================

registerSkill(ADV_HOMEWARD_COMPASS_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null || player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(ADV_HOMEWARD_COMPASS_ID)) return
        if (!advGiveEffect(player, ADV_EFFECT_TRAVERSAL, 1, 0)) {
            advStatus(player, '§c[归乡罗盘] 无法读取传送效果')
            return
        }
        player.cooldowns.addCooldown(ADV_HOMEWARD_COMPASS_ID, ADV_COOLDOWN.HOMEWARD_COMPASS)
        advStatus(player, '§d[归乡罗盘] 已指向重生点')
    } catch (e) {
        console.log('[归乡罗盘] 主动技能执行失败: ' + e)
    }
})

registerSkill(ADV_STASIS_HOURGLASS_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null || player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(ADV_STASIS_HOURGLASS_ID)) return
        if (advHasEffectCategory(player, MobEffectCategory.HARMFUL)) {
            advStatus(player, '§c[时滞沙漏] 身上存在负面效果，无法时滞')
            return
        }
        if (!advHasEffectCategory(player, MobEffectCategory.BENEFICIAL)) {
            advStatus(player, '§7[时滞沙漏] 当前没有可延长的增益效果')
            return
        }
        if (!advGiveEffect(player, ADV_EFFECT_CHRONOS, 100, 0)) {
            advStatus(player, '§c[时滞沙漏] 无法读取时滞效果')
            return
        }
        player.cooldowns.addCooldown(ADV_STASIS_HOURGLASS_ID, ADV_COOLDOWN.STASIS_HOURGLASS)
        advStatus(player, '§b[时滞沙漏] 时间滞缓：5 秒内其它药水效果不再流逝')
        advPlaySound(player, 'minecraft:block.amethyst_block.chime', 0.8, 1.2)
    } catch (e) {
        console.log('[时滞沙漏] 主动技能执行失败: ' + e)
    }
})

registerSkill(ADV_HASTE_HOURGLASS_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null || player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(ADV_HASTE_HOURGLASS_ID)) return
        if (!advHasEffectCategory(player, MobEffectCategory.HARMFUL)) {
            advStatus(player, '§7[疾时沙漏] 当前没有可加速消耗的负面效果')
            return
        }
        if (!advGiveEffect(player, ADV_EFFECT_TEMPUS, 60, 0)) {
            advStatus(player, '§c[疾时沙漏] 无法读取加速效果')
            return
        }
        player.cooldowns.addCooldown(ADV_HASTE_HOURGLASS_ID, ADV_COOLDOWN.HASTE_HOURGLASS)
        advStatus(player, '§b[疾时沙漏] 时间加速：3 秒内其它药水效果加速消耗')
        advPlaySound(player, 'minecraft:block.amethyst_block.chime', 0.8, 1.5)
    } catch (e) {
        console.log('[疾时沙漏] 主动技能执行失败: ' + e)
    }
})

global.AdventureCurios = {
    'rainbow:tidewalker': advTickTidewalker,
    'rainbow:lava_walker_emblem': advTickLavaWalkerEmblem,
    'rainbow:witch_hunters_lens': advTickWitchHuntersLens,
    'rainbow:ember_heart': advTickEmberHeart
}
