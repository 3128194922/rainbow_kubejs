// priority: 0
// 后室随机事件：停电。
// 全维度已加载区块的房间天花灯（rainbow:bedrock_sea_lantern）分批换成不发光方块（rainbow:backroom_lamp_off）。
// 58 个房间结构的天花灯相对坐标完全一致：(3,5,3)(3,5,11)(11,5,3)(11,5,11)。
// 实测房间 y=0 地基直接压在 minBuildHeight 上（世界 -64），吊顶在相对 y=5，
// 因此灯的世界高度 = minBuildHeight + 5 = -59，玩家脚底在 -63。
// 削峰：每 tick 只处理 chunksPerTick 个区块；留灯比例按区块坐标确定性散列，补扫结果稳定。

const BACKROOM_POWER_LAMP_ON = 'rainbow:bedrock_sea_lantern'
const BACKROOM_POWER_LAMP_OFF = 'rainbow:backroom_lamp_off'
const BACKROOM_POWER_LAMP_POINTS = [[3, 3], [3, 11], [11, 3], [11, 11]]
const BACKROOM_POWER_LAMP_Y_OFFSET = 5
const BACKROOM_POWER_DEFAULTS = {
    radiusChunks: 12,
    keepPercent: 15,
    chunksPerTick: 24,
    restoreChunksPerTick: 48,
    reapplyTicks: 40
}

let backroomPowerErrors = {}

function backroomPowerLog(key, error) {
    let now = Date.now()
    if (backroomPowerErrors[key] != null && now - backroomPowerErrors[key] < 60000) return
    backroomPowerErrors[key] = now
    console.log('[后室事件][停电] ' + key + ': ' + error)
}

function backroomPowerPlayers(ctx) {
    let players = []
    for (let player of ctx.level.players) {
        if (player == null) continue
        try {
            if (String(player.getLevel().dimension) != 'backroomroguelike:backroom') continue
        } catch (error) {
            continue
        }
        players.push(player)
    }
    return players
}

function backroomPowerAnnounce(ctx, message, soundId) {
    for (let player of backroomPowerPlayers(ctx)) {
        try {
            player.tell(message)
            player.playNotifySound(soundId, 'players', 1, 1)
        } catch (error) {
            backroomPowerLog('广播', error)
        }
    }
}

// 按区块坐标做确定性散列，决定该房间是否留作应急照明。
function backroomPowerKeep(chunkX, chunkZ, keepPercent) {
    if (keepPercent <= 0) return false
    let mixed = (chunkX * 73856093) ^ (chunkZ * 19349663)
    let bucket = Math.abs(mixed) % 100
    return bucket < keepPercent
}

// 一次性诊断：记录服务端视角的玩家、灯层高度、区块加载与首个灯位方块，便于实机核对坐标推导。
function backroomPowerDiagnose(ctx) {
    try {
        let level = ctx.level
        let y = level.getMinBuildHeight() + BACKROOM_POWER_LAMP_Y_OFFSET
        let raw = level.players
        let rawCount = 0
        let firstDim = 'n/a'
        let firstX = 'n/a'
        let xProp = 'n/a'
        let centerX = 0
        let centerZ = 0
        for (let player of raw) {
            rawCount++
            if (rawCount > 1) continue
            try {
                firstDim = String(player.getLevel().dimension)
            } catch (error) {
                firstDim = 'err:' + error
            }
            try {
                firstX = String(player.getX())
                centerX = Math.floor(Number(player.getX())) >> 4
                centerZ = Math.floor(Number(player.getZ())) >> 4
            } catch (error) {
                firstX = 'err:' + error
            }
            try {
                xProp = String(player.x)
            } catch (error) {
                xProp = 'err:' + error
            }
        }
        let probePos = new BlockPos(centerX * 16 + 3, y, centerZ * 16 + 3)
        let loaded = 'n/a'
        try {
            loaded = String(level.hasChunkAt(probePos))
        } catch (error) {
            loaded = 'err:' + error
        }
        let blockId = 'n/a'
        try {
            let key = ForgeRegistries.BLOCKS.getKey(level.getBlockState(probePos).getBlock())
            blockId = key == null ? '' : String(key)
        } catch (error) {
            blockId = 'err:' + error
        }
        console.log('[后室事件][停电][诊断] 玩家数=' + rawCount + '，维度=' + firstDim + '，x=' + firstX +
            '，x属性=' + xProp + '，区块=' + centerX + ',' + centerZ + '，灯层y=' + y +
            '，已加载=' + loaded + '，方块=' + blockId)
    } catch (error) {
        console.log('[后室事件][停电][诊断] 失败: ' + error)
    }
}

