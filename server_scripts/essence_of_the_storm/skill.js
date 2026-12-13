// priority: -100
// ==========================================
// 🌪️ 风暴精华主动技能
// Skillwheel 触发后，把当前维度的风向锁定为玩家当前视角方向 30 秒。
// ==========================================

const ESSENCE_OF_THE_STORM_SKILL_ID = 'cataclysm:essence_of_the_storm'
const ESSENCE_OF_THE_STORM_SKILL_COOLDOWN = 600

registerSkill(ESSENCE_OF_THE_STORM_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(ESSENCE_OF_THE_STORM_SKILL_ID)) return

        if (LivingWindSavedData == null || LivingWindApi == null) {
            player.setStatusMessage('§c[风暴精华] 未找到 Living Wind，无法改变风向')
            return
        }

        let level = player.level
        let windData = LivingWindSavedData.get(level)
        if (windData == null) {
            player.setStatusMessage('§c[风暴精华] 当前维度无法改变风向')
            return
        }

        // Living Wind 的 direction 与玩家 yaw 同为 0=+Z、90=-X，可直接使用
        // KubeJS 的 Level 包装没有 getGameTime，统一用 getTime()
        windData.commandPushDirection(player.yaw, level.getTime())
        // 立即刷新 effectiveDirection 并同步给客户端；失败不影响已写入的风向
        try {
            windData.tick(level)
        } catch (refreshError) {
            console.log('[风暴精华] 刷新风向失败: ' + refreshError)
        }
        try {
            if (LivingWindNetworking != null) {
                LivingWindNetworking.sendToLevel(level, LivingWindApi.get(level))
            }
        } catch (syncError) {
            console.log('[风暴精华] 同步风向失败: ' + syncError)
        }

        player.cooldowns.addCooldown(ESSENCE_OF_THE_STORM_SKILL_ID, ESSENCE_OF_THE_STORM_SKILL_COOLDOWN)
        player.setStatusMessage('§e[风暴精华] 风向已锁定为你的视角方向，持续 30 秒')
    } catch (e) {
        console.log('[风暴精华] 主动技能执行失败: ' + e)
        player.setStatusMessage('§c[风暴精华] 改变风向失败')
    }
})
