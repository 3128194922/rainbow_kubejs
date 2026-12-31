// MysticArtifacts 1.1.37 验收探针（服务端）：重斧真实近战入口、创造目标标记、鬼刀剑气逐 tick 追踪。
// 仅测试用途，由 client_scripts/agent_test/ma137_probe.js 调用。
(function () {
    const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
    const Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
    const HeavyAxeEvents = Java.loadClass('com.uniye.mysticartifacts.event.HeavyAxeEvents')

    // ---------- 鬼刀剑气追踪 ----------
    let traceActive = false
    let traceTick = 0
    let records = {}
    let order = []
    let lastSampleTick = -1

    function round3(v) {
        return Math.round(Number(v) * 1000) / 1000
    }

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
        rec.last = last
        if (last != null) {
            rec.maxTravelled = 0
            for (let i = 0; i < rec.samples.length; i++) {
                if (rec.samples[i].travelled > rec.maxTravelled) rec.maxTravelled = rec.samples[i].travelled
            }
            rec.reason = last.fade >= 0 ? 'fade' : 'removed_without_fade'
        }
        rec.entity = null
    }

    PlayerEvents.tick(function (event) {
        if (!traceActive) {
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
        traceTick++
        let tick = traceTick
        if (tick === lastSampleTick) {
            return
        }
        lastSampleTick = tick
        let current = ghostWaves(level)
        let seen = {}
        for (let i = 0; i < current.length; i++) {
            let e = current[i]
            let id = String(Number(e.getId()))
            seen[id] = true
            let rec = records[id]
            if (rec == null) {
                rec = { id: Number(id), firstTick: tick, samples: [], ended: false }
                records[id] = rec
                order.push(id)
            }
            rec.samples.push(snapshotWave(e, tick))
        }
        for (let k = 0; k < order.length; k++) {
            let id = order[k]
            let rec = records[id]
            if (!rec.ended && !seen[id]) {
                finishRecord(rec, tick)
            }
        }
    })

    function traceSummary() {
        let waves = []
        let maxTravelled = 0
        for (let i = 0; i < order.length; i++) {
            let r = records[order[i]]
            if (!r.ended) {
                finishRecord(r, lastSampleTick)
            }
            let last = r.last
            waves.push({
                id: r.id, firstTick: r.firstTick, endTick: r.endTick, aliveTicks: r.aliveTicks,
                spawn: r.samples.length > 0 ? r.samples[0] : null,
                last: last, maxTravelled: r.maxTravelled, reason: r.reason,
                sampleCount: r.samples.length, samples: r.samples
            })
            if (r.maxTravelled > maxTravelled) maxTravelled = r.maxTravelled
        }
        return {
            wavesTracked: waves.length,
            maxTravelled: maxTravelled,
            waves: waves
        }
    }

    function writeTrace() {
        console.info('MA137_TRACE_JSON ' + JSON.stringify(traceSummary()))
    }

    // ---------- 命令 ----------
    function findTagged(level, tag) {
        let it = level.getAllEntities().iterator()
        while (it.hasNext()) {
            let e = it.next()
            try {
                if (e.isAlive() && e.getTags().contains(tag)) {
                    return e
                }
            } catch (err) {
            }
        }
        return null
    }

    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands, arguments: Arguments } = event

        event.register(Commands.literal('ma137_trace')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('start').executes(function (ctx) {
                traceActive = true
                traceTick = 0
                lastSampleTick = -1
                records = {}
                order = []
                console.info('MA137_TRACE_STARTED')
                return 1
            }))
            .then(Commands.literal('dump').executes(function (ctx) {
                writeTrace()
                traceActive = false
                return 1
            }))
        )

        event.register(Commands.literal('ma137_flag')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('reset').executes(function (ctx) {
                let player = ctx.source.playerOrException
                let data = player.getPersistentData()
                data.remove('FlagSpearLastSwingTick')
                data.remove('FlagSpearLastSwingStage')
                console.info('MA137_FLAG_COMBO_RESET')
                return 1
            }))
        )

        event.register(Commands.literal('ma137_axe')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('hit')
                .then(Commands.argument('tag', Arguments.STRING.create(event)).executes(function (ctx) {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let tag = String(Arguments.STRING.getResult(ctx, 'tag'))
                    let e = findTagged(level, tag)
                    if (e == null) {
                        console.info('MA137_AXE_HIT missing=' + tag)
                        return 0
                    }
                    player.attack(e)
                    console.info('MA137_AXE_HIT tag=' + tag + ' ok=true')
                    return 1
                })))
            .then(Commands.literal('hitground')
                .then(Commands.argument('tag', Arguments.STRING.create(event)).executes(function (ctx) {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let tag = String(Arguments.STRING.getResult(ctx, 'tag'))
                    let e = findTagged(level, tag)
                    if (e == null) {
                        console.info('MA137_AXE_HITGROUND missing=' + tag)
                        return 0
                    }
                    player.attack(e)
                    // 同一 tick 清除击飞速度：目标从未离地，用于验证“未离地不补伤”
                    e.setDeltaMovement(Vec3.ZERO)
                    e.hurtMarked = true
                    console.info('MA137_AXE_HITGROUND tag=' + tag + ' ok=true')
                    return 1
                })))
            .then(Commands.literal('marktagged')
                .then(Commands.argument('tag', Arguments.STRING.create(event)).executes(function (ctx) {
                    let level = ctx.source.level
                    let tag = String(Arguments.STRING.getResult(ctx, 'tag'))
                    let e = findTagged(level, tag)
                    if (e == null) {
                        return 0
                    }
                    HeavyAxeEvents.markLaunched(e, level)
                    console.info('MA137_AXE_MARKTAGGED tag=' + tag + ' marker=' + e.getPersistentData().contains('mysticartifacts:heavy_axe_fall_until'))
                    return 1
                })))
            .then(Commands.literal('markplayer').executes(function (ctx) {
                let player = ctx.source.playerOrException
                let level = ctx.source.level
                HeavyAxeEvents.markLaunched(player, level)
                console.info('MA137_AXE_MARKPLAYER marker=' + player.getPersistentData().contains('mysticartifacts:heavy_axe_fall_until'))
                return 1
            }))
        )
    })
})()
