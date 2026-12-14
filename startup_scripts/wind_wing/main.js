// priority: 900
// ==========================================
// 风之翼（rainbow:wind_wing）
// 背部 Curios 饰品：翻滚方向与 Living Wind 风向相反 45° 内时（风向吹在背后），
// 本次翻滚不消耗。CombatRoll 的剩余次数/充能由客户端 RollManager 独占，
// 服务端在 CombatRollEvent 后用客户端上报的真实方向判定背风，回补饥饿并
// 发送 ack；客户端收到 ack 后回补一次充能。
//
// 注意：KubeJS 只在 startup 脚本绑定 ForgeEvents，因此 Forge 事件监听
// 必须放在本文件，不能放到 server_scripts。
// ==========================================

const WIND_WING_ITEM_ID = 'rainbow:wind_wing'
const WIND_WING_DIRECTION_CHANNEL = 'wind_wing_roll'
const WIND_WING_REFUND_CHANNEL = 'wind_wing_refund'
// 与 cataclysm:essence_of_the_storm 相同的 45° 判定阈值。
const WIND_WING_ALIGN_COS = 0.7071067811865476
const WIND_WING_MIN_WIND = 0.01
// 客户端方向包与 CombatRollEvent 的允许错位 tick。
// 翻滚冷却 80 tick，20 tick 窗口不会串到下一次翻滚，又能容忍网络往返。
const WIND_WING_DIRECTION_WINDOW = 20

// uuid -> 最近一次 CombatRollEvent 的 tick
let windWingLastRollTick = {}
// uuid -> 客户端上报的真实翻滚方向
let windWingDirectionCache = {}
// uuid -> 本轮 CombatRollEvent 的 tick；方向包只在事件到达后回补
let windWingEventPending = {}
// uuid -> 已回补过的翻滚 tick，避免同一翻滚重复回补
let windWingRefundedTick = {}
// uuid -> 已接受的最大方向包序号，丢弃迟到的旧包
let windWingLastSeq = {}
// 服务端自增序号：客户端序号读不到时用它兜底，保证 ack 至少能匹配一次
let windWingServerSeq = 0

function windWingPlayerKey(player) {
    try { return player.getUuid().toString() } catch (e) { return String(player) }
}

// 翻滚方向是否背风：风向矢量指向风吹去的方向，玩家朝风向反方向翻滚时风在背后。
// 因此点积 <= -cos(45°) 才算背风；同向、侧风都不算。
function windWingIsDownwind(direction, wind) {
    try {
        if (direction == null || wind == null) return false
        if (wind.strength() < WIND_WING_MIN_WIND) return false

        let windX = wind.windX()
        let windZ = wind.windZ()
        let directionLength = Math.sqrt(direction.x * direction.x + direction.z * direction.z)
        let windLength = Math.sqrt(windX * windX + windZ * windZ)
        if (directionLength < 1.0e-4 || windLength < 1.0e-4) return false

        let dot = (direction.x * windX + direction.z * windZ) / (directionLength * windLength)
        return dot <= -WIND_WING_ALIGN_COS
    } catch (e) {
        console.log('[风之翼] 风向判定失败: ' + e)
        return false
    }
}

// CombatRoll 在服务端事件前已经扣除饥饿消耗，这里按配置值原样补回。
function windWingRefundExhaustion(player) {
    try {
        let exhaust = 0.1
        if (CombatRoll != null && CombatRoll.config != null) {
            let configured = CombatRoll.config.exhaust_on_roll
            if (configured != null && configured > 0) exhaust = configured
        }
        // 只补回当前真实存在的饥饿消耗，避免 exhaustion 被补成负数。
        let foodData = player.getFoodData()
        // KubeJS 映射名是 getExhaustionLevel（SRG m_150380_），不是 getExhaustion。
        // 读不到或读到 0 时按配置值补回；读到较小正值时以当前值为上限，避免补成负数。
        let refund = exhaust
        try {
            let current = foodData.getExhaustionLevel()
            if (current != null && current > 0) refund = Math.min(exhaust, current)
        } catch (e) {
            // 读不到就按配置值补回。
        }
        if (refund <= 0) return false
        foodData.addExhaustion(-refund)
        return true
    } catch (e) {
        console.log('[风之翼] 回补翻滚饥饿失败: ' + e)
        return false
    }
}

// 同一 tick 只回补一次；方向包与事件谁先到都能处理。
function windWingTryRefund(player, direction, now) {
    try {
        if (player == null || direction == null) return false
        if (!hasCurios(player, WIND_WING_ITEM_ID)) return false
        if (LivingWindApi == null) return false

        let key = windWingPlayerKey(player)
        let rollTick = windWingLastRollTick[key]
        if (rollTick == null || now < rollTick || now - rollTick > WIND_WING_DIRECTION_WINDOW) return false
        let pendingTick = windWingEventPending[key]
        if (pendingTick == null || pendingTick !== rollTick) return false
        if (windWingRefundedTick[key] === rollTick) return false

        let wind = LivingWindApi.getAt(player.level, player.blockPosition())
        if (!windWingIsDownwind(direction, wind)) return false

        windWingRefundExhaustion(player)
        windWingRefundedTick[key] = rollTick
        windWingEventPending[key] = null
        windWingDirectionCache[key] = null
        // 通知客户端回补一次充能；客户端只在本轮翻滚刚发生时接受 ack。
        // 客户端序号若因 NBT 数字类型读成 0，用服务端自增序号兜底。
        windWingServerSeq++
        let seq = direction.seq == null || direction.seq <= 0 ? windWingServerSeq : direction.seq
        try {
            player.sendData(WIND_WING_REFUND_CHANNEL, { seq: seq })
        } catch (sendError) {
            console.log('[风之翼] 发送充能回补失败: ' + sendError)
        }
        return true
    } catch (e) {
        console.log('[风之翼] 回补判定失败: ' + e)
        return false
    }
}

