/*
 * MysticArtifacts 1.1.42 重斧击飞/空中旋转隔离实机验收探针（runId 前缀 pwsp-heavy-spin-）。
 * 覆盖：僵尸/骷髅/四足/玩家(FakePlayer 攻击真实玩家)击飞、空中再次命中、同时击飞多个、
 * 撞墙、低顶棚、水中/超时、击飞中死亡、普通武器不触发、落地伤害不重复、连续击飞无残留、
 * 客户端旋转状态与服务端同步、连续截图。
 * 若参考模组 creaturefeature 已加载，则用同一套脚本额外运行参考重斧 creaturefeature:heavy_axe 作对照。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-heavy-spin-') !== 0) {
        return
    }

    const TAG_ALL = 'maha'
    const FALL_TAG = 'mysticartifacts:heavy_axe_fall_until'
    const AXE_PORT = 'mysticartifacts:heavy_axe'
    const AXE_REF = 'creaturefeature:heavy_axe'
    const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
    const HeavyAxeLaunchEvents = Java.loadClass('com.uniye.mysticartifacts.event.HeavyAxeLaunchEvents')
    const HeavyAxeSpinClientState = Java.loadClass('com.uniye.mysticartifacts.client.HeavyAxeSpinClientState')
    const HeavyAxeLaunchPhysics = Java.loadClass('com.uniye.mysticartifacts.item.impl.HeavyAxeLaunchPhysics')
    const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const CameraType = Java.loadClass('net.minecraft.client.CameraType')

    let page = null
    let stage = 'startup'
    let results = {}
    let shortId = probeRunId.substring(probeRunId.lastIndexOf('-') + 1)

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MAHA] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) {
            throw new Error(message)
        }
    }

    function r2(v) { return Math.round(Number(v) * 100) / 100 }
    function r3(v) { return Math.round(Number(v) * 1000) / 1000 }
    function r4(v) { return Math.round(Number(v) * 10000) / 10000 }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MAHA] FAILED ' + detail)
        try {
            console.error('[PW-MAHA] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (stackError) {
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('maha-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 120 : waitMs)
        })
    }

    function commandFast(text) {
        return page.chat().command(text)
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function server() {
        let integrated = mc().getSingleplayerServer()
        if (integrated == null) {
            throw new Error('integrated server is null')
        }
        return integrated
    }

    function serverPlayer() {
        let player = server().getPlayerList().getPlayer(mc().player.uuid)
        if (player == null) {
            throw new Error('server player is null')
        }
        return player
    }

    function serverLevel() {
        return server().overworld()
    }

    function clientLevel() {
        return mc().level
    }

    let referenceChecked = false
    let referenceCached = false
    function referenceAvailable() {
        if (referenceChecked) {
            return referenceCached
        }
        referenceChecked = true
        try {
            Java.loadClass('net.atired.creaturefeature.items.HeavyAxeItem')
            referenceCached = true
            return true
        } catch (err) {
            console.info('[MAHA-REF] class check failed: ' + String(err))
        }
        try {
            let stack = Item.of(AXE_REF)
            referenceCached = stack != null && !stack.isEmpty()
        } catch (err) {
            console.info('[MAHA-REF] item check failed: ' + String(err))
        }
        return referenceCached
    }

    function recordName(name) {
        return 'ma' + shortId + '_' + name
    }

    function forgeData(entity) {
        let tag = new CompoundTag()
        entity.saveWithoutId(tag)
        if (tag.contains('ForgeData')) {
            return tag.getCompound('ForgeData')
        }
        return new CompoundTag()
    }

    function hasForgeTag(entity, key) {
        try {
            return Boolean(forgeData(entity).contains(key))
        } catch (err) {
            return false
        }
    }

    function rotationOf(entity) {
        try {
            let tag = new CompoundTag()
            entity.saveWithoutId(tag)
            if (tag.contains('Rotation')) {
                let list = tag.getList('Rotation', 5)
                return { yaw: r2(list.getFloat(0)), pitch: r2(list.getFloat(1)) }
            }
        } catch (err) {
            console.info('[MAHA-ROT-ERR] ' + String(err))
        }
        return null
    }

    function findTagged(tag) {
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity.isAlive() && entity.getTags().contains(tag)) {
                    return entity
                }
            } catch (err) {
            }
        }
        return null
    }

    function findAnyTagged(tag) {
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity.getTags().contains(tag)) {
                    return entity
                }
            } catch (err) {
            }
        }
        return null
    }

    function serverSnap(tag) {
        let e = findTagged(tag)
        if (e == null) {
            return null
        }
        return serverSnapEntity(e)
    }

    function serverSnapEntity(e) {
        if (e == null) {
            return null
        }
        let rec = {}
        rec.id = Number(e.getId())
        rec.x = r4(e.getX())
        rec.y = r4(e.getY())
        rec.z = r4(e.getZ())
        rec.onGround = Boolean(e.onGround())
        rec.alive = Boolean(e.isAlive())
        rec.hp = r3(e.getHealth())
        try {
            rec.amped = Boolean(HeavyAxeLaunchEvents.isAmped(e))
        } catch (err) {
            console.info('[MAHA-SNAP-ERR] amped ' + String(err))
            rec.amped = false
        }
        try {
            rec.marker = hasForgeTag(e, FALL_TAG)
        } catch (err) {
            console.info('[MAHA-SNAP-ERR] marker ' + String(err))
            rec.marker = false
        }
        return rec
    }

    let ceNullLogged = false
    function clientSnap(id) {
        try {
            let eid = Number(id) | 0
            let ce = clientLevel().getEntity(eid)
            if (ce == null) {
                if (!ceNullLogged) {
                    ceNullLogged = true
                    console.info('[MAHA-CE-NULL] id=' + id + ' eid=' + eid + ' level=' + String(clientLevel()))
                }
                return null
            }
            return {
                x: r4(ce.getX()), y: r4(ce.getY()), z: r4(ce.getZ()),
                onGround: Boolean(ce.onGround()),
                spin: Boolean(HeavyAxeSpinClientState.isSpinning(Number(id)))
            }
        } catch (err) {
            return { err: String(err) }
        }
    }

    function clientSpin(id) {
        try {
            return Boolean(HeavyAxeSpinClientState.isSpinning(Number(id)))
        } catch (err) {
            return false
        }
    }

    function setupBase() {
        return command('gamerule doDaylightCycle false', 40)
            .then(function () { return command('gamerule doWeatherCycle false', 40) })
            .then(function () { return command('gamerule doMobSpawning false', 40) })
            .then(function () { return command('gamerule mobGriefing false', 40) })
            .then(function () { return command('gamerule naturalRegeneration false', 40) })
            .then(function () { return command('gamemode survival @s', 60) })
            .then(function () { return command('effect clear @s', 60) })
            .then(function () { return command('effect give @s minecraft:instant_health 1 10 true', 60) })
            .then(function () { return command('effect give @s minecraft:resistance 30 2 true', 80) })
            .then(function () { return command('clear @s', 60) })
            .then(function () { return command('tag @s remove maha_target', 40) })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 80) })
            .then(function () { return command('kill @e[type=minecraft:item]', 60) })
            .then(function () { return command('fill -14 148 -6 14 148 60 minecraft:stone', 100) })
            .then(function () { return command('fill -14 149 -6 14 149 60 minecraft:stone', 100) })
            .then(function () { return command('fill -14 150 -6 14 168 26 minecraft:air', 100) })
            .then(function () { return command('fill -14 150 27 14 168 60 minecraft:air', 100) })
            .then(function () { return command('time set midnight', 50) })
            .then(function () { return command('weather clear', 50) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 160) })
    }

    function summon(kind, tag, x, y, z, extraNbt) {
        let nbt = '{Silent:1b,NoAI:0b,PersistenceRequired:1b,Invulnerable:0b,Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f' +
            (extraNbt ? ',' + extraNbt : '') + '}'
        return command('summon minecraft:' + kind + ' ' + x + ' ' + y + ' ' + z + ' ' + nbt, 180)
    }

    function equip(itemId) {
        return command('item replace entity @s weapon.mainhand with ' + itemId + ' 1', 150)
    }

    function pollFlight(tag, totalMs, stepMs, tag2) {
        let out = []
        let steps = Math.max(1, Math.round(totalMs / stepMs))
        let step = 0
        function next() {
            if (step >= steps) {
                return page.waitForTimeout(1).then(function () { return out })
            }
            let idx = step
            step++
            return page.waitForTimeout(stepMs).then(function () {
                let rec = { t: idx * stepMs }
                let se = findTagged(tag)
                if (se != null) {
                    rec.id = Number(se.getId())
                    rec.s = serverSnapEntity(se)
                    rec.c = clientSnap(rec.id)
                } else {
                    rec.gone = true
                }
                if (tag2 != null) {
                    let se2 = findTagged(tag2)
                    if (se2 != null) {
                        rec.id2 = Number(se2.getId())
                        rec.s2 = serverSnapEntity(se2)
                        rec.c2 = clientSnap(rec.id2)
                    }
                }
                out.push(rec)
                return next()
            })
        }
        return next()
    }

    function allFinite(values) {
        for (let i = 0; i < values.length; i++) {
            if (!Number.isFinite(values[i])) {
                return false
            }
        }
        return true
    }

    function analyzePoll(info) {
        let poll = info.poll || []
        let before = info.before
        let maxY = -1e9
        let maxZ = -1e9
        let maxHoriz = 0
        let sawAmp = false
        let sawClientSpin = false
        let sawClientNonZeroVel = false
        let sawNaN = false
        let spinDrops = 0
        let spinSeen = false
        let clientSpinMatches = 0
        let clientSpinChecked = 0
        for (let i = 0; i < poll.length; i++) {
            let q = poll[i]
            if (q.s != null) {
                if (!allFinite([q.s.x, q.s.y, q.s.z])) {
                    sawNaN = true
                }
                if (q.s.y > maxY) maxY = q.s.y
                if (q.s.z > maxZ) maxZ = q.s.z
                let dx = q.s.x - before.x
                let dz = q.s.z - before.z
                let h = Math.sqrt(dx * dx + dz * dz)
                if (h > maxHoriz) maxHoriz = h
                if (q.s.amped) sawAmp = true
            }
            if (q.c != null && q.c.err == null) {
                if (!allFinite([q.c.x, q.c.y, q.c.z])) {
                    sawNaN = true
                }
                if (q.c.spin) {
                    sawClientSpin = true
                    spinSeen = true
                } else if (spinSeen && q.s != null && q.s.amped && q.s.alive) {
                    spinDrops++
                }
                if (q.s != null) {
                    clientSpinChecked++
                    if (Boolean(q.s.amped) === Boolean(q.c.spin)) {
                        clientSpinMatches++
                    }
                }
            }
        }
        return {
            maxY: maxY, rise: maxY - before.y, maxZ: maxZ, maxHorizontal: maxHoriz,
            sawAmp: sawAmp, sawClientSpin: sawClientSpin, sawClientNonZeroVel: sawClientNonZeroVel,
            sawNaN: sawNaN, spinDrops: spinDrops,
            clientSpinChecked: clientSpinChecked, clientSpinMatches: clientSpinMatches
        }
    }

    function verifyLaunch(name, info, opts) {
        opts = opts || {}
        check(info.before != null, name + ': target missing before hit')
        let a = analyzePoll(info)
        info.analysis = a
        check(!a.sawNaN, name + ': NaN/Inf detected in server or client motion')
        check(a.rise >= (opts.minRise == null ? 0.5 : opts.minRise), name + ': target did not rise enough: ' + r3(a.rise))
        check(a.maxHorizontal >= (opts.minHorizontal == null ? 0.5 : opts.minHorizontal),
            name + ': target did not travel horizontally enough: ' + r3(a.maxHorizontal))
        if (opts.maxZ != null) {
            check(a.maxZ <= opts.maxZ, name + ': target passed through obstacle: maxZ=' + r3(a.maxZ))
        }
        if (opts.maxRise != null) {
            check(a.rise <= opts.maxRise, name + ': target rose through ceiling: rise=' + r3(a.rise))
        }
        if (opts.expectSpin !== false) {
            check(a.sawAmp, name + ': server amped state was never observed')
            if (opts.item == null || opts.item === AXE_PORT) {
                let diag = ''
                if (!a.sawClientSpin) {
                    let firstC = null
                    let missing = 0
                    for (let pi = 0; pi < (info.poll || []).length; pi++) {
                        let pq = info.poll[pi]
                        if (pq.c == null) missing++
                        else if (firstC == null) firstC = pq.c
                    }
                    diag = ' checked=' + a.clientSpinChecked + ' matches=' + a.clientSpinMatches +
                        ' missingClient=' + missing + ' firstC=' + JSON.stringify(firstC) +
                        ' stateSize=' + HeavyAxeSpinClientState.trackedCount()
                }
                check(a.sawClientSpin, name + ': client spin state was never observed;' + diag)
                check(a.clientSpinMatches >= a.clientSpinChecked - 2,
                    name + ': client spin state diverged from server (' + a.clientSpinMatches + '/' + a.clientSpinChecked + ')')
                check(a.spinDrops === 0, name + ': client spin dropped during flight count=' + a.spinDrops)
            }
        } else {
            check(!a.sawAmp, name + ': amped state unexpectedly set')
            check(!a.sawClientSpin, name + ': client spin unexpectedly set')
        }
        if (info.after != null) {
            check(!info.after.amped, name + ': amped state not cleared at end')
            check(clientSpin(info.after.id) === false || clientSpin(info.before.id) === false,
                name + ': client spin not cleared at end')
            check(!info.after.marker, name + ': fall marker not cleared at end')
        }
        if (opts.minDrop != null) {
            let drop = info.before.hp - (info.after == null ? 0 : info.after.hp)
            info.drop = r3(drop)
            check(drop >= opts.minDrop && drop <= opts.maxDrop,
                name + ': unexpected total health drop ' + r3(drop) + ' not in [' + opts.minDrop + ',' + opts.maxDrop + ']')
        }
    }

    function launchScenario(name, itemId, kind, opts) {
        opts = opts || {}
        stage = 'scenario-' + name
        let tag = 't_' + name
        let recName = recordName(name)
        let info = { name: name, item: itemId, kind: kind, tag: tag, poll: [] }
        let spawn = opts.spawn == null ? [0.5, 150, 2.4] : opts.spawn
        let chain = setupBase()
        if (opts.setup != null) {
            for (let i = 0; i < opts.setup.length; i++) {
                let cmd = opts.setup[i]
                chain = chain.then(function () { return command(cmd, 140) })
            }
        }
        chain = chain
            .then(function () {
                return summon(kind, tag, spawn[0], spawn[1], spawn[2], opts.extraNbt)
            })
            .then(function () { return equip(itemId) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(opts.cooldownMs == null ? 250 : opts.cooldownMs) })
            .then(function () {
                let e = findTagged(tag)
                check(e != null, 'target missing before hit: ' + tag)
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + recName)
            })
            .then(function () { return pollFlight(tag, opts.pollMs == null ? 2500 : opts.pollMs, 50) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(opts.postWaitMs == null ? 1000 : opts.postWaitMs)
            })
            .then(function () {
                info.after = serverSnap(tag)
                return command('maha_axe flush ' + recName, 120)
            })
            .then(function () {
                if (opts.verify !== false) {
                    info.analysis = analyzePoll(info)
                    info.finalClientSpin = info.before == null ? null : clientSpin(info.before.id)
                }
                results[name] = info
                record('heavy-spin-' + name, JSON.stringify({
                    item: itemId, kind: kind,
                    rise: info.analysis == null ? null : r3(info.analysis.rise),
                    maxHorizontal: info.analysis == null ? null : r3(info.analysis.maxHorizontal),
                    drop: info.before != null && info.after != null ? r3(info.before.hp - info.after.hp) : null,
                    sawClientSpin: info.analysis == null ? null : info.analysis.sawClientSpin,
                    after: info.after,
                    finalClientSpin: info.finalClientSpin
                }))
                if (opts.verify !== false) {
                    verifyLaunch(name, info, Object.assign({ item: itemId }, opts))
                }
                return command('kill @e[tag=' + tag + ']', 60)
            })
        return chain
    }

    // ---------------- 特殊场景 ----------------

    function airRehitScenario() {
        stage = 'scenario-air-rehit'
        let tag = 't_air'
        let rec1 = recordName('air1')
        let rec2 = recordName('air2')
        let info = { name: 'air_rehit', tag: tag, poll: [] }
        return setupBase()
            .then(function () { return summon('pig', tag, 0.5, 150, 2.4, null) })
            .then(function () { return equip(AXE_PORT) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + rec1)
            })
            .then(function () { return page.waitForTimeout(450) })
            .then(function () {
                info.mid = serverSnap(tag)
                info.midSpin = info.mid == null ? false : clientSpin(info.mid.id)
                check(info.mid != null && info.mid.y > 151.0, 'target should be airborne before second hit: ' + (info.mid == null ? null : info.mid.y))
                return commandFast('maha_axe hitforce ' + tag + ' ' + rec2)
            })
            .then(function () { return page.waitForTimeout(120) })
            .then(function () {
                info.afterSecond = serverSnap(tag)
                return pollFlight(tag, 3200, 50)
            })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(900)
            })
            .then(function () {
                info.after = serverSnap(tag)
                return command('maha_axe flush ' + rec1, 80)
            })
            .then(function () { return command('maha_axe flush ' + rec2, 100) })
            .then(function () {
                let a = analyzePoll(info)
                info.analysis = a
                check(a.sawAmp && a.sawClientSpin, 'air rehit: spin never observed')
                check(a.spinDrops === 0, 'air rehit: spin dropped during continuous flight count=' + a.spinDrops)
                check(info.mid.amped && info.midSpin, 'air rehit: spin not active before second hit, amp=' + info.mid.amped + ' spin=' + info.midSpin)
                check(info.afterSecond != null && info.afterSecond.amped, 'air rehit: second hit did not refresh amped state: ' + JSON.stringify(info.afterSecond))
                check(!a.sawNaN, 'air rehit: NaN detected')
                check(info.after != null, 'air rehit: target missing after landing')
                check(!info.after.amped && !info.after.marker, 'air rehit: state not cleared')
                check(a.rise > 5.0, 'air rehit: rise too small ' + a.rise)
                let drop = info.before.hp - info.after.hp
                info.drop = r3(drop)
                check(drop > 25.0, 'air rehit: damage too small ' + drop)
                results.air_rehit = info
                record('heavy-spin-air-rehit', JSON.stringify({
                    mid: info.mid, afterSecond: info.afterSecond, after: info.after,
                    rise: r3(a.rise), maxHorizontal: r3(a.maxHorizontal), drop: info.drop
                }))
                return command('kill @e[tag=' + tag + ']', 60)
            })
    }

    function multiScenario() {
        stage = 'scenario-multi'
        let tagA = 't_multi_a'
        let tagB = 't_multi_b'
        let recA = recordName('multi_a')
        let recB = recordName('multi_b')
        let info = { name: 'multi', poll: [] }
        return setupBase()
            .then(function () { return summon('pig', tagA, 0.5, 150, 2.4, null) })
            .then(function () { return summon('pig', tagB, 2.0, 150, 2.4, null) })
            .then(function () { return equip(AXE_PORT) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.beforeA = serverSnap(tagA)
                info.beforeB = serverSnap(tagB)
                return commandFast('maha_axe hitmulti ' + tagA + ' ' + recA + ' ' + tagB + ' ' + recB)
            })
            .then(function () { return pollFlight(tagA, 3000, 50, tagB) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(1100)
            })
            .then(function () {
                info.afterA = serverSnap(tagA)
                info.afterB = serverSnap(tagB)
                return command('maha_axe flush ' + recA, 80)
            })
            .then(function () { return command('maha_axe flush ' + recB, 100) })
            .then(function () {
                let sawA = false, sawB = false, sawSpinA = false, sawSpinB = false, nan = false
                let maxYA = 0, maxYB = 0, maxZA = 0, maxZB = 0
                for (let i = 0; i < info.poll.length; i++) {
                    let q = info.poll[i]
                    if (q.s != null) {
                        if (!allFinite([q.s.x, q.s.y, q.s.z])) nan = true
                        if (q.s.amped) sawA = true
                        if (q.s.y > maxYA) maxYA = q.s.y
                        if (q.s.z > maxZA) maxZA = q.s.z
                    }
                    if (q.c != null) {
                        if (q.c.spin) sawSpinA = true
                    }
                    if (q.s2 != null) {
                        if (!allFinite([q.s2.x, q.s2.y, q.s2.z])) nan = true
                        if (q.s2.amped) sawB = true
                        if (q.s2.y > maxYB) maxYB = q.s2.y
                        if (q.s2.z > maxZB) maxZB = q.s2.z
                    }
                    if (q.c2 != null) {
                        if (q.c2.spin) sawSpinB = true
                    }
                }
                info.summary = {
                    riseA: r3(maxYA - info.beforeA.y), riseB: r3(maxYB - info.beforeB.y),
                    maxZA: r3(maxZA), maxZB: r3(maxZB),
                    ampA: sawA, ampB: sawB, spinA: sawSpinA, spinB: sawSpinB,
                    afterA: info.afterA, afterB: info.afterB
                }
                check(!nan, 'multi: NaN detected')
                check(sawA && sawB, 'multi: not both targets amped')
                check(sawSpinA && sawSpinB, 'multi: not both client spin states set')
                check(maxYA - info.beforeA.y > 5.0 && maxYB - info.beforeB.y > 5.0, 'multi: both targets must rise')
                check(maxZA > 8.0 && maxZB > 8.0, 'multi: both targets must travel horizontally')
                check(!info.afterA.amped && !info.afterB.amped, 'multi: amped not cleared')
                check(!info.afterA.marker && !info.afterB.marker, 'multi: marker not cleared')
                check(info.beforeA.hp - info.afterA.hp > 20.0 && info.beforeB.hp - info.afterB.hp > 20.0,
                    'multi: landing damage missing for one target')
                check(!clientSpin(info.beforeA.id) && !clientSpin(info.beforeB.id), 'multi: residual client spin')
                results.multi = info
                record('heavy-spin-multi', JSON.stringify(info.summary))
                return command('kill @e[tag=' + tagA + ']', 50)
                    .then(function () { return command('kill @e[tag=' + tagB + ']', 60) })
            })
    }

    function playerScenario(itemId, name) {
        stage = 'scenario-' + name
        let recName = recordName(name)
        let info = { name: name, item: itemId, poll: [] }
        return setupBase()
            .then(function () { return command('effect give @s minecraft:resistance 30 2 true', 120) })
            .then(function () { return equip(itemId) })
            .then(function () { return command('tag @s add maha_target', 60) })
            .then(function () { return command('tp @s 0.5 150 2.4 0 0', 200) })
            .then(function () { return page.waitForTimeout(120) })
            .then(function () {
                let p = serverPlayer()
                info.before = serverSnapEntity(p)
                let rotBefore = rotationOf(p)
                info.beforeYaw = rotBefore == null ? null : rotBefore.yaw
                info.beforePitch = rotBefore == null ? null : rotBefore.pitch
                check(info.before != null, name + ': server player missing')
                return commandFast('maha_axe fakehit self ' + recName)
            })
            .then(function () { return pollFlight('maha_target', 2800, 50) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(900)
            })
            .then(function () {
                info.after = serverSnapEntity(serverPlayer())
                return command('maha_axe flush ' + recName, 120)
            })
            .then(function () {
                let a = analyzePoll(info)
                info.analysis = a
                check(!a.sawNaN, name + ': NaN detected')
                if (itemId === AXE_PORT) {
                    check(a.sawAmp, name + ': server amped not set for player target')
                    check(a.sawClientSpin, name + ': client spin not set for player target')
                    check(a.spinDrops === 0, name + ': spin dropped count=' + a.spinDrops)
                } else {
                    check(!a.sawAmp, name + ': reference must not trigger Mystic amped state')
                    check(!a.sawClientSpin, name + ': reference must not trigger Mystic client spin state')
                }
                check(a.rise > 4.0, name + ': player target did not rise: ' + a.rise)
                check(a.maxHorizontal > 6.0, name + ': player target did not travel: ' + a.maxHorizontal)
                check(info.after != null && info.after.alive, name + ': player target should stay alive')
                check(!info.after.amped, name + ': amped not cleared on player')
                check(!info.after.marker, name + ': marker not cleared on player')
                check(clientSpin(info.before.id) === false, name + ': residual client spin on player')
                let rotAfter = rotationOf(serverPlayer())
                let afterYaw = rotAfter == null ? null : rotAfter.yaw
                let afterPitch = rotAfter == null ? null : rotAfter.pitch
                if (info.beforeYaw != null && afterYaw != null) {
                    check(afterYaw === info.beforeYaw && afterPitch === info.beforePitch,
                        name + ': camera/entity rotation changed: yaw ' + info.beforeYaw + '->' + afterYaw +
                        ' pitch ' + info.beforePitch + '->' + afterPitch)
                }
                let drop = info.before.hp - info.after.hp
                info.drop = r3(drop)
                check(drop > 0.1 && drop < 18.0, name + ': unexpected player damage drop=' + drop)
                results[name] = info
                record('heavy-spin-' + name, JSON.stringify({
                    rise: r3(a.rise), maxHorizontal: r3(a.maxHorizontal), drop: info.drop,
                    sawClientSpin: a.sawClientSpin, yaw: afterYaw, pitch: afterPitch
                }))
                return command('tag @s remove maha_target', 60)
                    .then(function () { return command('effect clear @s', 80) })
            })
    }

    function waterScenario() {
        stage = 'scenario-water'
        let tag = 't_water'
        let recName = recordName('water')
        let info = { name: 'water', tag: tag, poll: [] }
        return setupBase()
            .then(function () { return command('fill -3 150 4 3 152 50 minecraft:water', 150) })
            .then(function () { return summon('pig', tag, 0.5, 150, 2.4, null) })
            .then(function () { return equip(AXE_PORT) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + recName)
            })
            .then(function () { return pollFlight(tag, 1800, 50) })
            .then(function (poll) {
                info.poll = poll
                info.mid = serverSnap(tag)
                return command('maha_axe flush ' + recName, 80)
            })
            .then(function () {
                check(info.mid != null, 'water: target removed unexpectedly')
                check(!info.mid.marker, 'water: fall marker must clear on entering water')
                let drop = info.before.hp - info.mid.hp
                info.midDrop = r3(drop)
                check(drop >= 8.0 && drop <= 10.5, 'water: entering water must not add impact damage, drop=' + drop)
                info.analysis = analyzePoll(info)
                check(!info.analysis.sawNaN, 'water: NaN detected')
                check(info.analysis.sawAmp, 'water: amped should persist briefly in water (reference behavior)')
                // 等待 200 tick 超时强制回弹清理
                return page.waitForTimeout(8500)
            })
            .then(function () {
                info.afterTimeout = serverSnap(tag)
                check(info.afterTimeout != null, 'water: target missing after timeout')
                check(!info.afterTimeout.amped, 'water: amped must clear after 200-tick timeout')
                check(!info.afterTimeout.marker, 'water: marker must stay cleared')
                check(!clientSpin(info.before.id), 'water: client spin must clear after timeout')
                results.water = info
                record('heavy-spin-water', JSON.stringify({
                    mid: info.mid, midDrop: info.midDrop, afterTimeout: info.afterTimeout,
                    sawAmp: info.analysis.sawAmp, sawNaN: info.analysis.sawNaN
                }))
                return command('kill @e[tag=' + tag + ']', 60)
            })
    }

    function deathScenario() {
        stage = 'scenario-death'
        let tag = 't_death'
        let recName = recordName('death')
        let info = { name: 'death', tag: tag, poll: [] }
        return setupBase()
            .then(function () { return summon('zombie', tag, 0.5, 150, 2.4,
                'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]') })
            .then(function () { return equip(AXE_PORT) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + recName)
            })
            .then(function () { return page.waitForTimeout(350) })
            .then(function () {
                info.mid = serverSnap(tag)
                check(info.mid != null && info.mid.amped, 'death: target must be amped before death')
                return commandFast('damage @e[tag=' + tag + ',limit=1] 20000 minecraft:magic')
            })
            .then(function () { return pollFlight(tag, 1800, 50) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(600)
            })
            .then(function () {
                info.after = findAnyTagged(tag) == null ? null : serverSnap(tag)
                return command('maha_axe flush ' + recName, 100)
            })
            .then(function () {
                let e = findTagged(tag)
                check(e == null, 'death: target should be dead/removed')
                check(!HeavyAxeLaunchEvents.isAmped(serverPlayer()), 'sanity')
                check(clientSpin(info.before.id) === false, 'death: client spin must clear after mid-air death')
                check(info.mid != null && info.mid.amped, 'death: was not amped before kill')
                check(info.after == null, 'death: target still alive')
                results.death = info
                record('heavy-spin-death', JSON.stringify({
                    mid: info.mid, removed: true, finalClientSpin: clientSpin(info.before.id)
                }))
                return command('kill @e[tag=' + tag + ']', 60)
            })
    }

    function normalAttackScenario() {
        stage = 'scenario-normal'
        let tag = 't_normal'
        let info = { name: 'normal', tag: tag, poll: [] }
        return setupBase()
            .then(function () { return summon('pig', tag, 0.5, 150, 2.4, null) })
            .then(function () { return equip('minecraft:diamond_sword') })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(800) })
            .then(function () {
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + recordName('normal'))
            })
            .then(function () { return pollFlight(tag, 1600, 50) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(500)
            })
            .then(function () {
                info.after = serverSnap(tag)
                return command('maha_axe flush ' + recordName('normal'), 100)
            })
            .then(function () {
                let a = analyzePoll(info)
                info.analysis = a
                check(!a.sawAmp, 'normal attack: amped must not be set')
                check(!a.sawClientSpin, 'normal attack: client spin must not be set')
                check(a.rise < 2.0, 'normal attack: target rose more than vanilla knockback: rise=' + a.rise)
                check(a.maxHorizontal < 5.0, 'normal attack: target moved too far horizontally: ' + a.maxHorizontal)
                check(info.before.hp - info.after.hp > 0.5, 'normal attack: sword damage missing')
                check(!info.after.marker && !info.after.amped, 'normal attack: heavy axe state leaked')
                results.normal = info
                record('heavy-spin-normal', JSON.stringify({
                    rise: r3(a.rise), drop: r3(info.before.hp - info.after.hp),
                    sawAmp: a.sawAmp, sawSpin: a.sawClientSpin
                }))
                return command('kill @e[tag=' + tag + ']', 60)
            })
    }

    function relaunchScenario() {
        stage = 'scenario-relaunch'
        let tag = 't_relaunch'
        let rec1 = recordName('relaunch1')
        let rec2 = recordName('relaunch2')
        let info = { name: 'relaunch', tag: tag }
        return setupBase()
            .then(function () { return summon('pig', tag, 0.5, 150, 2.4, null) })
            .then(function () { return equip(AXE_PORT) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.before1 = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + rec1)
            })
            .then(function () { return page.waitForTimeout(3600) })
            .then(function () {
                info.mid1 = serverSnap(tag)
                check(info.mid1 != null && !info.mid1.amped && !info.mid1.marker, 'relaunch: first launch not settled')
                check(!clientSpin(info.before1.id), 'relaunch: client spin residual after first landing')
                // 回到原位，等待冷却后第二次击飞
                return command('tp @e[tag=' + tag + '] 0.5 150 2.4 0 0', 180)
            })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 160) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                info.before2 = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + rec2)
            })
            .then(function () { return pollFlight(tag, 2400, 50) })
            .then(function (poll) {
                info.poll = poll
                return page.waitForTimeout(1000)
            })
            .then(function () {
                info.after2 = serverSnap(tag)
                return command('maha_axe flush ' + rec1, 80)
            })
            .then(function () { return command('maha_axe flush ' + rec2, 100) })
            .then(function () {
                let a = analyzePoll({ poll: info.poll, before: info.before2 })
                info.analysis = a
                check(a.sawAmp && a.sawClientSpin, 'relaunch: second launch spin missing')
                check(!info.after2.amped && !info.after2.marker, 'relaunch: state not cleared')
                check(!clientSpin(info.before2.id), 'relaunch: residual client spin after second landing')
                check(a.rise > 5.0, 'relaunch: second launch rise too small')
                let drop1 = info.before1.hp - info.mid1.hp
                let drop2 = info.before2.hp - info.after2.hp
                info.drop1 = r3(drop1)
                info.drop2 = r3(drop2)
                check(drop1 > 20.0 && drop2 > 20.0, 'relaunch: impact damage missing ' + drop1 + '/' + drop2)
                results.relaunch = info
                record('heavy-spin-relaunch', JSON.stringify({
                    drop1: info.drop1, drop2: info.drop2,
                    mid1: info.mid1, after2: info.after2,
                    secondRise: r3(a.rise), secondHorizontal: r3(a.maxHorizontal)
                }))
                return command('kill @e[tag=' + tag + ']', 60)
            })
    }

    // ---------------- 截图 ----------------

    function lookAtEntity(e, yawOffsetDeg) {
        let p = serverPlayer()
        let ex = Number(p.getX())
        let ey = Number(p.getEyeY())
        let ez = Number(p.getZ())
        let ty = Number(e.getY()) + Math.min(1.2, Number(e.getBbHeight()) * 0.5)
        let dx = Number(e.getX()) - ex
        let dy = ty - ey
        let dz = Number(e.getZ()) - ez
        let horiz = Math.sqrt(dx * dx + dz * dz)
        let yaw = Math.atan2(-dx, dz) * 180.0 / Math.PI + (yawOffsetDeg == null ? 0.0 : yawOffsetDeg)
        let pitch = -Math.atan2(dy, horiz) * 180.0 / Math.PI
        return page.look().set(yaw, pitch)
    }

    function screenshotScenario(name, itemId) {
        stage = 'scenario-' + name
        let tag = 't_' + name
        let recName = recordName(name)
        let info = { name: name, item: itemId, tag: tag }
        return setupBase()
            .then(function () { return command('fill -2 150 4 2 165 4 minecraft:stone', 140) })
            .then(function () { return command('gamerule sendCommandFeedback false', 60) })
            .then(function () { return summon('zombie', tag, 0.5, 150, 2.4,
                'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]') })
            .then(function () { return equip(itemId) })
            .then(function () { return page.chat().clear() })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 180) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () {
                mc().options.setCameraType(CameraType.FIRST_PERSON)
                return page.waitForTimeout(200)
            })
            .then(function () {
                let e = findTagged(tag)
                return lookAtEntity(e, 0).then(function () {
                    return page.waitForTimeout(150)
                }).then(function () {
                    return page.screenshot().capture(screenshotPath(name + '-pre'))
                })
            })
            .then(function () { return page.waitForTimeout(120) })
            .then(function () {
                info.before = serverSnap(tag)
                return commandFast('maha_axe hit ' + tag + ' ' + recName)
            })
            .then(function () {
                let chain = page.waitForTimeout(1)
                for (let i = 1; i <= 9; i++) {
                    (function (idx) {
                        chain = chain.then(function () {
                            let e = findTagged(tag)
                            if (e == null) {
                                return page.waitForTimeout(10)
                            }
                            return lookAtEntity(e, 0)
                        }).then(function () {
                            return page.waitForTimeout(idx === 1 ? 90 : 30)
                        }).then(function () {
                            return page.screenshot().capture(screenshotPath(name + '-f' + idx))
                        }).then(function () {
                            return page.waitForTimeout(idx === 1 ? 120 : 180)
                        })
                    })(i)
                }
                return chain
            })
            .then(function () { return page.waitForTimeout(700) })
            .then(function () {
                let e = findTagged(tag)
                if (e != null) {
                    return lookAtEntity(e, 0).then(function () {
                        return page.screenshot().capture(screenshotPath(name + '-landed'))
                    })
                }
                return page.screenshot().capture(screenshotPath(name + '-landed'))
            })
            .then(function () {
                info.after = serverSnap(tag)
                return command('maha_axe flush ' + recName, 120)
            })
            .then(function () {
                mc().options.setCameraType(CameraType.FIRST_PERSON)
                check(info.before != null, name + ': zombie missing before hit')
                check(info.after != null, name + ': zombie missing after landing')
                check(!info.after.amped && !info.after.marker, name + ': state not cleared')
                results[name] = info
                record('heavy-spin-' + name, JSON.stringify({
                    before: info.before, after: info.after,
                    frames: 11, screenshotPrefix: name + '-'
                }))
                return command('gamerule sendCommandFeedback true', 60)
                    .then(function () { return command('kill @e[tag=' + tag + ']', 60) })
                    .then(function () { return command('fill -2 150 4 2 165 4 minecraft:air', 80) })
            })
    }

    // ---------------- 入口 ----------------

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            stage = 'open-singleplayer'
            return page.locator('translation=menu.singleplayer').click()
        }).then(function () {
            return page.gui().waitFor('SelectWorldScreen', 30000)
        }).then(function () {
            stage = 'select-agent-world'
            return page.locator('world=' + worldName).waitForVisible(30000)
        }).then(function () {
            return page.locator('world=' + worldName).click()
        }).then(function () {
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.waitForTimeout(1800)
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            // 测试世界为空岛/虚空出生点时，先铺好平台并把世界出生点设到平台上，
            // 避免玩家死亡后重生落进虚空循环死亡（影响实体追踪与发包）。
            return command('fill -14 148 -6 14 148 60 minecraft:stone', 80)
        }).then(function () {
            return command('fill -14 149 -6 14 149 60 minecraft:stone', 80)
        }).then(function () {
            return command('setworldspawn 0 150 0', 120)
        }).then(function () {
            return ensureAlive(8)
        })
    }

    function ensureAlive(attempts) {
        if (attempts <= 0) {
            console.info('[MAHA-ALIVE] gave up')
            return page.waitForTimeout(1)
        }
        return page.waitForTimeout(600).then(function () {
            return page.gui().snapshot().then(function (gui) {
                let type = gui == null ? '' : String(gui.get('type'))
                if (type === 'DeathScreen') {
                    console.info('[MAHA-ALIVE] death screen detected, respawn attempt=' + attempts)
                    return page.waitForTimeout(1300).then(function () {
                        return page.locator('translation=deathScreen.respawn').click().then(function () {
                            console.info('[MAHA-ALIVE] clicked respawn')
                            return page.waitForTimeout(1600)
                        }).catchError(function (err) {
                            console.info('[MAHA-ALIVE] respawn click failed: ' + String(err))
                            return page.waitForTimeout(900)
                        })
                    }).then(function () { return ensureAlive(attempts - 1) })
                }
                let sp = null
                try {
                    sp = serverPlayer()
                } catch (err) {
                    sp = null
                }
                if (sp == null || sp.isDeadOrDying() || Number(sp.getHealth()) <= 0.0) {
                    console.info('[MAHA-ALIVE] server player not alive yet, retry')
                    return page.waitForTimeout(900).then(function () { return ensureAlive(attempts - 1) })
                }
                console.info('[MAHA-ALIVE] ok health=' + sp.getHealth())
                return page.waitForTimeout(1)
            })
        })
    }

    function runAll() {
        let chain = launchScenario('port_zombie', AXE_PORT, 'zombie', {
            extraNbt: 'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]',
            cooldownMs: 3300,
            minRise: 5.0, minHorizontal: 8.0, minDrop: 24.0, maxDrop: 45.0
        })
            .then(function () { return launchScenario('port_skeleton', AXE_PORT, 'skeleton', {
                extraNbt: 'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]',
                minRise: 5.0, minHorizontal: 8.0, minDrop: 24.0, maxDrop: 45.0
            }) })
            .then(function () { return launchScenario('port_quadruped', AXE_PORT, 'pig', {
                minRise: 5.0, minHorizontal: 8.0, minDrop: 24.0, maxDrop: 45.0
            }) })
            .then(function () { return launchScenario('port_wall', AXE_PORT, 'pig', {
                setup: ['fill -3 150 8 3 160 8 minecraft:stone'],
                maxZ: 7.6, minRise: 1.0, minHorizontal: 2.0, minDrop: 15.0, maxDrop: 45.0,
                postWaitMs: 1200
            }) })
            .then(function () { return launchScenario('port_low_roof', AXE_PORT, 'pig', {
                setup: ['fill -3 153 -1 3 153 26 minecraft:stone'],
                maxRise: 2.4, minRise: 0.5, minHorizontal: 1.0, minDrop: 12.0, maxDrop: 40.0,
                postWaitMs: 1200
            }) })
            .then(function () { return airRehitScenario() })
            .then(function () { return multiScenario() })
            .then(function () { return playerScenario(AXE_PORT, 'port_player') })
            .then(function () { return waterScenario() })
            .then(function () { return deathScenario() })
            .then(function () { return normalAttackScenario() })
            .then(function () { return relaunchScenario() })
            .then(function () { return screenshotScenario('screens_port', AXE_PORT) })
            // 参考实现对照（若已加载 creaturefeature）
            .then(function () {
                let hasRef = referenceAvailable()
                record('reference-available', String(hasRef))
                if (!hasRef) {
                    return null
                }
                return launchScenario('ref_zombie', AXE_REF, 'zombie', {
                    extraNbt: 'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]',
                    minRise: 5.0, minHorizontal: 8.0, minDrop: 1.0, maxDrop: 45.0,
                    expectSpin: false
                }).then(function () {
                    return launchScenario('ref_quadruped', AXE_REF, 'pig', {
                        minRise: 5.0, minHorizontal: 8.0, minDrop: 1.0, maxDrop: 45.0,
                        expectSpin: false
                    })
                }).then(function () {
                    return playerScenario(AXE_REF, 'ref_player')
                }).then(function () {
                    return screenshotScenario('screens_ref', AXE_REF)
                })
            })
        return chain
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('maha-probe-started', 'PASS', 'isolated MysticArtifacts 1.1.42 heavy axe launch/spin probe')
            enterWorld(String(PlaywrightTest.worldName())).then(function () {
                return runAll()
            }).then(function () {
                return command('kill @e[tag=' + TAG_ALL + ']', 60)
                    .then(function () { return command('effect clear @s', 100) })
                    .then(function () { return command('gamemode survival @s', 80) })
                    .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 80) })
            }).then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                record('maha-summary', JSON.stringify({
                    runId: probeRunId,
                    scenarios: Object.keys(results),
                    refAvailable: referenceAvailable()
                }))
                PlaywrightTest.finish('PASS', 'MysticArtifacts heavy axe launch/spin probe passed')
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
