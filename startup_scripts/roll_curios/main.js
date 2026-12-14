// priority: 500
// ==========================================
// 🌀 翻滚饰品（CombatRoll + ExtremeEvasion）
// 惯性核心   rainbow:inertia_core    翻滚后首次攻击附带按翻滚距离换算的额外伤害
// 借风符     rainbow:borrowed_wind   主动技能：消耗饥饿换 1 次翻滚充能（客户端回补）
// 逆鳞坠     rainbow:retort_pendant  极限闪避成功后削弱攻击者
// 窥隙棱镜   rainbow:rift_prism      极限闪避/盾反后给目标挂 TheBuff「破绽」，佩戴者对其伤害 +25%
// 踏影靴     rainbow:shade_tread     连续翻滚叠 combatroll:distance
//
// 机制边界：CombatRoll 的「是否翻滚中 / 剩余充能 / 冷却进度」全部在客户端 RollManager，
// 服务端只能拿到 CombatRollEvent（含 rollDuration）与 4 个属性。因此：
//   - 所有「翻滚期间」效果都用「事件开窗 + tick/时间戳倒计时」实现；
//   - 借风符回补充能必须由客户端反射写 availableRolls（与风之翼同一套做法）。
// Forge 事件监听只能写在 startup 脚本。
// ==========================================

const INERTIA_CORE_ID = 'rainbow:inertia_core'
const BORROWED_WIND_ID = 'rainbow:borrowed_wind'
const RETORT_PENDANT_ID = 'rainbow:retort_pendant'
const RIFT_PRISM_ID = 'rainbow:rift_prism'
const SHADE_TREAD_ID = 'rainbow:shade_tread'

// 惯性核心：翻滚后 40 tick 内首次命中有效，额外伤害 = 2 + (距离 - 3) × 0.75，上限 10。
const INERTIA_WINDOW_TICKS = 40
const INERTIA_BASE_BONUS = 2
const INERTIA_DISTANCE_SCALE = 0.75
const INERTIA_BONUS_CAP = 10
const INERTIA_READY_KEY = 'RollCurioInertiaReady'
const INERTIA_UNTIL_KEY = 'RollCurioInertiaUntil'
const INERTIA_BONUS_KEY = 'RollCurioInertiaBonus'

// 踏影靴：8 秒内连续翻滚叠层，最多 3 层，每层 combatroll:distance +0.5；4 秒不翻滚整层清空。
const SHADE_CHAIN_WINDOW_TICKS = 160
const SHADE_EXPIRE_TICKS = 80
const SHADE_STACK_MAX = 3
const SHADE_STACK_BONUS = 0.5
const SHADE_TICK_INTERVAL = 10
const SHADE_STACK_KEY = 'RollCurioShadeStacks'
const SHADE_LAST_ROLL_KEY = 'RollCurioShadeLastRoll'
// 同一次翻滚可能被重复 publish；同 tick 的重复事件不再叠层。
const SHADE_LAST_EVENT_TICK_KEY = 'RollCurioShadeLastEventTick'
const SHADE_DISTANCE_UUID = UUID.fromString('3c7a1d84-52b6-4e0f-9d17-6a8b4c2e5f31')

// 窥隙棱镜：破绽持续 5 秒，佩戴者对被标记目标的伤害 +25%。
const RIFT_OPENING_ID = 'rainbow:rift_opening'
const RIFT_OPENING_TICKS = 100
const RIFT_OPENING_AMP = 1.25

// 逆鳞坠：削弱攻击者 3 秒（虚弱 II + 缓慢 I）。
const RETORT_DEBUFF_TICKS = 60

// 图标来自 MC-items-16x-01a27376（16×16，0 FAIL）；素材名与物品 id 不同，
// 已按 Pitfalls #70 落盘为物品 id 同名 PNG：borrowed_wind_talisman→borrowed_wind、
// reverse_scale_pendant→retort_pendant、shadowstep_boots→shade_tread。
const INERTIA_CORE_TEXTURE = 'rainbow:item/inertia_core'
const BORROWED_WIND_TEXTURE = 'rainbow:item/borrowed_wind'
const RETORT_PENDANT_TEXTURE = 'rainbow:item/retort_pendant'
const RIFT_PRISM_TEXTURE = 'rainbow:item/rift_prism'
const SHADE_TREAD_TEXTURE = 'rainbow:item/shade_tread'

