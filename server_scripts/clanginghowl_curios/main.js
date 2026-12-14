// priority: -100
// ==========================================
// 🩸 血肉科技饰品：主动技能
// 过载核心：8 秒过载（+45% 移速 / +4 攻击），结束后 10 秒破防（-40% 护甲）
// 血肉诱饵：10 秒嘲讽，自身获得 attraction，并强制血肉生物把自己设为目标
// 物品注册与被动在 startup_scripts/clanginghowl_curios/main.js。
// Skillwheel.js 的 priority 为 0，本文件必须更低，确保 registerSkill 已定义。
// ==========================================

const CH_OVERLOAD_SKILL_ID = 'rainbow:overload_core'
const CH_LURE_SKILL_ID = 'rainbow:flesh_lure'

const CH_OVERLOAD_EFFECT = 'clanginghowl:overdrive'
const CH_WEAKENED_EFFECT = 'clanginghowl:weakened_defense'

const CH_OVERLOAD_DURATION_TICKS = 160
const CH_OVERLOAD_PENALTY_TICKS = 200
const CH_OVERLOAD_COOLDOWN = 800

const CH_LURE_DURATION_TICKS = 200
const CH_LURE_COOLDOWN = 600
const CH_LURE_RADIUS = 12

// 血肉生物静态名单：与 startup 端保持一致，避免主动技能依赖标签加载时机。
const CH_LURE_TECHNO_FLESH_IDS = {
    'clanginghowl:heart_of_decay': true,
    'clanginghowl:extraterrestrial_reaper': true,
    'clanginghowl:flesh_maiden': true,
    'clanginghowl:hematoma': true,
    'clanginghowl:blood_spreader': true,
    'clanginghowl:bloody_copy': true,
    'clanginghowl:prowler': true,
    'clanginghowl:carcass': true
}

function chCurioServerIsTechnoFlesh(entity) {
    try {
        if (entity == null) return false
        let type = entity.getType()
        if (type == null) return false
        let typeId = String(type)
        if (CH_LURE_TECHNO_FLESH_IDS[typeId] === true) return true

        if (global.__chTechnoFleshTag == null) {
            global.__chTechnoFleshTag = TagKey.create(
                Registries.ENTITY_TYPE,
                new ResourceLocation('clanginghowl', 'techno_flesh')
            )
        }
        let tagSet = ForgeRegistries.ENTITY_TYPES.tags().getTag(global.__chTechnoFleshTag)
        if (tagSet == null) return false
        let iterator = tagSet.iterator()
        while (iterator.hasNext()) {
            if (String(iterator.next()) === typeId) return true
        }
        return false
    } catch (e) {
        console.log('[血肉诱饵] 判定血肉生物失败: ' + e)
        return false
    }
}

// 过载核心：先给正面过载，结束瞬间用调度器补上破防，避免额外 tick 扫描。
registerSkill(CH_OVERLOAD_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(CH_OVERLOAD_SKILL_ID)) return

        player.potionEffects.add(CH_OVERLOAD_EFFECT, CH_OVERLOAD_DURATION_TICKS, 0, false, true)
        player.cooldowns.addCooldown(CH_OVERLOAD_SKILL_ID, CH_OVERLOAD_COOLDOWN)
        player.setStatusMessage('§6[过载核心] 过载启动：8 秒内 +45% 移速、+4 攻击，结束后破防 10 秒')
        // 音效失败不能回滚已经生效的过载，单独兜底。
        try {
            player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
                'minecraft:block.beacon.activate', 'players', 1.0, 1.6)
        } catch (soundError) {
            console.log('[过载核心] 播放音效失败: ' + soundError)
        }

        let server = null
        try {
            server = event.server
        } catch (e) {
            server = null
        }
        if (server == null) {
            try {
                server = player.server
            } catch (e) {
                server = null
            }
        }
        if (server == null) return

        server.scheduleInTicks(CH_OVERLOAD_DURATION_TICKS, () => {
            try {
                if (player == null || !player.isAlive()) return
                player.potionEffects.add(CH_WEAKENED_EFFECT, CH_OVERLOAD_PENALTY_TICKS, 0, false, true)
                player.setStatusMessage('§c[过载核心] 过载结束，护甲 -40%，持续 10 秒')
            } catch (penaltyError) {
                console.log('[过载核心] 施加破防失败: ' + penaltyError)
            }
        })
    } catch (e) {
        console.log('[过载核心] 主动技能执行失败: ' + e)
        player.setStatusMessage('§c[过载核心] 启动失败')
    }
})

// 血肉诱饵：自身获得 attraction 吸引普通怪，同时把范围内血肉生物的目标强制改成本人。
registerSkill(CH_LURE_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(CH_LURE_SKILL_ID)) return

        player.potionEffects.add('clanginghowl:attraction', CH_LURE_DURATION_TICKS, 0, false, true)

        let box = player.getBoundingBox().inflate(CH_LURE_RADIUS)
        let entities = player.level.getEntitiesOfClass(LivingEntity, box)
        let lured = 0
        if (entities != null) {
            // Java List 与数组都可迭代；用 for...of 避免依赖 size()/get() 的实现差异。
            for (let target of entities) {
                if (target == null || target.getId() == player.getId()) continue
                if (!target.isAlive()) continue
                if (!chCurioServerIsTechnoFlesh(target)) continue
                try {
                    target.setTarget(player)
                    lured++
                } catch (targetError) {
                    // 非 Mob 或没有目标接口时跳过，不影响其他目标。
                }
            }
        }

        player.cooldowns.addCooldown(CH_LURE_SKILL_ID, CH_LURE_COOLDOWN)
        player.setStatusMessage('§c[血肉诱饵] 已释放血肉气味：10 秒内吸引血肉生物（' + lured + ' 只锁定你）')
        // 音效失败不能回滚已经施加的嘲讽，单独兜底。
        try {
            player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
                'clanginghowl:howl_of_technoflesh', 'players', 1.0, 1.0)
        } catch (soundError) {
            console.log('[血肉诱饵] 播放音效失败: ' + soundError)
        }
    } catch (e) {
        console.log('[血肉诱饵] 主动技能执行失败: ' + e)
        player.setStatusMessage('§c[血肉诱饵] 释放失败')
    }
})
