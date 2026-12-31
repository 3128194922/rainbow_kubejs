// MysticArtifacts 1.1.35 验收探针：服务端逐 tick 追踪鬼刀剑气 + 合法冷却连续发射。
// 仅测试用途，由 client_scripts/agent_test/ma115_probe.js 调用。
(function () {
    const MuramasaItem = Java.loadClass('com.uniye.mysticartifacts.item.impl.MuramasaItem')
    const KatanaState = Java.loadClass('com.uniye.mysticartifacts.item.impl.KatanaState')
    const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')

    let active = false
    let startTick = 0
    let records = {}
    let order = []
    let shots = []
    let burnRemaining = 0
    let lastFireTick = -999
    let lastSampleTick = -1
    let firedTotal = 0
    let traceTick = 0
    let traceLevel = null
    let tracePlayer = null
    let failedAttempts = 0

    function ghostWaves(level) {
        let list = []
        let it = level.getAllEntities().iterator()
        while (it.hasNext()) {
            let e = it.next()
            try {
                if (String(e.getClass().getName()).indexOf('KatanaSlashEntity') >= 0 && e.getStyle() === 1) {
                    list.push(e)
                }
            } catch (err) {
            }
        }
        return list
    }

    function round3(v) {
        return Math.round(Number(v) * 1000) / 1000
    }

    function snapshotWave(e, tick) {
        let tag = new CompoundTag()
        e.saveWithoutId(tag)
        return {
            tick: tick,
            x: round3(e.getX()),
            y: round3(e.getY()),
            z: round3(e.getZ()),
            travelled: round3(tag.getDouble('Travelled')),
            fade: Number(e.getFadeAge())
        }
    }

    function finishRecord(rec, tick) {
        rec.ended = true
        rec.endTick = tick
        rec.aliveTicks = tick - rec.firstTick
        let last = rec.samples.length > 0 ? rec.samples[rec.samples.length - 1] : null
        let reason = 'unknown'
        if (last != null) {
            rec.last = last
            rec.moved = Math.abs(last.x - rec.spawn.x) + Math.abs(last.y - rec.spawn.y) + Math.abs(last.z - rec.spawn.z)
            if (last.fade >= 0) {
                if (last.travelled >= 11.99) {
                    reason = 'range_end_fade'
                } else if (last.travelled <= 0.001 && rec.moved < 0.001) {
                    reason = 'spawn_overlap_or_blocked_fade'
                } else {
                    reason = 'wall_hit_fade'
                }
            } else {
                reason = 'removed_without_fade'
            }
        }
        rec.reason = reason
        try {
            rec.removalReason = String(rec.entity.getRemovalReason())
        } catch (err) {
            rec.removalReason = 'unavailable'
        }
        rec.entity = null
    }

    let tickSeen = false
    PlayerEvents.tick(function (event) {
        if (!active) {
            return
        }
        let player = event.player
        if (player == null) {
            return
        }
        let level = player.level
        if (level == null || level.isClientSide()) {
            return
        }
        if (!tickSeen) {
            tickSeen = true
            console.info('MA115_TRACE_TICK1')
        }
        traceTick++
        let tick = traceTick
        if (tick === lastSampleTick) {
            return
        }
        lastSampleTick = tick

        // 1) 每 tick 采样所有存活的鬼刀剑气
        let current = ghostWaves(level)
        let currentIds = {}
        for (let i = 0; i < current.length; i++) {
            let e = current[i]
            let id = String(Number(e.getId()))
            currentIds[id] = true
            let rec = records[id]
            if (rec == null) {
                rec = {
                    id: Number(id),
                    firstTick: tick,
                    spawn: null,
                    samples: [],
                    ended: false
                }
                records[id] = rec
                order.push(id)
            }
            let snap = snapshotWave(e, tick)
            if (rec.spawn == null) {
                rec.spawn = snap
            }
            rec.samples.push(snap)
            rec.entity = e
        }
        // 2) 检测本 tick 消失的剑气并归档移除原因
        for (let k = 0; k < order.length; k++) {
            let id = order[k]
            let rec = records[id]
            if (!rec.ended && !currentIds[id]) {
                finishRecord(rec, tick)
            }
        }

        // 3) 按真实冷却可发射即发射（合法攻击冷却，内部 tick 间隔 >=5）
        if (burnRemaining > 0 && tick >= lastFireTick + 5) {
            let stack = player.getMainHandItem()
            if (stack == null) {
                return
            }
            if (!KatanaState.isOpen(stack, level)) {
                KatanaState.openGhost(stack, level)
            }
            if (KatanaState.getEnergy(stack) <= 0) {
                KatanaState.setEnergy(stack, KatanaState.maxCharge())
            }
            let energyBefore = KatanaState.getEnergy(stack)
            let ok = MuramasaItem.fireGhostSlash(player)
            if (ok) {
                let afterStack = player.getMainHandItem()
                let energyAfter = KatanaState.getEnergy(afterStack)
                shots.push({
                    index: shots.length,
                    tick: tick,
                    gap: shots.length === 0 ? 0 : tick - lastFireTick,
                    success: true,
                    energyBefore: energyBefore,
                    energyAfter: energyAfter
                })
                firedTotal++
                burnRemaining--
                lastFireTick = tick
            } else {
                failedAttempts++
            }
        }
    })

    function summary() {
        let recList = []
        let reasons = {}
        let minAlive = 999999
        let maxAlive = 0
        let movedCount = 0
        let zeroTravelled = 0
        let maxTravelled = 0
        for (let i = 0; i < order.length; i++) {
            let rec = records[order[i]]
            let out = {
                id: rec.id,
                firstTick: rec.firstTick,
                endTick: rec.endTick,
                aliveTicks: rec.aliveTicks,
                spawn: rec.spawn,
                last: rec.last,
                reason: rec.reason,
                removalReason: rec.removalReason,
                moved: rec.moved,
                sampleCount: rec.samples.length,
                samples: rec.samples
            }
            recList.push(out)
            reasons[rec.reason] = (reasons[rec.reason] || 0) + 1
            if (rec.aliveTicks < minAlive) minAlive = rec.aliveTicks
            if (rec.aliveTicks > maxAlive) maxAlive = rec.aliveTicks
            if (rec.moved > 0.5) movedCount++
            if (rec.last != null) {
                if (rec.last.travelled <= 0.001) zeroTravelled++
                if (rec.last.travelled > maxTravelled) maxTravelled = rec.last.travelled
            }
        }
        let successCount = 0
        let minGap = 999
        let maxGap = 0
        let gaps = []
        for (let i = 0; i < shots.length; i++) {
            if (shots[i].success) successCount++
            if (i > 0) {
                gaps.push(shots[i].gap)
                if (shots[i].gap < minGap) minGap = shots[i].gap
                if (shots[i].gap > maxGap) maxGap = shots[i].gap
            }
        }
        return {
            startTick: startTick,
            endTick: lastSampleTick,
            spawnedShotsAttempted: shots.length,
            successCount: successCount,
            wavesTracked: recList.length,
            minAliveTicks: recList.length === 0 ? -1 : minAlive,
            maxAliveTicks: maxAlive,
            movedCount: movedCount,
            zeroTravelledCount: zeroTravelled,
            maxTravelled: maxTravelled,
            reasons: reasons,
            fireGaps: gaps,
            minGap: minGap === 999 ? -1 : minGap,
            maxGap: maxGap,
            failedAttempts: failedAttempts,
            shots: shots
        }
    }

    function writeTrace() {
        let payload = {
            summary: summary(),
            waves: order.map(function (id) {
                let r = records[id]
                return {
                    id: r.id, firstTick: r.firstTick, endTick: r.endTick, aliveTicks: r.aliveTicks,
                    spawn: r.spawn, last: r.last, reason: r.reason, removalReason: r.removalReason,
                    moved: r.moved, sampleCount: r.samples.length, samples: r.samples
                }
            })
        }
        console.info('MA115_TRACE_JSON ' + JSON.stringify(payload))
    }

    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands, arguments: Arguments } = event
        event.register(Commands.literal('ma115_trace')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('start').executes(function (ctx) {
                try {
                    traceLevel = ctx.source.level
                    tracePlayer = ctx.source.playerOrException
                    active = true
                    traceTick = 0
                    tickSeen = false
                    let tick = 0
                    startTick = 0
                    records = {}
                    order = []
                    shots = []
                    burnRemaining = 20
                    firedTotal = 0
                    failedAttempts = 0
                    lastFireTick = tick - 5
                    lastSampleTick = -1
                    console.info('MA115_TRACE_STARTED tick=' + tick)
                    return 1
                } catch (err) {
                    console.info('MA115_TRACE_START_ERR ' + err)
                    ctx.source.sendSuccess(Java.loadClass('net.minecraft.network.chat.Component').literal('start failed ' + err), false)
                    return 0
                }
            }))
            .then(Commands.literal('dump').executes(function (ctx) {
                writeTrace()
                active = false
                ctx.source.sendSuccess(Java.loadClass('net.minecraft.network.chat.Component')
                    .literal('ma115 trace written'), false)
                return 1
            }))
        )
        event.register(Commands.literal('ma115_axe')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('hit')
                .then(Commands.argument('tag', Arguments.STRING.create(event)).executes(function (ctx) {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let tag = String(Arguments.STRING.getResult(ctx, 'tag'))
                    let it = level.getAllEntities().iterator()
                    while (it.hasNext()) {
                        let e = it.next()
                        try {
                            if (e != null && e.isAlive() && e.getTags().contains(tag)) {
                                try {
                                    player.attack(e)
                                } catch (hitErr) {
                                    console.info('MA115_AXE_ERR ' + hitErr)
                                    return 0
                                }
                                return 1
                            }
                        } catch (err) {
                        }
                    }
                    return 0
                })))
        )
    })
})()