// ==========================================
// TheBuff：破绽（只作为状态容器 + HUD，增伤在 LivingHurtEvent 里结算）
// ==========================================
StartupEvents.registry('thebuff:buff', event => {
    // 显式写命名空间：KubeJS 注册表默认命名空间是 kubejs。
    event.create(RIFT_OPENING_ID)
        .name('破绽')
        .color('#C8A2FF')
        .category('harmful')
        .maxLevel(1)
        .applyImmediately(false)
        .showInHud(true)
})

// ==========================================
// 属性工具：临时修饰符（combatroll:distance 只在 Forge 注册表路径可靠）
// ==========================================
function rollCurioGetAttribute(player, attributeId) {
    try {
        let registered = ForgeRegistries.ATTRIBUTES.getValue(new ResourceLocation(attributeId))
        if (registered != null) {
            // minecraftEntity 是 KubeJS 注入的原版实体句柄；缺失时直接走字符串回退，不当作错误。
            let mc = player.minecraftEntity
            if (mc != null) {
                let attribute = mc.getAttribute(registered)
                if (attribute != null) return attribute
            }
        }
    } catch (e) {
        console.log('[翻滚饰品] 获取属性失败 ' + attributeId + ': ' + e)
    }
    // 回退 KubeJS 字符串包装，兼容注册表路径不可用的环境。
    try {
        return player.getAttribute(attributeId)
    } catch (e) {
        console.log('[翻滚饰品] 回退获取属性失败 ' + attributeId + ': ' + e)
        return null
    }
}

function rollCurioSetDistanceModifier(player, uuid, name, amount, active) {
    try {
        let attribute = rollCurioGetAttribute(player, 'combatroll:distance')
        if (attribute == null) return

        let existing = attribute.getModifier(uuid)
        if (!active) {
            if (existing != null) attribute.removeModifier(uuid)
            return
        }
        if (existing == null) {
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, AttributeModifierOperation.ADDITION))
            return
        }
        if (Math.abs(existing.getAmount() - amount) > 1.0e-6) {
            attribute.removeModifier(uuid)
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, AttributeModifierOperation.ADDITION))
        }
    } catch (e) {
        console.log('[翻滚饰品] 更新翻滚距离失败: ' + e)
    }
}

// 有效翻滚距离；CombatRoll 未加载或读取失败时回退基础值 3。
function rollCurioGetRollDistance(player) {
    try {
        if (typeof global.combatRollGetDistance === 'function') {
            let distance = global.combatRollGetDistance(player)
            if (distance != null && distance > 0) return distance
        }
    } catch (e) {
        console.log('[翻滚饰品] 读取翻滚距离失败: ' + e)
    }
    return 3
}

// 本文件 priority 500，早于 Utils_Curios.js（默认 0）加载，直接引用会 ReferenceError；
// 统一走运行时延迟解析，卸下时才真正调用。
function rollCurioCanUnequip(slotContext, stack) {
    if (typeof canUnequipNotOnCooldown === 'function') {
        return canUnequipNotOnCooldown(slotContext, stack)
    }
    return true
}

// 饰品查询：优先复用 ForgeEvents/context.js 的每 tick 索引，缺失时回退 hasCurios。
// LivingHurtEvent 触发频率高，逐次全量扫描 Curios 会放大服务端开销。
function rollCurioHas(player, itemId) {
    try {
        if (typeof getForgeCurioIndex === 'function') {
            let index = getForgeCurioIndex(player)
            return index != null && index[itemId] != null
        }
    } catch (e) {
        console.log('[翻滚饰品] 读取饰品索引失败: ' + e)
    }
    return hasCurios(player, itemId)
}

