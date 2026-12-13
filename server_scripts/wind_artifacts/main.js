// priority: -100
// ==========================================
// 🌬️ 风属性饰品：主动技能
// 风眼罗盘：把风向锁定为当前视角方向 30 秒
// 逆风之盾：开启 5 秒逆风领域，反射靠近的弹射物
// 物品注册与被动判定在 startup_scripts/wind_artifacts/main.js。
// ==========================================

const WIND_EYE_COMPASS_SKILL_ID = 'rainbow:wind_eye_compass'
const HEADWIND_SHIELD_SKILL_ID = 'rainbow:headwind_shield'

const WIND_EYE_COMPASS_COOLDOWN = 600
const HEADWIND_SHIELD_COOLDOWN = 400
const HEADWIND_SHIELD_DURATION_TICKS = 100

const WIND_SHIELD_UNTIL_KEY_SERVER = 'WindShieldUntil'

// Skillwheel.js 的 priority 为 0，先于本文件加载并定义 registerSkill；
// 本文件必须用更低的优先级，避免 ReferenceError。
registerSkill(WIND_EYE_COMPASS_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(WIND_EYE_COMPASS_SKILL_ID)) return

        if (LivingWindSavedData == null || LivingWindApi == null) {
            player.setStatusMessage('§c[风眼罗盘] 未找到 Living Wind，无法改变风向')
            return
        }

        let level = player.level
        let windData = LivingWindSavedData.get(level)
        if (windData == null) {
            player.setStatusMessage('§c[风眼罗盘] 当前维度无法改变风向')
            return
        }

        // Living Wind 的 direction 与玩家 yaw 同为 0=+Z、90=-X，可直接使用。
        windData.commandPushDirection(player.yaw, level.getTime())
        try {
            windData.tick(level)
        } catch (refreshError) {
            console.log('[风眼罗盘] 刷新风向失败: ' + refreshError)
        }
        try {
            if (LivingWindNetworking != null) {
                LivingWindNetworking.sendToLevel(level, LivingWindApi.get(level))
            }
        } catch (syncError) {
            console.log('[风眼罗盘] 同步风向失败: ' + syncError)
        }

        player.cooldowns.addCooldown(WIND_EYE_COMPASS_SKILL_ID, WIND_EYE_COMPASS_COOLDOWN)
        player.setStatusMessage('§b[风眼罗盘] 风向已锁定为你的视角方向，持续 30 秒')
    } catch (e) {
        console.log('[风眼罗盘] 主动技能执行失败: ' + e)
        player.setStatusMessage('§c[风眼罗盘] 改变风向失败')
    }
})

registerSkill(HEADWIND_SHIELD_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(HEADWIND_SHIELD_SKILL_ID)) return

        let now = player.level.getTime()
        player.persistentData.putLong(WIND_SHIELD_UNTIL_KEY_SERVER, now + HEADWIND_SHIELD_DURATION_TICKS)
        player.cooldowns.addCooldown(HEADWIND_SHIELD_SKILL_ID, HEADWIND_SHIELD_COOLDOWN)

        player.setStatusMessage('§b[逆风之盾] 逆风领域展开，5 秒内反射靠近的弹射物')
        player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
            'minecraft:block.conduit.activate', 'players', 1.0, 1.4)

        // 领域粒子由文件底部 ServerEvents.tick 持续刷新，不依赖未验证的调度 API。
    } catch (e) {
        console.log('[逆风之盾] 主动技能执行失败: ' + e)
        player.setStatusMessage('§c[逆风之盾] 展开领域失败')
    }
})

// 逆风领域存续期间每 10 tick 补一次风针粒子，避免一次性粒子提前消散。
ServerEvents.tick(event => {
    try {
        let server = event.server
        if (server == null) return
        if (server.getTickCount() % 10 !== 0) return

        for (let level of server.getAllLevels()) {
            // 与 server_scripts/backroom/main.js 的写法一致：level.players 是可迭代集合。
            for (let player of level.players) {
                if (player == null || !player.isAlive()) continue

                let until = 0
                try { until = player.persistentData.getLong(WIND_SHIELD_UNTIL_KEY_SERVER) } catch (e) { continue }
                if (until <= level.getTime()) continue

                // Java double 没有 toFixed；统一保留两位小数后拼命令。
                let x = Math.round(player.getX() * 100) / 100
                let y = Math.round((player.getY() + 1.0) * 100) / 100
                let z = Math.round(player.getZ() * 100) / 100
                server.runCommandSilent(
                    'particle livingwind:wind_needles ' + x + ' ' + y + ' ' + z + ' 1.2 1.0 1.2 0.02 12'
                )
            }
        }
    } catch (e) {
        console.log('[逆风之盾] 领域粒子刷新失败: ' + e)
    }
})

