// priority: 0
// 后室随机事件：精神污染。
// 效果期间，后室内玩家屏幕叠加 Dyeing 的动态噪声场（screen type=noise_field）：
// 暗红色污染区域、鲜红描边与发光、真实场景位移/像素化、闪烁高光与局部故障扭曲，由客户端 Shader 合成。
// 全部视觉参数来自 config/backroom/events.json 的 params.visual，改配置即可调色/调强度，无需重编译 Dyeing。
// 覆盖层绑定玩家实体 UUID；事件结束、玩家离开后室、死亡/重连或本局结束时必须移除，避免噪点残留到其他维度。
// 覆盖层挂载 Dyeing 计时器（事件剩余时长）作为兜底，即使事件状态丢失也会自动过期。

const BACKROOM_MENTAL_EVENT_ID = 'mental_pollution'
const BACKROOM_MENTAL_DIMENSION = 'backroomroguelike:backroom'
const BACKROOM_MENTAL_OVERLAY_ID = 'backroom_mental_pollution'
const BACKROOM_MENTAL_DEFAULT_DURATION = 600
// 与 config/backroom/events.json 的 params.visual 保持一致；配置缺失/缺字段时的兜底。
const BACKROOM_MENTAL_DEFAULT_VISUAL = {
    type: 'noise_field',
    mode: 'mixed',
    space: 'view',
    intensity: 0.75,
    density: 0.3,
    max_regions: 48,
    fill_color: '#B63C3C',
    edge_color: '#FF5454',
    glow_color: '#FF2E2E',
    spark_color: '#FF4949',
    preview_color: '#7F2323',
    fill_opacity: 0.667,
    edge_opacity: 0.8,
    glow_intensity: 0.8,
    glow_radius: 4,
    edge_width: 1,
    spark_density: 0.6,
    spark_strength: 1.0,
    displacement_strength: 0.15,
    displacement_speed: 1.5,
    displacement_scale_u: 0.8,
    displacement_scale_v: 0.3,
    pixel_scale: 6,
    glitch_strength: 0.12,
    glitch_frequency: 8,
    glitch_probability: 0.35,
    fade_in_ticks: 40,
    fade_out_ticks: 40,
    quality: 'medium'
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

// 从事件配置读取 params.visual 并合并默认值；支持 /reload 后重新读取配置。
function backroomMentalVisual(ctx) {
    let visual = {}
    for (let key in BACKROOM_MENTAL_DEFAULT_VISUAL) {
        visual[key] = BACKROOM_MENTAL_DEFAULT_VISUAL[key]
    }
    let configured = null
    if (ctx != null && ctx.config != null && ctx.config.params != null) {
        configured = ctx.config.params.visual
    }
    if (configured == null && ctx != null && ctx.params != null) {
        configured = ctx.params.visual
    }
    if (configured != null) {
        try {
            for (let key in configured) {
                if (configured[key] != null) visual[key] = configured[key]
            }
        } catch (error) {
            backroomMentalLog('读取视觉配置', error)
        }
    }
    return visual
}

// 为 PlayerEvents.tick 构造最小 ctx（与框架的 entry/params 结构一致）。
function backroomMentalConfigContext(level) {
    let entry = null
    try {
        if (typeof backroomEventEntry === 'function') entry = backroomEventEntry(BACKROOM_MENTAL_EVENT_ID)
    } catch (error) {
        backroomMentalLog('读取事件条目', error)
    }
    return {
        level: level,
        config: entry,
        params: entry == null ? null : entry.params
    }
}

function backroomMentalOverlayArgs(ctx, level, durationTicks) {
    let args = backroomMentalVisual(ctx)
    args.id = BACKROOM_MENTAL_OVERLAY_ID
    args.type = 'noise_field'
    let duration = Number(durationTicks)
    if (!Number.isFinite(duration) || duration <= 0) {
        duration = backroomMentalRemainingTicks(level)
    }
    args.duration_ticks = Math.max(1, Math.floor(duration))
    return args
}

function backroomMentalApply(ctx, level, player, durationTicks) {
    if (!backroomMentalDyeingReady()) return false
    let owner = String(player.uuid)
    Dyeing.screen(level, owner, backroomMentalOverlayArgs(ctx, level, durationTicks))
    backroomMentalApplied[owner] = true
    return true
}

function backroomMentalRemove(level, player) {
    let owner = String(player.uuid)
    backroomMentalApplied[owner] = false
    if (!backroomMentalDyeingReady()) return
    try {
        Dyeing.removeScreen(level, owner, BACKROOM_MENTAL_OVERLAY_ID)
    } catch (error) {
        backroomMentalLog('移除覆盖层', error)
    }
}

function backroomMentalHasOverlay(level, owner) {
    if (!backroomMentalDyeingReady()) return false
    try {
        if (typeof Dyeing.hasScreen === 'function') {
            return Dyeing.hasScreen(level, owner, BACKROOM_MENTAL_OVERLAY_ID) === true
        }
    } catch (error) {
        backroomMentalLog('查询覆盖层', error)
    }
    return false
}

function backroomMentalWanted(level, player) {
    if (player == null || !player.isAlive()) return false
    if (String(level.dimension) != BACKROOM_MENTAL_DIMENSION) return false
    return backroomMentalActive(level)
}

// 每 20 tick 同步一次：生效中的后室玩家补挂覆盖层（仅在服务端确实不存在时，避免刷新计时/重置动画）；
// 其余玩家（离开维度、事件结束、死亡、残留）一律清理。
function backroomMentalSync(level, player) {
    let owner = String(player.uuid)
    if (backroomMentalWanted(level, player)) {
        if (backroomMentalApplied[owner] === true) return
        // /reload 后 JS 缓存丢失但服务端/客户端已有覆盖层：直接接管，不重复发送、不刷新剩余时间。
        if (backroomMentalHasOverlay(level, owner)) {
            backroomMentalApplied[owner] = true
            return
        }
        backroomMentalApply(backroomMentalConfigContext(level), level, player, backroomMentalRemainingTicks(level))
        return
    }
    backroomMentalApplied[owner] = false
    if (!backroomMentalDyeingReady()) return
    try {
        Dyeing.removeScreen(level, owner, BACKROOM_MENTAL_OVERLAY_ID)
    } catch (error) {
        backroomMentalLog('清理残留覆盖层', error)
    }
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
        if (!Number.isFinite(duration) || duration <= 0) duration = BACKROOM_MENTAL_DEFAULT_DURATION
        for (let player of backroomMentalPlayers(ctx)) {
            try {
                if (player == null || !player.isAlive()) continue
                if (backroomMentalApply(ctx, ctx.level, player, duration)) applied++
                player.tell('精神污染：视野开始出现扭曲的噪点')
            } catch (error) {
                backroomMentalLog('施加覆盖层', error)
            }
        }
        console.log('[后室事件][精神污染] 开始，覆盖玩家数=' + applied + '，时长=' + Math.floor(duration) + ' tick')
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
    if (event.player != null) {
        let owner = String(event.player.uuid)
        delete backroomMentalTickCounters[owner]
        backroomMentalApplied[owner] = false
    }
})

PlayerEvents.loggedIn(event => {
    if (event.player != null) {
        let owner = String(event.player.uuid)
        backroomMentalTickCounters[owner] = 0
        backroomMentalApplied[owner] = false
    }
})

// 死亡重生后清空“已挂载”缓存，下一次同步通过 hasScreen 决定接管已有覆盖层或按剩余时间补挂，
// 不会因为旧缓存为 true 而漏挂，也不会重复刷新事件时间。
PlayerEvents.respawned(event => {
    if (event.player != null) {
        backroomMentalApplied[String(event.player.uuid)] = false
    }
})