StartupEvents.registry('item', event => {
    event.create(WIND_WING_ITEM_ID)
        .displayName('风之翼')
        // 物品栏使用独立 16×16 图标；背部 3D 翼面由 wind_wing_back 模型负责，
        // 两者贴图不同（wind_wing / wind_wing_wings），不再共用一张图。
        .texture('rainbow:item/wind_wing')
        .rarity('epic')
        .maxStackSize(1)
        .tag('curios:back')
        .attachCuriosCapability(
            CuriosJSCapabilityBuilder.create()
                // Utils_Curios.js 的加载顺序晚于本文件，不能在注册时直接引用，
                // 这里延迟到实际卸下时再解析，避免 ReferenceError。
                .canUnequip((slotContext, stack) => {
                    if (typeof canUnequipNotOnCooldown === 'function') {
                        return canUnequipNotOnCooldown(slotContext, stack)
                    }
                    return true
                })
                .canEquip((slotContext, stack) => {
                    let entity = slotContext.entity()
                    if (entity == null) return false
                    // 背部只能佩戴一件风之翼。
                    return !hasCurios(entity, WIND_WING_ITEM_ID)
                })
        )

    // 背部翼面载体：Curios 渲染通过 ModelManager.getModel 取模型，而该方法只查
    // “注册物品的 #inventory”烘焙表；overrides 引用的模型进的是另一份缓存，
    // 取不到就会渲染成黑紫 missing model。这里注册两个隐藏物品分别承载左右翼，
    // 让它们成为真正的 #inventory 烘焙项，也便于各自绕翼根扇动。
    // 这两个物品不进创造栏，正常玩法拿不到。
    event.create('rainbow:wind_wing_wings_left')
        .displayName('风之翼（左翼）')
        // 必须显式指定贴图：KubeJS 总会追加 layer0，缺省会指向不存在的
        // item/wind_wing_wings_left，覆盖父模型贴图并报 missing texture。
        .texture('rainbow:item/wind_wing_wings')
        .parentModel('rainbow:item/wind_wing_back_left')
        .maxStackSize(1)

    event.create('rainbow:wind_wing_wings_right')
        .displayName('风之翼（右翼）')
        .texture('rainbow:item/wind_wing_wings')
        .parentModel('rainbow:item/wind_wing_back_right')
        .maxStackSize(1)
})

// Combat Roll 真实翻滚开始事件（服务端 Forge 总线）。
ForgeEvents.onEvent('net.combatroll.forge.event.CombatRollEvent', event => {
    try {
        let player = event.getPlayer()
        if (player == null || !player.isPlayer()) return
        if (player.level == null || player.level.isClientSide()) return
        let now = player.level.getTime()
        let key = windWingPlayerKey(player)
        windWingLastRollTick[key] = now
        windWingEventPending[key] = now

        // 方向包通常与本事件同 tick 到达；事件先到时由方向包补做判定。
        let cached = windWingDirectionCache[key]
        if (cached != null && now >= cached.tick && now - cached.tick <= WIND_WING_DIRECTION_WINDOW) {
            windWingTryRefund(player, cached, now)
        }
    } catch (e) {
        console.log('[风之翼] CombatRollEvent 处理失败: ' + e)
    }
})

// 服务端脚本收到客户端方向包后调用；方向包与 CombatRollEvent 谁先到都能处理。
global.windWingHandleDirection = function (player, dx, dz, seq) {
    try {
        if (player == null || player.level == null || player.level.isClientSide()) return

        let length = Math.sqrt(dx * dx + dz * dz)
        if (length < 1.0e-4) return

        let now = player.level.getTime()
        let key = windWingPlayerKey(player)
        let packetSeq = seq == null ? 0 : seq
        let lastSeq = windWingLastSeq[key]
        if (packetSeq > 0 && lastSeq != null && packetSeq <= lastSeq) return
        if (packetSeq > 0) windWingLastSeq[key] = packetSeq
        let direction = { x: dx / length, z: dz / length, tick: now, seq: seq }
        windWingDirectionCache[key] = direction
        // 事件未到时只缓存方向，等 CombatRollEvent 到达后再回补。
        let pendingTick = windWingEventPending[key]
        if (pendingTick != null && now >= pendingTick && now - pendingTick <= WIND_WING_DIRECTION_WINDOW) {
            windWingTryRefund(player, direction, now)
        }
    } catch (e) {
        console.log('[风之翼] 方向包处理失败: ' + e)
    }
}
