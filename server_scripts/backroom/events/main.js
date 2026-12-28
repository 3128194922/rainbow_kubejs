// priority: 100
// 后室随机事件系统：注册表 + 调度器 + 生命周期（start / tick / stop / 分帧收尾）。
// 事件实现拆在同目录的其他文件里（如 power_outage.js），通过 global.backroomEventRegister 注册；
// 新增事件只需再加一个实现文件，并在 config/backroom/events.json 增加同名配置条目。
// 调度时钟用维度 tick，只有维度里存在处于有效本局的玩家时才推进；状态写入 persistentData，/reload 不丢。

const BACKROOM_EVENT_CONFIG_PATH = 'kubejs/config/backroom/events.json'
const BACKROOM_EVENT_STATE_KEY = 'rainbow_backroom_events'
const BACKROOM_EVENT_DIMENSION = 'backroomroguelike:backroom'
const BACKROOM_EVENT_TICK_THROTTLE = 20
const BACKROOM_EVENT_FALLBACK_CONFIG = {
    enabled: true,
    rollIntervalTicks: 3600,
    firstRollDelayTicks: 3600,
    rollChance: 1.0,
    blockDuringExtraction: true,
    events: []
}

let backroomEventErrors = {}
let backroomEventLastTickWorld = -1
let backroomEventPlayerTickCounters = {}

function backroomEventLog(key, error) {
    let now = Date.now()
    if (backroomEventErrors[key] != null && now - backroomEventErrors[key] < 60000) return
    backroomEventErrors[key] = now
    console.log('[后室事件] ' + key + ': ' + error)
}

function backroomEventNumber(value, fallback) {
    let parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
}

function backroomEventLoadConfig() {
    try {
        let parsed = JsonIO.read(BACKROOM_EVENT_CONFIG_PATH)
        if (parsed == null) return BACKROOM_EVENT_FALLBACK_CONFIG
        return parsed
    } catch (error) {
        backroomEventLog('读取配置', error)
        return BACKROOM_EVENT_FALLBACK_CONFIG
    }
}

const BACKROOM_EVENT_CONFIG = backroomEventLoadConfig()

// 注册表每次脚本加载都重建：/reload 会重新执行本文件与各事件实现文件，避免旧定义残留。
global.backroomEvents = {}
global.backroomEventRegister = function (definition) {
    try {
        if (definition == null || definition.id == null) {
            backroomEventLog('注册事件', '缺少 id')
            return
        }
        let id = String(definition.id)
        if (typeof definition.start != 'function' || typeof definition.stop != 'function') {
            backroomEventLog('注册事件 ' + id, '必须提供 start 与 stop')
            return
        }
        global.backroomEvents[id] = definition
    } catch (error) {
        backroomEventLog('注册事件', error)
    }
}

function backroomEventState(level) {
    let data = level.persistentData
    if (!data.contains(BACKROOM_EVENT_STATE_KEY)) data.put(BACKROOM_EVENT_STATE_KEY, new CompoundTag())
    return data.getCompound(BACKROOM_EVENT_STATE_KEY)
}

function backroomEventCooldowns(state) {
    if (!state.contains('Cooldowns')) state.put('Cooldowns', new CompoundTag())
    return state.getCompound('Cooldowns')
}

function backroomEventEntry(id) {
    let entries = BACKROOM_EVENT_CONFIG.events
    if (entries == null) return null
    for (let entry of entries) {
        if (entry != null && String(entry.id) == String(id)) return entry
    }
    return null
}

function backroomEventContext(level, entry, definition, tick, tag) {
    return {
        level: level,
        tick: tick,
        config: entry,
        def: definition,
        params: entry == null ? null : entry.params,
        state: tag,
        players: level.players
    }
}

// 事件实现里读参数的统一入口；缺参数时用事件自带的默认值。
function backroomEventParam(ctx, key, fallback) {
    if (ctx == null || ctx.params == null) return fallback
    return backroomEventNumber(ctx.params[key], fallback)
}

// 维度里是否还有处于有效本局的玩家。
function backroomEventHasRun(level) {
    if (BackroomRunData == null) return false
    for (let player of level.players) {
        try {
            if (player == null || !player.isAlive() || player.isCreative() || player.isSpectator()) continue
            let run = BackroomRunData.get(level).get(player.uuid)
            if (run == null) continue
            let runState = String(run.state())
            if (runState != 'ACTIVE' && runState != 'ENTERING') continue
            return true
        } catch (error) {
            backroomEventLog('读取本局', error)
        }
    }
    return false
}