// 两个方块状态只解析一次：setBlock 需要 BlockState，本版本 getBlockState 返回的是状态包装，
// 不能像事件里的 BlockContainerJS 那样直接 .set(id)。
let backroomPowerLampStateCache = null

function backroomPowerLampStates() {
    if (backroomPowerLampStateCache != null) return backroomPowerLampStateCache
    let on = null
    let off = null
    try {
        let onBlock = ForgeRegistries.BLOCKS.getValue(new ResourceLocation(BACKROOM_POWER_LAMP_ON))
        let offBlock = ForgeRegistries.BLOCKS.getValue(new ResourceLocation(BACKROOM_POWER_LAMP_OFF))
        if (onBlock != null) on = onBlock.defaultBlockState()
        if (offBlock != null) off = offBlock.defaultBlockState()
    } catch (error) {
        backroomPowerLog('解析灯方块状态', error)
    }
    backroomPowerLampStateCache = { on: on, off: off }
    return backroomPowerLampStateCache
}

// 单区块 4 盏灯；换向由 applyOff 决定。返回实际改动数量。
function backroomPowerApplyChunk(level, chunkX, chunkZ, y, applyOff) {
    let baseX = chunkX * 16
    let baseZ = chunkZ * 16
    let changed = 0
    let states = backroomPowerLampStates()
    let target = applyOff ? states.off : states.on
    let expected = applyOff ? BACKROOM_POWER_LAMP_ON : BACKROOM_POWER_LAMP_OFF
    if (target == null) return 0
    for (let point of BACKROOM_POWER_LAMP_POINTS) {
        let pos = new BlockPos(baseX + point[0], y, baseZ + point[1])
        let state = null
        try {
            state = level.getBlockState(pos)
        } catch (error) {
            backroomPowerLog('读取灯方块', error)
            continue
        }
        if (state == null) continue
        let id = ''
        try {
            let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
            id = key == null ? '' : String(key)
        } catch (error) {
            backroomPowerLog('读取方块 id', error)
            continue
        }
        if (id != expected) continue
        level.setBlock(pos, target, 3)
        changed++
    }
    return changed
}

// 游标 -> 相对区块偏移，按环形由近及远展开：玩家身边先断电，远处随后跟上。
// 环 r 覆盖 (2r+1)^2 个区块，第 r 环有 8r 个格子；r=0 是玩家所在区块。
function backroomPowerRingCell(cursor, radius) {
    let ring = 0
    while (ring < radius && (2 * ring + 1) * (2 * ring + 1) <= cursor) ring++
    if (ring == 0) return [0, 0]
    let ringStart = (2 * ring - 1) * (2 * ring - 1)
    let index = cursor - ringStart
    let edge = 2 * ring + 1
    if (index < edge) return [-ring + index, -ring]
    if (index < edge + 2 * ring) return [ring, -ring + 1 + (index - edge)]
    if (index < edge + 4 * ring) return [ring - 1 - (index - edge - 2 * ring), ring]
    return [-ring, ring - 1 - (index - edge - 4 * ring)]
}

// 覆盖所有在线玩家周围 radiusChunks 的区块（后室只加载玩家附近区块，等价于全维度已加载区块）。
// 游标存在事件私有状态里，跨 tick 续扫；一轮扫完返回 done=true 并把游标归零。
function backroomPowerSweep(ctx, amount, applyOff) {
    let level = ctx.level
    let y = level.getMinBuildHeight() + BACKROOM_POWER_LAMP_Y_OFFSET
    let players = backroomPowerPlayers(ctx)
    let radius = Math.max(0, Math.floor(backroomEventParam(ctx, 'radiusChunks', BACKROOM_POWER_DEFAULTS.radiusChunks)))
    let size = radius * 2 + 1
    let total = players.length * size * size
    if (total <= 0) return { done: true, changed: 0 }
    let cursor = Number(ctx.state.getInt('Cursor'))
    if (!Number.isFinite(cursor) || cursor < 0 || cursor >= total) cursor = 0
    let limit = Math.min(total, cursor + Math.max(1, Math.floor(amount)))
    let keepPercent = Math.min(100, Math.max(0,
        backroomEventParam(ctx, 'keepPercent', BACKROOM_POWER_DEFAULTS.keepPercent)))
    let changed = 0
    let loaded = 0
    while (cursor < limit) {
        let playerIndex = Math.floor(cursor / (size * size))
        let offset = cursor % (size * size)
        cursor++
        let player = players[playerIndex]
        if (player == null) continue
        let centerX = Math.floor(Number(player.getX())) >> 4
        let centerZ = Math.floor(Number(player.getZ())) >> 4
        let cell = backroomPowerRingCell(offset, radius)
        let chunkX = centerX + cell[0]
        let chunkZ = centerZ + cell[1]
        if (!level.hasChunkAt(new BlockPos(chunkX * 16, y, chunkZ * 16))) continue
        loaded++
        if (applyOff && backroomPowerKeep(chunkX, chunkZ, keepPercent)) continue
        changed += backroomPowerApplyChunk(level, chunkX, chunkZ, y, applyOff)
    }
    ctx.state.putInt('Cursor', cursor)
    if (cursor >= total) {
        ctx.state.putInt('Cursor', 0)
        return { done: true, changed: changed, loaded: loaded, total: total }
    }
    return { done: false, changed: changed, loaded: loaded, total: total }
}

