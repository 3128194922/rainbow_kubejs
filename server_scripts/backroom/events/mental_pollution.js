// priority: 0
// 后室随机事件：精神污染。
// 效果期间，后室内玩家屏幕叠加 Dyeing 的噪点屏幕覆盖层（screen type=noise）：
// 贴图为 16×16 纯黑块随机平铺，按 period_frames 分频重掷 UV 抖动与透明度，让黑块在屏幕上低频随机跳动；
// period_frames=12（约 0.2 秒一换）且 alpha 只在 0.75~1.0 间波动，避免逐帧高频闪烁刺激眼睛。
// 覆盖层绑定玩家实体 UUID；事件结束、玩家离开后室或本局结束时必须移除，避免噪点残留到其他维度。
// 覆盖层挂载 Dyeing 计时器（剩余事件时长）作为兜底，即使事件状态丢失也会自动过期。

const BACKROOM_MENTAL_EVENT_ID = 'mental_pollution'
const BACKROOM_MENTAL_DIMENSION = 'backroomroguelike:backroom'
const BACKROOM_MENTAL_OVERLAY_ID = 'backroom_mental_pollution'
const BACKROOM_MENTAL_TEXTURE = 'rainbow:textures/uv/noise.png'
const BACKROOM_MENTAL_DEFAULT_DURATION = 600
const BACKROOM_MENTAL_OVERLAY = {
    id: BACKROOM_MENTAL_OVERLAY_ID,
    texture: BACKROOM_MENTAL_TEXTURE,
    type: 'noise',
    alpha: 0.9,
    jitter_u: 1.0,
    jitter_v: 1.0,
    alpha_min: 0.75,
    alpha_max: 1.0,
    period_frames: 12,
    uv_scale_u: 12,
    uv_scale_v: 8
}

let backroomMentalErrors = {}
let backroomMentalApplied = {}
let backroomMentalTickCounters = {}

function backroomMentalLog(key, error) {
    let now = Date.now()
    if (backroomMentalErrors[key] != null && now - backroomMentalErrors[key] < 60000) return
    backroomMentalErrors[key] = now
    console.log('[后室事件][精神污染] ' + key + ': ' + error)
}

function backroomMentalDyeingReady() {
    return typeof Dyeing !== 'undefined' && Dyeing != null
}

function backroomMentalPlayers(ctx) {
    let players = []
    for (let player of ctx.level.players) {
        if (player == null) continue
        try {
            if (String(player.getLevel().dimension) != BACKROOM_MENTAL_DIMENSION) continue
        } catch (error) {
            continue
        }
        players.push(player)
    }
    return players
}

// 事件框架（events/main.js）把当前事件 id 写在维度 persistentData 的 ActiveId 里。
function backroomMentalActive(level) {
    try {
        return String(backroomEventState(level).getString('ActiveId')) == BACKROOM_MENTAL_EVENT_ID
    } catch (error) {
        backroomMentalLog('读取事件状态', error)
        return false
    }
}

// 剩余事件 tick：写入 Dyeing 计时器，保证事件异常中断时覆盖层也能自动过期。
// 注意 backroomEventStart 先调用 start(ctx) 再写 ActiveEndTick，所以 start 阶段必须用传入时长。
function backroomMentalRemainingTicks(level) {
    try {
        let endTick = Number(backroomEventState(level).getLong('ActiveEndTick'))
        let now = Number(level.getTime())
        if (!Number.isFinite(endTick) || !Number.isFinite(now) || endTick <= 0) return BACKROOM_MENTAL_DEFAULT_DURATION
        return Math.max(1, Math.floor(endTick - now))
    } catch (error) {
        backroomMentalLog('读取剩余时长', error)
        return BACKROOM_MENTAL_DEFAULT_DURATION
    }
}

function backroomMentalOverlayArgs(level, durationTicks) {
    let args = {}
    for (let key in BACKROOM_MENTAL_OVERLAY) args[key] = BACKROOM_MENTAL_OVERLAY[key]
    let duration = Number(durationTicks)
    args.duration_ticks = Number.isFinite(duration) && duration > 0
        ? Math.floor(duration)
        : backroomMentalRemainingTicks(level)
    return args
}

function backroomMentalApply(level, player, durationTicks) {
    if (!backroomMentalDyeingReady()) return false
    let owner = String(player.uuid)
    Dyeing.screen(level, owner, backroomMentalOverlayArgs(level, durationTicks))
    backroomMentalApplied[owner] = true
    return true
}

function backroomMentalRemove(level, player) {
    let owner = String(player.uuid)
    backroomMentalApplied[owner] = false
    if (!backroomMentalDyeingReady()) return
    Dyeing.removeScreen(level, owner, BACKROOM_MENTAL_OVERLAY_ID)
}

function backroomMentalWanted(level, player) {
    if (player == null || !player.isAlive()) return false
    if (String(level.dimension) != BACKROOM_MENTAL_DIMENSION) return false
    return backroomMentalActive(level)
}

// 每 20 tick 同步一次：生效中的后室玩家补挂覆盖层；其余玩家（离开维度、事件结束、残留）一律清理。
function backroomMentalSync(level, player) {
    let owner = String(player.uuid)
    if (backroomMentalWanted(level, player)) {
        if (backroomMentalApplied[owner] !== true) backroomMentalApply(level, player)
        return
    }
    backroomMentalApplied[owner] = false
    if (!backroomMentalDyeingReady()) return
    Dyeing.removeScreen(level, owner, BACKROOM_MENTAL_OVERLAY_ID)
}

global.backroomEventRegister({
    id: BACKROOM_MENTAL_EVENT_ID,
    durationTicks: BACKROOM_MENTAL_DEFAULT_DURATION,
    canStart(ctx) {
        return backroomMentalDyeingReady()
    },
    start(ctx) {
        let applied = 0
        let duration = Number(ctx.config != null && ctx.config.durationTicks != null
            ? ctx.config.durationTicks : BACKROOM_MENTAL_DEFAULT_DURATION)
        for (let player of backroomMentalPlayers(ctx)) {
            try {
                if (backroomMentalApply(ctx.level, player, duration)) applied++
                player.tell('精神污染：视野开始出现噪点')
            } catch (error) {
                backroomMentalLog('施加覆盖层', error)
            }
        }
        console.log('[后室事件][精神污染] 开始，覆盖玩家数=' + applied)
    },
    stop(ctx, reason) {
        for (let player of backroomMentalPlayers(ctx)) {
            try {
                backroomMentalRemove(ctx.level, player)
                player.tell('精神污染结束：视野恢复')
            } catch (error) {
                backroomMentalLog('移除覆盖层', error)
            }
        }
        console.log('[后室事件][精神污染] 结束（' + reason + '）')
        return true
    }
})

PlayerEvents.tick(event => {
    try {
        let player = event.player
        if (player == null) return
        let owner = String(player.uuid)
        // Rhino 读取 player.tickCount 不可靠，门卫改用 JS 计数器，每 20 tick 同步一次。
        let ticks = (backroomMentalTickCounters[owner] || 0) + 1
        if (ticks < 20) {
            backroomMentalTickCounters[owner] = ticks
            return
        }
        backroomMentalTickCounters[owner] = 0
        let level = player.getLevel()
        if (level.isClientSide()) return
        backroomMentalSync(level, player)
    } catch (error) {
        backroomMentalLog('玩家 tick', error)
    }
})

PlayerEvents.loggedOut(event => {
    if (event.player != null) delete backroomMentalTickCounters[String(event.player.uuid)]
})