// ==========================================
// 惯性核心：翻滚开窗 + 首次命中追加伤害
// ==========================================
function rollCurioArmInertia(player, now) {
    try {
        let distance = rollCurioGetRollDistance(player)
        let bonus = INERTIA_BASE_BONUS + Math.max(0, distance - 3) * INERTIA_DISTANCE_SCALE
        if (bonus > INERTIA_BONUS_CAP) bonus = INERTIA_BONUS_CAP
        bonus = Math.round(bonus * 10) / 10

        let data = player.persistentData
        data.putBoolean(INERTIA_READY_KEY, true)
        data.putLong(INERTIA_UNTIL_KEY, now + INERTIA_WINDOW_TICKS)
        data.putDouble(INERTIA_BONUS_KEY, bonus)
    } catch (e) {
        console.log('[惯性核心] 翻滚开窗失败: ' + e)
    }
}

function rollCurioConsumeInertia(attacker, now) {
    try {
        let data = attacker.persistentData
        if (!data.getBoolean(INERTIA_READY_KEY)) return 0
        if (data.getLong(INERTIA_UNTIL_KEY) < now) {
            data.putBoolean(INERTIA_READY_KEY, false)
            return 0
        }
        let bonus = data.getDouble(INERTIA_BONUS_KEY)
        data.putBoolean(INERTIA_READY_KEY, false)
        return bonus > 0 ? bonus : 0
    } catch (e) {
        console.log('[惯性核心] 结算额外伤害失败: ' + e)
        return 0
    }
}

// ==========================================
// 踏影靴：连滚叠层
// ==========================================
function rollCurioApplyShadeStacks(player, stacks) {
    if (stacks <= 0) {
        rollCurioSetDistanceModifier(player, SHADE_DISTANCE_UUID, 'shade_tread_roll_distance', 0, false)
        return
    }
    rollCurioSetDistanceModifier(player, SHADE_DISTANCE_UUID, 'shade_tread_roll_distance',
        stacks * SHADE_STACK_BONUS, true)
}

function rollCurioAddShadeStack(player, now) {
    try {
        let data = player.persistentData
        if (data.getLong(SHADE_LAST_EVENT_TICK_KEY) === now) return
        data.putLong(SHADE_LAST_EVENT_TICK_KEY, now)

        let lastRoll = data.getLong(SHADE_LAST_ROLL_KEY)
        let stacks = data.getInt(SHADE_STACK_KEY)
        if (lastRoll <= 0 || now - lastRoll > SHADE_CHAIN_WINDOW_TICKS) stacks = 0
        stacks = stacks + 1
        if (stacks > SHADE_STACK_MAX) stacks = SHADE_STACK_MAX

        data.putInt(SHADE_STACK_KEY, stacks)
        data.putLong(SHADE_LAST_ROLL_KEY, now)
        rollCurioApplyShadeStacks(player, stacks)
    } catch (e) {
        console.log('[踏影靴] 叠层失败: ' + e)
    }
}

function rollCurioShadeTick(slotContext, stack) {
    try {
        let player = slotContext.entity()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!everyTicks(player, SHADE_TICK_INTERVAL)) return

        let data = player.persistentData
        let stacks = data.getInt(SHADE_STACK_KEY)
        if (stacks <= 0) return

        let now = player.level.getTime()
        if (now - data.getLong(SHADE_LAST_ROLL_KEY) > SHADE_EXPIRE_TICKS) {
            data.putInt(SHADE_STACK_KEY, 0)
            rollCurioApplyShadeStacks(player, 0)
            return
        }

        // transient 修饰符不写入存档：重登、跨维度后层数还在但修饰符已丢。
        // 每 10 tick 幂等回填一次，已有同值修饰符时不会重复添加。
        rollCurioApplyShadeStacks(player, stacks)
    } catch (e) {
        console.log('[踏影靴] 层数过期检查失败: ' + e)
    }
}

function rollCurioShadeUnequip(slotContext) {
    try {
        let player = slotContext.entity()
        if (player == null) return
        if (player.persistentData != null) player.persistentData.putInt(SHADE_STACK_KEY, 0)
        rollCurioApplyShadeStacks(player, 0)
    } catch (e) {
        console.log('[踏影靴] 卸下清理失败: ' + e)
    }
}

