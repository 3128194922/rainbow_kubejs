// priority: 900
// ==========================================
// 🩸 血肉科技饰品（Clanging Howl 联动）
// 血肉猎手勋章 / 天外钢护符 / 电锯齿坠饰 / 深燃火种 / 过载核心 / 血肉诱饵
// 本文件负责物品注册、被动与击杀叠层；两个主动技能在
// server_scripts/clanginghowl_curios/main.js 注册到技能轮盘。
// 依赖：clanginghowl 的 techno_flesh 实体标签、cosmic_irradiation /
// sawing_up_health / deep_burn / overdrive / weakened_defense / attraction 状态效果。
// ==========================================

const CH_FLESH_HUNTER_MEDAL_ID = 'rainbow:flesh_hunter_medal'
const CH_STEEL_CHARM_ID = 'rainbow:extraterrestrial_steel_charm'
const CH_CHAINSAW_PENDANT_ID = 'rainbow:chainsaw_tooth_pendant'
const CH_DEEP_BURN_EMBER_ID = 'rainbow:deep_burn_ember'
const CH_OVERLOAD_CORE_ID = 'rainbow:overload_core'
const CH_FLESH_LURE_ID = 'rainbow:flesh_lure'

// 图标来自 MC-items-16x-01a27376（16×16）；素材名与物品 id 不同时按物品 id 落盘：
// starsteel_charm→extraterrestrial_steel_charm、sawtooth_pendant→chainsaw_tooth_pendant、
// deepfire_ember→deep_burn_ember、flesh_bait→flesh_lure。
const CH_FLESH_HUNTER_MEDAL_TEXTURE = 'rainbow:item/flesh_hunter_medal'
const CH_STEEL_CHARM_TEXTURE = 'rainbow:item/extraterrestrial_steel_charm'
const CH_CHAINSAW_PENDANT_TEXTURE = 'rainbow:item/chainsaw_tooth_pendant'
const CH_DEEP_BURN_EMBER_TEXTURE = 'rainbow:item/deep_burn_ember'
const CH_OVERLOAD_CORE_TEXTURE = 'rainbow:item/overload_core'
const CH_FLESH_LURE_TEXTURE = 'rainbow:item/flesh_lure'

// clanginghowl:techno_flesh 标签的静态兜底名单；标签 API 不可用时仍能识别血肉生物。
const CH_TECHNO_FLESH_IDS = {
    'clanginghowl:heart_of_decay': true,
    'clanginghowl:extraterrestrial_reaper': true,
    'clanginghowl:flesh_maiden': true,
    'clanginghowl:hematoma': true,
    'clanginghowl:blood_spreader': true,
    'clanginghowl:bloody_copy': true,
    'clanginghowl:prowler': true,
    'clanginghowl:carcass': true
}

// 血肉猎手勋章：击杀叠层，每层对血肉生物 +2% 伤害，30 秒无击杀后每 30 秒掉 1 层。
const CH_HUNTER_STACK_KEY = 'FleshHunterStacks'
const CH_HUNTER_LAST_KEY = 'FleshHunterLastTick'
const CH_HUNTER_MAX_STACKS = 10
const CH_HUNTER_DAMAGE_PER_STACK = 0.02
const CH_HUNTER_DECAY_TICKS = 600
const CH_HUNTER_CHECK_INTERVAL = 20

// 天外钢护符：近战命中施加宇宙辐射 400 tick，对血肉生物额外 +4 伤害。
const CH_STEEL_BONUS_DAMAGE = 4.0
const CH_STEEL_EFFECT_TICKS = 400
const CH_COSMIC_EFFECT = 'clanginghowl:cosmic_irradiation'

// 电锯齿坠饰：暴击叠加锯血效果，最高 IV 级（amplifier 4），持续 500 tick。
const CH_SAWING_EFFECT = 'clanginghowl:sawing_up_health'
const CH_SAWING_TICKS = 500
const CH_SAWING_MAX_AMPLIFIER = 4

// 深燃火种：近战命中施加深燃，并点燃 4 秒，配合深燃的火焰伤害 +60% 结算。
const CH_DEEP_BURN_EFFECT = 'clanginghowl:deep_burn'
const CH_DEEP_BURN_TICKS = 200
const CH_DEEP_BURN_FIRE_SECONDS = 4

// 血肉科技标签懒加载：标签在数据包加载后才可用，不能在脚本加载阶段创建。
function chTechnoFleshTag() {
    try {
        if (global.__chTechnoFleshTag == null) {
            global.__chTechnoFleshTag = TagKey.create(
                Registries.ENTITY_TYPE,
                new ResourceLocation('clanginghowl', 'techno_flesh')
            )
        }
        return global.__chTechnoFleshTag
    } catch (e) {
        console.log('[血肉饰品] 创建 techno_flesh 标签失败: ' + e)
        return null
    }
}

