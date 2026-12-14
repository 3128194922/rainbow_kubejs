// priority: -100
// ==========================================
// 🌀 借风符（rainbow:borrowed_wind）：客户端充能握手
// CombatRoll 的 availableRolls / maxRolls / currentCooldownProgress 只存在于客户端
// RollManager，服务端无法读取。兑换流程：
//   收到 offer → 读 RollManager 判断是否缺充能 → 回 request
//   → 服务端扣饥饿并发 grant → 客户端写 availableRolls
// 充能已满时直接拒绝，不消耗任何资源。
// ==========================================

// 服务端 → 客户端：询问能否回补 / 确认回补
const ROLL_CURIO_BORROWED_WIND_OFFER_CHANNEL = 'roll_curio_borrowed_wind_offer'
const ROLL_CURIO_BORROWED_WIND_GRANT_CHANNEL = 'roll_curio_borrowed_wind_grant'
// 客户端 → 服务端：确认当前确实缺一次充能
const ROLL_CURIO_BORROWED_WIND_REQUEST_CHANNEL = 'roll_curio_borrowed_wind_request'

// 最近一次 offer 的 seq；只允许对最新 offer 回 request。
let rollCurioBorrowedWindOfferSeq = 0
// RollManager 缺失只提示一次，避免每次兑换刷日志。
let rollCurioRollManagerMissingLogged = false

function rollCurioFindField(cls, fieldName) {
    try {
        while (cls != null) {
            try {
                let field = cls.getDeclaredField(fieldName)
                field.setAccessible(true)
                return field
            } catch (e) {
                cls = cls.getSuperclass()
            }
        }
    } catch (e) {
        console.log('[借风符] 查找 RollManager 字段失败: ' + e)
    }
    return null
}

function rollCurioGetRollManager(mcPlayer) {
    try {
        if (mcPlayer != null) return mcPlayer.getRollManager()
    } catch (e) {
        // 继续回退到字段反射。
    }
    try {
        let field = rollCurioFindField(mcPlayer.getClass(), 'rollManager')
        if (field != null) return field.get(mcPlayer)
    } catch (e) {
        console.log('[借风符] 获取 RollManager 失败: ' + e)
    }
    return null
}

function rollCurioLocalPlayer(player) {
    try {
        if (player != null && player.getRollManager != null) return player
    } catch (e) {
        // 继续回退。
    }
    try { return Minecraft.getInstance().player } catch (e) { return null }
}

// 读取当前充能状态；RollManager 不可用时返回 null。
function rollCurioReadRollState(manager) {
    try {
        let availableField = rollCurioFindField(manager.getClass(), 'availableRolls')
        let maxField = rollCurioFindField(manager.getClass(), 'maxRolls')
        if (availableField == null || maxField == null) return null
        return { available: availableField.getInt(manager), max: maxField.getInt(manager) }
    } catch (e) {
        console.log('[借风符] 读取充能状态失败: ' + e)
        return null
    }
}

// 写入一次充能：availableRolls +1（不超上限），充能进度归零。
function rollCurioGrantRollCharge(manager) {
    try {
        let state = rollCurioReadRollState(manager)
        if (state == null) return false
        if (state.available >= state.max) return false

        let availableField = rollCurioFindField(manager.getClass(), 'availableRolls')
        let progressField = rollCurioFindField(manager.getClass(), 'currentCooldownProgress')
        availableField.setInt(manager, state.available + 1)
        if (progressField != null) progressField.setInt(manager, 0)
        return true
    } catch (e) {
        console.log('[借风符] 回补充能失败: ' + e)
        return false
    }
}

NetworkEvents.dataReceived(ROLL_CURIO_BORROWED_WIND_OFFER_CHANNEL, event => {
    try {
        let data = event.data
        if (data == null) return
        let seq = data.getInt('seq')
        if (seq <= 0) return
        rollCurioBorrowedWindOfferSeq = seq

        let player = Client.player
        if (player == null) return
        let manager = rollCurioGetRollManager(rollCurioLocalPlayer(player))
        if (manager == null) {
            if (!rollCurioRollManagerMissingLogged) {
                rollCurioRollManagerMissingLogged = true
                player.displayClientMessage(Text.gray('[借风符] 未找到 CombatRoll 翻滚管理器'), true)
            }
            return
        }

        let state = rollCurioReadRollState(manager)
        if (state == null) return
        if (state.available >= state.max) {
            player.displayClientMessage(Text.gray('[借风符] 翻滚充能已满'), true)
            return
        }

        // 确认缺充能后才请求扣费。
        player.sendData(ROLL_CURIO_BORROWED_WIND_REQUEST_CHANNEL, { seq: seq })
    } catch (e) {
        console.log('[借风符] 处理兑换询问失败: ' + e)
    }
})

NetworkEvents.dataReceived(ROLL_CURIO_BORROWED_WIND_GRANT_CHANNEL, event => {
    try {
        let data = event.data
        if (data == null) return
        let seq = data.getInt('seq')
        if (seq <= 0) return
        // grant 只对最近一次 offer 生效，迟到包直接丢弃。
        if (seq !== rollCurioBorrowedWindOfferSeq) return
        rollCurioBorrowedWindOfferSeq = 0

        let player = Client.player
        if (player == null) return
        let manager = rollCurioGetRollManager(rollCurioLocalPlayer(player))
        if (manager == null) return

        if (!rollCurioGrantRollCharge(manager)) {
            player.displayClientMessage(Text.gray('[借风符] 翻滚充能已满'), true)
        }
    } catch (e) {
        console.log('[借风符] 处理充能回补失败: ' + e)
    }
})