// ==========================================
// 窥隙棱镜：破绽标记
// ==========================================
function rollCurioMarkOpening(player, target) {
    try {
        if (player == null || target == null) return false
        if (!target.isLiving() || !target.isAlive()) return false
        if (target.getId() == player.getId()) return false

        // 4 参 String 重载无歧义；附着者归属通过 BuffInstance.setSource 补写。
        let applied = TheBuff.apply(target, RIFT_OPENING_ID, RIFT_OPENING_TICKS, 0)
        if (!applied) return false

        let instance = TheBuff.getInstance(target, RIFT_OPENING_ID)
        if (instance != null) {
            instance.setSource(player.getUuid(), player.getDisplayName().getString())
        }
        return true
    } catch (e) {
        console.log('[窥隙棱镜] 标记破绽失败: ' + e)
        return false
    }
}

// 破绽增伤：只放大佩戴者本人造成的伤害，避免队友白嫖。
function rollCurioApplyOpeningBonus(event, victim, attacker) {
    try {
        if (victim == null || attacker == null) return
        if (!attacker.isPlayer()) return
        if (!victim.isLiving()) return
        if (!rollCurioHas(attacker, RIFT_PRISM_ID)) return

        let instance = TheBuff.getInstance(victim, RIFT_OPENING_ID)
        if (instance == null) return

        // BuffInstance 同时暴露方法与属性；不同绑定版本下两者可用性不同，逐个回退。
        let ownerUuid = null
        try { ownerUuid = instance.getSourceUuid() } catch (e) { ownerUuid = null }
        if (ownerUuid == null) {
            try { ownerUuid = instance.sourceUuid } catch (e) { ownerUuid = null }
        }
        if (ownerUuid == null) return
        if (ownerUuid.toString() !== attacker.getUuid().toString()) return

        event.setAmount(event.getAmount() * RIFT_OPENING_AMP)
    } catch (e) {
        console.log('[窥隙棱镜] 破绽增伤失败: ' + e)
    }
}

// ==========================================
// CombatRoll 翻滚事件：惯性核心开窗 + 踏影靴叠层
// ==========================================
ForgeEvents.onEvent('net.combatroll.forge.event.CombatRollEvent', event => {
    try {
        let player = event.getPlayer()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let now = player.level.getTime()

        if (rollCurioHas(player, INERTIA_CORE_ID)) rollCurioArmInertia(player, now)
        if (rollCurioHas(player, SHADE_TREAD_ID)) rollCurioAddShadeStack(player, now)
    } catch (e) {
        console.log('[翻滚饰品] CombatRollEvent 处理失败: ' + e)
    }
})

// ==========================================
// 极限闪避：逆鳞坠削弱攻击者 + 窥隙棱镜标记破绽
// ==========================================
ForgeEvents.onEvent('cc.sighs.extremeevasion.event.ExtremeEvasionTriggeredEvent', event => {
    try {
        let player = event.getPlayer()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return

        let source = event.getDamageSource()
        if (source == null) return

        let attacker = null
        try { attacker = source.getActual() } catch (e) { attacker = null }
        if (attacker == null) {
            try { attacker = source.getEntity() } catch (e) { attacker = null }
        }
        if (attacker == null) return
        if (attacker.getId() == player.getId()) return

        // 逆鳞坠：只削弱敌对活体，玩家之间不互相上负面状态。
        if (rollCurioHas(player, RETORT_PENDANT_ID) && attacker.isLiving() && attacker.isAlive() && !attacker.isPlayer()) {
            attacker.potionEffects.add('minecraft:weakness', RETORT_DEBUFF_TICKS, 1, false, true)
            attacker.potionEffects.add('minecraft:slowness', RETORT_DEBUFF_TICKS, 0, false, true)
        }

        if (rollCurioHas(player, RIFT_PRISM_ID)) rollCurioMarkOpening(player, attacker)
    } catch (e) {
        console.log('[翻滚饰品] 极限闪避处理失败: ' + e)
    }
})