// 判断实体是否属于血肉生物：先查静态名单，再回退标签。
function chIsTechnoFlesh(entity) {
    try {
        if (entity == null) return false
        let type = entity.getType()
        if (type == null) return false

        let typeId = String(type)
        if (CH_TECHNO_FLESH_IDS[typeId] === true) return true

        let tag = chTechnoFleshTag()
        if (tag == null) return false

        if (typeof type.is === 'function') {
            try {
                if (type.is(tag)) return true
            } catch (ignored) { }
        }

        let tagSet = ForgeRegistries.ENTITY_TYPES.tags().getTag(tag)
        if (tagSet == null) return false
        let iterator = tagSet.iterator()
        while (iterator.hasNext()) {
            if (String(iterator.next()) === typeId) return true
        }
        return false
    } catch (e) {
        console.log('[血肉饰品] 判定血肉生物失败: ' + e)
        return false
    }
}

// 只认攻击者本人的近战直击；抛射物与持续伤害不触发附魔类效果。
function chIsMeleeFromAttacker(source, attacker) {
    try {
        if (source == null || attacker == null) return false
        let direct = null
        try {
            direct = source.getImmediate()
        } catch (e) {
            direct = null
        }
        if (direct == null) {
            try {
                direct = source.getDirectEntity()
            } catch (e) {
                direct = null
            }
        }
        if (direct == null) return false
        return direct.getId() == attacker.getId()
    } catch (e) {
        return false
    }
}

// 流派系统会把一次命中拆成多段派生伤害；派生段不再重复吃本模块的固定加伤。
function chIsDerivedDamage(victim, source) {
    try {
        if (typeof rebalanceActiveHit !== 'function') return false
        return rebalanceActiveHit(victim, source) != null
    } catch (e) {
        return false
    }
}

// 叠加锯血：首次 amplifier 0，之后逐级 +1，封顶 4；重复命中刷新持续时间。
function chApplySawing(target) {
    try {
        if (target == null || !target.isLiving() || !target.isAlive()) return
        let amplifier = 0
        let current = null
        try {
            current = target.getEffect(CH_SAWING_EFFECT)
        } catch (e) {
            current = null
        }
        if (current != null) {
            let next = current.getAmplifier() + 1
            amplifier = next > CH_SAWING_MAX_AMPLIFIER ? CH_SAWING_MAX_AMPLIFIER : next
        }
        target.potionEffects.add(CH_SAWING_EFFECT, CH_SAWING_TICKS, amplifier, false, false)
    } catch (e) {
        console.log('[电锯齿坠饰] 施加锯血失败: ' + e)
    }
}

// 血肉猎手勋章层数衰减：每 20 tick 检查一次，超过 30 秒未击杀掉 1 层并重置计时。
function chHunterMedalTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (stack == null) return
        if (!everyTicks(player, CH_HUNTER_CHECK_INTERVAL)) return

        let nbt = stack.getOrCreateTag()
        let stacks = nbt.getInt(CH_HUNTER_STACK_KEY)
        if (stacks <= 0) return

        let now = player.level.getTime()
        let last = nbt.getLong(CH_HUNTER_LAST_KEY)
        if (now - last < CH_HUNTER_DECAY_TICKS) return

        nbt.putInt(CH_HUNTER_STACK_KEY, stacks - 1)
        nbt.putLong(CH_HUNTER_LAST_KEY, now)
    } catch (e) {
        console.log('[血肉猎手勋章] 层数衰减失败: ' + e)
    }
}

// 同 ID 饰品不允许重复佩戴，沿用项目现有 canEquip 约定。
function chCurioCanEquip(slotContext, stack) {
    try {
        let entity = slotContext.entity()
        if (entity == null || !entity.isPlayer()) return false
        return !hasCurios(entity, String(stack.id))
    } catch (e) {
        console.log('[血肉饰品] 检查佩戴条件失败: ' + e)
        return false
    }
}

// 击杀血肉生物叠层：一次死亡事件只构建一次饰品索引。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDeathEvent', event => {
    try {
        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        if (!chIsTechnoFlesh(victim)) return

        let player = null
        try {
            player = event.getSource().getPlayer()
        } catch (e) {
            player = null
        }
        if (player == null || !player.isPlayer()) return

        let index = buildCurioIndex(player)
        let medal = index[CH_FLESH_HUNTER_MEDAL_ID]
        if (medal == null) return

        let nbt = medal.getOrCreateTag()
        let stacks = nbt.getInt(CH_HUNTER_STACK_KEY)
        if (stacks < CH_HUNTER_MAX_STACKS) {
            nbt.putInt(CH_HUNTER_STACK_KEY, stacks + 1)
        }
        nbt.putLong(CH_HUNTER_LAST_KEY, player.level.getTime())
    } catch (e) {
        console.log('[血肉猎手勋章] 击杀叠层失败: ' + e)
    }
})