function backroomEventExtracting(level) {
    if (BackroomRunManager == null) return false
    for (let player of level.players) {
        try {
            if (BackroomRunManager.isExtracting(player)) return true
        } catch (error) {
            backroomEventLog('撤离状态判定', error)
        }
    }
    return false
}

// 按权重抽一个当前可用的事件；冷却、开关、条件都在这里过滤。
function backroomEventChoose(level, state, tick) {
    let entries = BACKROOM_EVENT_CONFIG.events
    if (entries == null) return null
    let cooldowns = backroomEventCooldowns(state)
    let candidates = []
    for (let entry of entries) {
        if (entry == null) continue
        let id = String(entry.id)
        let definition = global.backroomEvents[id]
        if (definition == null) {
            backroomEventLog('事件未注册', id)
            continue
        }
        if (entry.enabled == false) continue
        let weight = backroomEventNumber(entry.weight, 1)
        if (weight <= 0) continue
        if (tick < Number(cooldowns.getLong(id))) continue
        if (typeof definition.canStart == 'function') {
            let allowed = false
            try {
                allowed = definition.canStart(backroomEventContext(level, entry, definition, tick, null)) != false
            } catch (error) {
                backroomEventLog('条件判定 ' + id, error)
                allowed = false
            }
            if (!allowed) continue
        }
        candidates.push({ entry: entry, def: definition, weight: weight })
    }
    if (candidates.length == 0) return null
    let total = 0
    for (let item of candidates) total += item.weight
    let roll = Math.random() * total
    for (let item of candidates) {
        roll -= item.weight
        if (roll < 0) return item
    }
    return candidates[candidates.length - 1]
}

function backroomEventRoll(level, state, tick) {
    if (BACKROOM_EVENT_CONFIG.blockDuringExtraction != false && backroomEventExtracting(level)) return
    let chance = backroomEventNumber(BACKROOM_EVENT_CONFIG.rollChance, 1.0)
    if (chance <= 0) return
    if (Math.random() >= chance) return
    let chosen = backroomEventChoose(level, state, tick)
    if (chosen == null) return
    backroomEventStart(level, state, tick, chosen)
}

function backroomEventStart(level, state, tick, chosen) {
    let id = String(chosen.def.id)
    let duration = Math.max(1, Math.floor(backroomEventNumber(chosen.entry.durationTicks,
        backroomEventNumber(chosen.def.durationTicks, 600))))
    let ctxState = new CompoundTag()
    let ctx = backroomEventContext(level, chosen.entry, chosen.def, tick, ctxState)
    try {
        chosen.def.start(ctx)
    } catch (error) {
        // 生效过程中出错也要走一次 stop，避免留下半生效状态。
        backroomEventLog('事件开始 ' + id, error)
        try {
            chosen.def.stop(ctx, '开始失败')
        } catch (cleanupError) {
            backroomEventLog('开始失败清理 ' + id, cleanupError)
        }
        backroomEventCooldowns(state).putLong(id, tick + Math.max(20,
            Math.floor(backroomEventNumber(chosen.entry.cooldownTicks, 1200))))
        return
    }
    state.putString('ActiveId', id)
    state.putLong('ActiveStartTick', tick)
    state.putLong('ActiveEndTick', tick + duration)
    state.put('State', ctxState)
    console.log('[后室事件] 开始 ' + id + '，持续 ' + duration + ' tick')
}

// 结束事件：stop 返回 false 表示还原量大、需要分帧，转入 PendingId 收尾阶段。
function backroomEventStop(level, state, tick, reason) {
    let id = state.getString('ActiveId')
    if (id == '') return
    let definition = global.backroomEvents[id]
    let entry = backroomEventEntry(id)
    let ctxState = state.contains('State') ? state.getCompound('State') : new CompoundTag()
    let ctx = backroomEventContext(level, entry, definition, tick, ctxState)
    let finished = true
    if (definition != null && typeof definition.stop == 'function') {
        try {
            finished = definition.stop(ctx, reason) != false
        } catch (error) {
            backroomEventLog('事件结束 ' + id, error)
            finished = true
        }
    }
    backroomEventCooldowns(state).putLong(id, tick + Math.max(20,
        Math.floor(backroomEventNumber(entry == null ? null : entry.cooldownTicks, 1200))))
    state.putString('ActiveId', '')
    state.putLong('ActiveStartTick', 0)
    state.putLong('ActiveEndTick', 0)
    state.remove('State')
    if (finished) {
        console.log('[后室事件] 结束 ' + id + '（' + reason + '）')
    } else {
        state.putString('PendingId', id)
        state.put('PendingState', ctxState)
        console.log('[后室事件] 结束 ' + id + '（' + reason + '），进入分帧收尾')
    }
}