global.backroomEventRegister({
    id: 'power_outage',
    durationTicks: 900,
    canStart(ctx) {
        // 熄灭灯方块没注册（startup 脚本未生效）时不触发，避免把灯换成空气。
        try {
            return ForgeRegistries.BLOCKS.containsKey(new ResourceLocation(BACKROOM_POWER_LAMP_OFF))
        } catch (error) {
            backroomPowerLog('检查熄灭灯方块', error)
            return false
        }
    },
    start(ctx) {
        ctx.state.putInt('Cursor', 0)
        ctx.state.putInt('CycleCount', 1)
        ctx.state.putInt('OffCount', 0)
        ctx.state.putInt('RestoreCount', 0)
        ctx.state.putLong('NextReapplyTick', 0)
        backroomPowerDiagnose(ctx)
        let result = backroomPowerSweep(ctx,
            backroomEventParam(ctx, 'chunksPerTick', BACKROOM_POWER_DEFAULTS.chunksPerTick), true)
        ctx.state.putInt('OffCount', result.changed)
        backroomPowerAnnounce(ctx, '电力中断：照明逐区熄灭，应急灯仍在运行', 'minecraft:block.beacon.deactivate')
        console.log('[后室事件][停电] 开始，首轮熄灭 ' + result.changed + ' 盏（区块 ' + result.total +
            '，已加载 ' + result.loaded + '）')
    },
    tick(ctx) {
        let tick = Number(ctx.tick)
        let cursor = Number(ctx.state.getInt('Cursor'))
        let reapplyTicks = Math.max(20, Math.floor(
            backroomEventParam(ctx, 'reapplyTicks', BACKROOM_POWER_DEFAULTS.reapplyTicks)))
        // 一轮扫完先空闲，隔 reapplyTicks 再补扫，覆盖期间新加载/重新生成的区块。
        if (cursor == 0) {
            let nextReapply = Number(ctx.state.getLong('NextReapplyTick'))
            if (Number.isFinite(nextReapply) && nextReapply > tick) return
            ctx.state.putLong('NextReapplyTick', tick + reapplyTicks)
        }
        let result = backroomPowerSweep(ctx,
            backroomEventParam(ctx, 'chunksPerTick', BACKROOM_POWER_DEFAULTS.chunksPerTick), true)
        if (result.changed > 0) {
            ctx.state.putInt('OffCount', Number(ctx.state.getInt('OffCount')) + result.changed)
        }
        if (result.done) {
            ctx.state.putInt('CycleCount', Number(ctx.state.getInt('CycleCount')) + 1)
            console.log('[后室事件][停电] 本轮扫描完成：本轮熄灭 ' + result.changed + '，累计 ' +
                ctx.state.getInt('OffCount') + '，已加载 ' + result.loaded)
        }
    },
    stop(ctx, reason) {
        ctx.state.putInt('Cursor', 0)
        let result = backroomPowerSweep(ctx,
            backroomEventParam(ctx, 'restoreChunksPerTick', BACKROOM_POWER_DEFAULTS.restoreChunksPerTick), false)
        ctx.state.putInt('RestoreCount', result.changed)
        if (reason != '本局结束') {
            backroomPowerAnnounce(ctx, '应急供电恢复：照明逐区点亮', 'minecraft:block.beacon.activate')
        }
        console.log('[后室事件][停电] 结束（' + reason + '），熄灭 ' + ctx.state.getInt('OffCount') +
            ' 盏，收尾已恢复 ' + result.changed + ' 盏')
        return result.done
    },
    restore(ctx) {
        let result = backroomPowerSweep(ctx,
            backroomEventParam(ctx, 'restoreChunksPerTick', BACKROOM_POWER_DEFAULTS.restoreChunksPerTick), false)
        ctx.state.putInt('RestoreCount', Number(ctx.state.getInt('RestoreCount')) + result.changed)
        if (result.done) {
            console.log('[后室事件][停电] 收尾完成，共恢复 ' + ctx.state.getInt('RestoreCount') + ' 盏')
        }
        return result.done
    }
})