// 近战增伤与附魔：血肉猎手勋章 / 天外钢护符 / 深燃火种共用一次饰品索引。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    try {
        if (event.isCanceled()) return
        let amount = event.getAmount()
        if (!(amount > 0)) return

        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return

        let source = event.getSource()
        if (source == null) return
        let attacker = null
        try {
            attacker = source.getActual()
        } catch (e) {
            attacker = null
        }
        if (attacker == null || !attacker.isPlayer()) return
        if (attacker.getId() == victim.getId()) return

        let index = buildCurioIndex(attacker)
        let isTechnoFlesh = chIsTechnoFlesh(victim)
        let isMelee = chIsMeleeFromAttacker(source, attacker)
        let bonus = 0
        let changed = false
        // 派生伤害（神圣十字架等）已按根命中预算结算，不再叠加固定加伤。
        let isDerived = chIsDerivedDamage(victim, source)

        // 血肉猎手勋章：按当前层数乘算，仅对血肉生物生效。
        let medal = index[CH_FLESH_HUNTER_MEDAL_ID]
        if (!isDerived && medal != null && isTechnoFlesh) {
            let stacks = medal.getOrCreateTag().getInt(CH_HUNTER_STACK_KEY)
            if (stacks > 0) {
                amount = amount * (1.0 + stacks * CH_HUNTER_DAMAGE_PER_STACK)
                changed = true
            }
        }

        // 天外钢护符：近战施加宇宙辐射，血肉生物额外 +4。
        if (!isDerived && index[CH_STEEL_CHARM_ID] != null && isMelee) {
            victim.potionEffects.add(CH_COSMIC_EFFECT, CH_STEEL_EFFECT_TICKS, 0, false, false)
            if (isTechnoFlesh) bonus += CH_STEEL_BONUS_DAMAGE
        }

        // 深燃火种：近战施加深燃并点燃，后续火焰伤害由 clanginghowl 自身放大 60%。
        if (!isDerived && index[CH_DEEP_BURN_EMBER_ID] != null && isMelee) {
            victim.potionEffects.add(CH_DEEP_BURN_EFFECT, CH_DEEP_BURN_TICKS, 0, false, false)
            if (!victim.isOnFire()) {
                victim.setSecondsOnFire(CH_DEEP_BURN_FIRE_SECONDS)
            }
        }

        if (bonus > 0) {
            amount = amount + bonus
            changed = true
        }
        if (changed) event.setAmount(amount)
    } catch (e) {
        console.log('[血肉饰品] 受伤结算失败: ' + e)
    }
})

// 电锯齿坠饰：原版暴击（含 Apothic 放行的 ALLOW 结果）叠加锯血。
ForgeEvents.onEvent('net.minecraftforge.event.entity.player.CriticalHitEvent', event => {
    try {
        if (!event.isVanillaCritical() && String(event.getResult()) != 'ALLOW') return

        let player = event.getEntity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let target = event.getTarget()
        if (target == null || !target.isLiving()) return

        let index = buildCurioIndex(player)
        if (index[CH_CHAINSAW_PENDANT_ID] == null) return

        chApplySawing(target)
    } catch (e) {
        console.log('[电锯齿坠饰] 暴击结算失败: ' + e)
    }
})

StartupEvents.registry('item', event => {
    event.create(CH_FLESH_HUNTER_MEDAL_ID)
        .displayName('血肉猎手勋章')
        .texture(CH_FLESH_HUNTER_MEDAL_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
                .curioTick(chHunterMedalTick)
        )

    event.create(CH_STEEL_CHARM_ID)
        .displayName('天外钢护符')
        .texture(CH_STEEL_CHARM_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
        )

    event.create(CH_CHAINSAW_PENDANT_ID)
        .displayName('电锯齿坠饰')
        .texture(CH_CHAINSAW_PENDANT_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
        )

    event.create(CH_DEEP_BURN_EMBER_ID)
        .displayName('深燃火种')
        .texture(CH_DEEP_BURN_EMBER_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
        )

    event.create(CH_OVERLOAD_CORE_ID)
        .displayName('过载核心')
        .texture(CH_OVERLOAD_CORE_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
        )

    event.create(CH_FLESH_LURE_ID)
        .displayName('血肉诱饵')
        .texture(CH_FLESH_LURE_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                .canUnequip(canUnequipNotOnCooldown)
                .canEquip(chCurioCanEquip)
        )
})