function backroomEventClearPending(state) {
    state.putString('PendingId', '')
    if (state.contains('PendingState')) state.remove('PendingState')
}

function backroomEventRestore(level, state, tick, id) {
    let definition = global.backroomEvents[id]
    let entry = backroomEventEntry(id)
    let tag = state.contains('PendingState') ? state.getCompound('PendingState') : new CompoundTag()
    let ctx = backroomEventContext(level, entry, definition, tick, tag)
    let done = true
    if (definition != null && typeof definition.restore === 'function') {
        try {
            done = definition.restore(ctx) != false
        } catch (error) {
            backroomEventLog('分帧收尾 ' + id, error)
            done = true
        }
    }
    if (done) {
        backroomEventClearPending(state)
        console.log('[后室事件] 收尾完成 ' + id)
    } else {
        state.put('PendingState', tag)
    }
}

// 没有有效本局时清空调度时钟与冷却，下次进入维度重新按 firstRollDelayTicks 起步。
function backroomEventReset(state) {
    state.putLong('ActiveStartTick', 0)
    state.putLong('ActiveEndTick', 0)
    state.putLong('NextRollTick', 0)
    if (state.contains('Cooldowns')) state.remove('Cooldowns')
}

function backroomEventTick(level) {
    let tick = Number(level.getTime())
    if (!Number.isFinite(tick)) return
    let state = backroomEventState(level)

    if (BACKROOM_EVENT_CONFIG.enabled == false) {
        if (state.getString('ActiveId') != '') backroomEventStop(level, state, tick, '系统关闭')
        return
    }

    // 本局全部结束时立刻收回事件并重置时钟；玩家离开维度后不会继续计时。
    if (!backroomEventHasRun(level)) {
        if (state.getString('ActiveId') != '') backroomEventStop(level, state, tick, '本局结束')
        if (state.getString('PendingId') != '') backroomEventRestore(level, state, tick, state.getString('PendingId'))
        backroomEventReset(state)
        return
    }

    let pendingId = state.getString('PendingId')
    if (pendingId != '') {
        backroomEventRestore(level, state, tick, pendingId)
        return
    }

    let activeId = state.getString('ActiveId')
    if (activeId != '') {
        let definition = global.backroomEvents[activeId]
        if (definition == null) {
            backroomEventStop(level, state, tick, '实现缺失')
            return
        }
        if (tick >= Number(state.getLong('ActiveEndTick'))) {
            backroomEventStop(level, state, tick, '到期')
            return
        }
        if (typeof definition.tick === 'function') {
            try {
                definition.tick(backroomEventContext(level, backroomEventEntry(activeId), definition, tick,
                    state.getCompound('State')))
            } catch (error) {
                backroomEventLog('事件推进 ' + activeId, error)
            }
        }
        return
    }

    // 周期判定：每 interval 一次，首次进入按 firstRollDelayTicks 延迟。
    let interval = Math.max(20, Math.floor(backroomEventNumber(BACKROOM_EVENT_CONFIG.rollIntervalTicks, 3600)))
    let nextRoll = Number(state.getLong('NextRollTick'))
    if (!Number.isFinite(nextRoll) || nextRoll <= 0) {
        let firstDelay = Math.max(0, Math.floor(backroomEventNumber(BACKROOM_EVENT_CONFIG.firstRollDelayTicks, interval)))
        state.putLong('NextRollTick', tick + firstDelay)
        return
    }
    if (tick < nextRoll) return
    state.putLong('NextRollTick', tick + interval)
    backroomEventRoll(level, state, tick)
}

PlayerEvents.tick(event => {
    try {
        let player = event.player
        if (player == null) return
        let owner = String(player.uuid)
        // Rhino 读取 player.tickCount 不可靠，门卫用 JS 计数器，每 20 tick 才读一次维度。
        let playerTicks = (backroomEventPlayerTickCounters[owner] || 0) + 1
        if (playerTicks < BACKROOM_EVENT_TICK_THROTTLE) {
            backroomEventPlayerTickCounters[owner] = playerTicks
            return
        }
        backroomEventPlayerTickCounters[owner] = 0
        let level = player.getLevel()
        if (level.isClientSide()) return
        if (String(level.dimension) != BACKROOM_EVENT_DIMENSION) return
        let worldTick = Number(level.getTime())
        if (worldTick == backroomEventLastTickWorld) return
        backroomEventLastTickWorld = worldTick
        backroomEventTick(level)
    } catch (error) {
        backroomEventLog('维度 tick', error)
    }
})

PlayerEvents.loggedOut(event => {
    if (event.player != null) delete backroomEventPlayerTickCounters[String(event.player.uuid)]
})
