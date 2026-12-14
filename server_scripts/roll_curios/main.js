// priority: -100
// ==========================================
// 🌀 翻滚饰品：主动技能入口（服务端）
// 借风符（rainbow:borrowed_wind）：消耗饥饿换 1 次 CombatRoll 充能。
// 物品注册与被动判定在 startup_scripts/roll_curios/main.js。
//
// 为什么是两步握手：
//   availableRolls / maxRolls 只存在于客户端 RollManager，服务端无法预知「充能是否已满」。
//   若先扣饥饿再发包，充能满时玩家会白掉饥饿值。因此：
//     1. 服务端发 offer（seq）→ 客户端检查 RollManager，能回补才回 request；
//     2. 服务端收到 request 后校验 seq、饥饿、冷却，扣饥饿并回 grant；
//     3. 客户端收到 grant 才真正写 availableRolls。
//   任一环节失败都只提示，不扣任何资源。
// ==========================================

const BORROWED_WIND_SKILL_ID = 'rainbow:borrowed_wind'
// 服务端 → 客户端：询问能否回补 / 确认回补
const BORROWED_WIND_OFFER_CHANNEL = 'roll_curio_borrowed_wind_offer'
const BORROWED_WIND_GRANT_CHANNEL = 'roll_curio_borrowed_wind_grant'
// 客户端 → 服务端：确认当前确实缺一次充能
const BORROWED_WIND_REQUEST_CHANNEL = 'roll_curio_borrowed_wind_request'

const BORROWED_WIND_COOLDOWN_TICKS = 600
// 单次兑换消耗的饥饿值（食物点，2 点 = 1 格）；CombatRoll 默认要求 > 6 点才能翻滚。
const BORROWED_WIND_FOOD_COST = 6
// 兑换后仍需高于 CombatRoll 的 food_level_required，否则换到充能也滚不出去。
const BORROWED_WIND_ROLL_FOOD_REQUIRED = 6
// offer 有效期：超过这个 tick 数的 request 视为过期，避免玩家挂机后迟到包生效。
const BORROWED_WIND_OFFER_WINDOW = 100

// uuid -> { seq, tick }：本轮未完成的兑换请求
let rollCurioBorrowedWindPending = {}
// uuid -> 自增序号
let rollCurioBorrowedWindSeq = {}

function rollCurioBorrowedWindKey(player) {
    try { return String(player.getUuid()) } catch (e) { return String(player) }
}

// 兑换后是否仍满足翻滚门槛；不满足就不允许兑换，避免换来一次用不出去的充能。
function rollCurioBorrowedWindFoodOk(foodLevel) {
    return foodLevel - BORROWED_WIND_FOOD_COST > BORROWED_WIND_ROLL_FOOD_REQUIRED
}

registerSkill(BORROWED_WIND_SKILL_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
    try {
        if (player == null || player.level == null) return
        if (player.level.isClientSide()) return
        if (player.cooldowns.isOnCooldown(BORROWED_WIND_SKILL_ID)) return

        let info = global.getCombatRollInfo(player)
        if (info == null) {
            player.setStatusMessage('§c[借风符] 未检测到 CombatRoll')
            return
        }
        if (info.maxRolls == null || info.maxRolls <= 0) {
            player.setStatusMessage('§c[借风符] 当前没有可用的翻滚次数上限')
            return
        }

        let foodData = player.getFoodData()
        if (foodData == null) return
        if (!rollCurioBorrowedWindFoodOk(foodData.getFoodLevel())) {
            player.setStatusMessage('§7[借风符] 饥饿值不足，兑换后需保留 7 点以上才能翻滚')
            return
        }

        let key = rollCurioBorrowedWindKey(player)
        let seq = (rollCurioBorrowedWindSeq[key] == null ? 0 : rollCurioBorrowedWindSeq[key]) + 1
        rollCurioBorrowedWindSeq[key] = seq
        rollCurioBorrowedWindPending[key] = { seq: seq, tick: player.level.getTime() }

        // 只发询问，不扣饥饿；真正扣费在 request 到达后。
        player.sendData(BORROWED_WIND_OFFER_CHANNEL, { seq: seq })
    } catch (e) {
        console.log('[借风符] 主动技能执行失败: ' + e)
    }
})

NetworkEvents.dataReceived(BORROWED_WIND_REQUEST_CHANNEL, event => {
    try {
        let player = event.player
        if (player == null || player.level == null || player.level.isClientSide()) return

        let data = event.data
        if (data == null) return
        let seq = data.getInt('seq')
        if (seq <= 0) return

        let key = rollCurioBorrowedWindKey(player)
        let pending = rollCurioBorrowedWindPending[key]
        if (pending == null || pending.seq !== seq) return

        let now = player.level.getTime()
        delete rollCurioBorrowedWindPending[key]
        if (now - pending.tick > BORROWED_WIND_OFFER_WINDOW) return

        // 二次校验：技能冷却、饥饿值、饰品仍在身上。
        if (player.cooldowns.isOnCooldown(BORROWED_WIND_SKILL_ID)) return
        if (!hasCurios(player, BORROWED_WIND_SKILL_ID)) return

        let foodData = player.getFoodData()
        if (foodData == null) return
        let foodLevel = foodData.getFoodLevel()
        if (!rollCurioBorrowedWindFoodOk(foodLevel)) {
            player.setStatusMessage('§7[借风符] 饥饿值不足，兑换后需保留 7 点以上才能翻滚')
            return
        }

        foodData.setFoodLevel(foodLevel - BORROWED_WIND_FOOD_COST)
        player.cooldowns.addCooldown(BORROWED_WIND_SKILL_ID, BORROWED_WIND_COOLDOWN_TICKS)
        player.sendData(BORROWED_WIND_GRANT_CHANNEL, { seq: seq })
        player.setStatusMessage('§b[借风符] 借来一阵风，翻滚充能 +1')
        try {
            player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
                'minecraft:item.trident.riptide_1', 'players', 0.8, 1.4)
        } catch (soundError) {
            // 音效失败不影响已经完成的兑换。
            console.log('[借风符] 播放音效失败: ' + soundError)
        }
    } catch (e) {
        console.log('[借风符] 兑换确认失败: ' + e)
    }
})