// 盾反成功同样算「看破」，与极限闪避共用破绽标记。
ForgeEvents.onEvent('com.shiledattack.event.ShieldParriedEvent', event => {
    try {
        let player = event.player
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        if (!rollCurioHas(player, RIFT_PRISM_ID)) return

        let attacker = event.attacker
        if (attacker == null) return
        rollCurioMarkOpening(player, attacker)
    } catch (e) {
        console.log('[窥隙棱镜] 盾反标记失败: ' + e)
    }
})

// ==========================================
// 受伤结算：惯性核心额外伤害 + 破绽增伤
// ==========================================
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', event => {
    try {
        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        // 已被其他处理器取消或清零的事件不再叠加（神圣十字架分裂会把原事件置 0）。
        if (event.isCanceled()) return
        if (event.getAmount() <= 0) return

        let source = event.getSource()
        if (source == null) return

        let attacker = null
        try { attacker = source.getActual() } catch (e) { attacker = null }
        if (attacker == null) return
        if (attacker.getId() == victim.getId()) return

        if (attacker.isPlayer() && rollCurioHas(attacker, INERTIA_CORE_ID)) {
            // 只认近战直击：抛射物/持续伤害不消耗翻滚窗口。
            // KubeJS 映射把 DamageSource#getDirectEntity 暴露为 getImmediate()，优先用它；
            // 保留 getDirectEntity 回退，避免不同映射版本下静默失效。
            let direct = null
            try { direct = source.getImmediate() } catch (e) { direct = null }
            if (direct == null) {
                try { direct = source.getDirectEntity() } catch (e) { direct = null }
            }
            let isMeleeHit = direct != null && direct.getId() == attacker.getId()
            if (isMeleeHit) {
                let bonus = rollCurioConsumeInertia(attacker, attacker.level.getTime())
                if (bonus > 0) {
                    event.setAmount(event.getAmount() + bonus)
                    try {
                        attacker.level.playSound(null, victim.getX(), victim.getY(), victim.getZ(),
                            'minecraft:entity.player.attack.sweep', 'players', 0.7, 1.3)
                    } catch (soundError) {
                        console.log('[惯性核心] 播放命中音效失败: ' + soundError)
                    }
                }
            }
        }

        rollCurioApplyOpeningBonus(event, victim, attacker)
    } catch (e) {
        console.log('[翻滚饰品] 受伤结算失败: ' + e)
    }
})

// ==========================================
// 物品注册
// ==========================================
StartupEvents.registry('item', event => {
    event.create(INERTIA_CORE_ID)
        .displayName('惯性核心')
        .texture(INERTIA_CORE_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create().canUnequip(rollCurioCanUnequip)
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    return !hasCurios(entity, INERTIA_CORE_ID)
                })
        )

    event.create(BORROWED_WIND_ID)
        .displayName('借风符')
        .texture(BORROWED_WIND_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create().canUnequip(rollCurioCanUnequip)
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    return !hasCurios(entity, BORROWED_WIND_ID)
                })
        )

    event.create(RETORT_PENDANT_ID)
        .displayName('逆鳞坠')
        .texture(RETORT_PENDANT_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create().canUnequip(rollCurioCanUnequip)
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    return !hasCurios(entity, RETORT_PENDANT_ID)
                })
        )

    event.create(RIFT_PRISM_ID)
        .displayName('窥隙棱镜')
        .texture(RIFT_PRISM_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create().canUnequip(rollCurioCanUnequip)
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    return !hasCurios(entity, RIFT_PRISM_ID)
                })
        )

    event.create(SHADE_TREAD_ID)
        .displayName('踏影靴')
        .texture(SHADE_TREAD_TEXTURE)
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:charm')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create().canUnequip(rollCurioCanUnequip)
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    return !hasCurios(entity, SHADE_TREAD_ID)
                })
                .curioTick(rollCurioShadeTick)
                .onUnequip(rollCurioShadeUnequip)
        )
})
