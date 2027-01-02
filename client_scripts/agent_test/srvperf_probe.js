/*
 * Singleplayer integrated-server performance audit probe (pwsp-srvperf-*).
 *
 *   runId shape: pwsp-srvperf-<scenario>-a<N>   scenario = idle | explore | combat | chunk
 *
 * For every scenario the probe:
 *   - enters the dedicated TestClient world copy (default SrvPerfBase, combat/chunk get their own world),
 *   - normalises weather/time, records environment + scene (chunks/entities/type histogram),
 *   - warms up, then starts /spark profiler start --timeout 180 --interval 2 --save-to-file,
 *   - samples MinecraftServer.tickTimes (100-entry ring) every client tick for exact per-tick MSPT,
 *   - records mean/P50/P95/P99/max MSPT and TPS, then finishes PASS.
 *
 * Scenario drivers during the 186s sampling window:
 *   idle    : player stands still
 *   explore : teleports forward ~4 blocks/s (walking-speed exploration)
 *   combat  : flat arena + ~150 hostile mobs + fish pool built before warmup, player invulnerable
 *   chunk   : teleports forward ~21 blocks/s (continuous chunk loading/generation)
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-srvperf-') !== 0) {
        return
    }

    const parts = runId.split('-')
    const scenario = parts.length >= 3 ? String(parts[2]) : 'idle'

    const MinecraftClass = Java.loadClass('net.minecraft.client.Minecraft')
    const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

    const SAMPLE_END_MS = 182000
    const STEP_MS = 1500
    const SPARK_TIMEOUT_SECONDS = 180

    let page = null
    let stage = 'startup'
    let samplingActive = false
    let samplingStartMs = 0
    let lastPolledTick = -1
    let tickSamples = []
    let tickStamps = []
    let ringField = null
    let ringFieldName = ''
    let ringFieldError = ''

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + runId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-SRVPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function round3(value) {
        return Math.round(value * 1000) / 1000
    }

    function fail(error) {
        samplingActive = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-SRVPERF] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function chainCommand(commands, index) {
        if (index >= commands.length) {
            return page.waitForTimeout(50)
        }
        return page.chat().command(String(commands[index])).then(function () {
            return chainCommand(commands, index + 1)
        })
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(800)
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
            stage = 'load-agent-world'
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(1500)
        })
    }

    function worldForScenario() {
        if (scenario === 'combat') {
            return 'SrvPerfCombat'
        }
        if (scenario === 'chunk') {
            return 'SrvPerfChunk'
        }
        return 'SrvPerfBase'
    }

    function warmupMsForScenario() {
        if (scenario === 'idle' || scenario === 'explore' || scenario === 'chunk') {
            return 10000
        }
        return 15000
    }

    function commonCommands() {
        return [
            'gamerule sendCommandFeedback false',
            'gamerule doWeatherCycle false',
            'gamerule doDaylightCycle false',
            'time set 6000',
            'weather clear 1000000',
            'effect clear @s',
            'kill @e[tag=srvperf]'
        ]
    }

    function combatSetupCommands() {
        const commands = commonCommands()
        commands.push('gamerule mobGriefing false')
        commands.push('gamemode survival @s')
        commands.push('fill ~-28 ~-2 ~-28 ~28 ~-2 ~28 minecraft:stone')
        commands.push('fill ~-28 ~-1 ~-28 ~28 ~4 ~28 minecraft:air')
        commands.push('fill ~-24 ~-1 ~-20 ~-14 ~1 ~-10 minecraft:water')
        const kinds = ['zombie', 'zombie', 'skeleton', 'spider', 'zombie', 'drowned', 'creeper', 'skeleton', 'zombie', 'spider']
        const golden = 2.399963229728653
        for (let i = 0; i < 150; i++) {
            let angle = i * golden
            let radius = 6 + (i % 13) * 1.5
            let x = Math.round(Math.cos(angle) * radius)
            let z = Math.round(Math.sin(angle) * radius)
            if (x <= -12 && x >= -26 && z <= -8 && z >= -22) {
                x = -x
                z = -z
            }
            let kind = kinds[i % kinds.length]
            commands.push('execute at @s run summon minecraft:' + kind + ' ~' + x + ' ~ ~' + z +
                ' {Tags:["srvperf"],PersistenceRequired:1b}')
        }
        const fish = ['salmon', 'cod', 'tropical_fish']
        for (let i = 0; i < 24; i++) {
            let fx = -23 + (i % 6)
            let fz = -19 + Math.floor(i / 6) * 2
            commands.push('execute at @s run summon minecraft:' + fish[i % fish.length] + ' ~' + fx + ' ~ ~' + fz +
                ' {Tags:["srvperf"],PersistenceRequired:1b}')
        }
        commands.push('effect give @s minecraft:resistance infinite 9 true')
        commands.push('effect give @s minecraft:regeneration infinite 4 true')
        return commands
    }

    function setupCommands() {
        if (scenario === 'combat') {
            return combatSetupCommands()
        }
        let commands = commonCommands()
        if (scenario === 'chunk') {
            commands.push('gamemode creative @s')
        }
        if (scenario === 'explore') {
            commands.push('gamemode creative @s')
        }
        return commands
    }

    function resolveRingField(server) {
        if (ringField !== null) {
            return ringField
        }
        let cls = server.getClass()
        while (cls != null) {
            let names = ['f_129748_', 'tickTimes']
            for (let i = 0; i < names.length; i++) {
                try {
                    let f = cls.getDeclaredField(names[i])
                    f.setAccessible(true)
                    let v = f.get(server)
                    if (v !== null && Number(v.length) === 100) {
                        ringField = f
                        ringFieldName = String(cls.getName()) + '.' + names[i]
                        return ringField
                    }
                } catch (nameError) {
                    ringFieldError = ringFieldError + '|' + String(cls.getName()) + ':' + names[i] + ':' + String(nameError)
                }
            }
            cls = cls.getSuperclass()
        }
        return null
    }

    function pollTickRing() {
        try {
            let server = MinecraftClass.getInstance().getSingleplayerServer()
            if (server === null) {
                return
            }
            let field = resolveRingField(server)
            if (field === null) {
                return
            }
            let ring = field.get(server)
            let tickCount = Number(server.getTickCount())
            if (lastPolledTick < 0) {
                lastPolledTick = tickCount
                return
            }
            if (tickCount <= lastPolledTick) {
                return
            }
            let from = Math.max(lastPolledTick + 1, tickCount - 99)
            let stamp = Date.now()
            for (let t = from; t <= tickCount; t++) {
                tickSamples.push(Number(ring[t % 100]) / 1000000.0)
                tickStamps.push(stamp)
            }
            lastPolledTick = tickCount
        } catch (pollError) {
            ringFieldError = String(pollError)
        }
    }

    function computeTickStats(wallMs) {
        if (tickSamples.length === 0) {
            return { count: 0, wallSeconds: round3(wallMs / 1000.0), ringField: ringFieldName, error: ringFieldError }
        }
        let sorted = tickSamples.slice(0)
        sorted.sort(function (a, b) { return a - b })
        let sum = 0
        for (let i = 0; i < sorted.length; i++) {
            sum += sorted[i]
        }
        function pct(p) {
            let idx = (sorted.length - 1) * p
            let lo = Math.floor(idx)
            let hi = Math.min(sorted.length - 1, lo + 1)
            return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
        }
        let buckets = []
        try {
            let base = samplingStartMs
            let bucketCount = Math.ceil(wallMs / 10000.0)
            for (let b = 0; b < bucketCount; b++) {
                buckets.push({ bucket: b, count: 0, sum: 0, max: 0 })
            }
            for (let i = 0; i < tickSamples.length; i++) {
                let b = Math.floor((tickStamps[i] - base) / 10000.0)
                if (b < 0) {
                    b = 0
                }
                if (b >= buckets.length) {
                    b = buckets.length - 1
                }
                let bucket = buckets[b]
                bucket.count++
                bucket.sum += tickSamples[i]
                if (tickSamples[i] > bucket.max) {
                    bucket.max = tickSamples[i]
                }
            }
            let summary = []
            for (let b = 0; b < buckets.length; b++) {
                let bucket = buckets[b]
                if (bucket.count > 0) {
                    summary.push(round3(bucket.sum / bucket.count) + '/' + round3(bucket.max) + 'x' + bucket.count)
                } else {
                    summary.push('0')
                }
            }
            buckets = summary
        } catch (bucketError) {
            buckets = ['bucketError:' + String(bucketError)]
        }
        return {
            count: sorted.length,
            wallSeconds: round3(wallMs / 1000.0),
            ticksPerSecond: round3(sorted.length / (wallMs / 1000.0)),
            mean: round3(sum / sorted.length),
            p50: round3(pct(0.50)),
            p95: round3(pct(0.95)),
            p99: round3(pct(0.99)),
            max: round3(sorted[sorted.length - 1]),
            min: round3(sorted[0]),
            bucket10sMeanMax: buckets,
            ringField: ringFieldName,
            error: ringFieldError
        }
    }

    function serverScene() {
        let server = MinecraftClass.getInstance().getSingleplayerServer()
        if (server === null) {
            return null
        }
        let chunks = -1
        let entities = -1
        let histogram = {}
        let weather = ''
        let time = -1
        try {
            let level = server.overworld()
            chunks = Number(level.getChunkSource().getLoadedChunksCount())
            let it = level.getAllEntities().iterator()
            while (it.hasNext()) {
                let entity = it.next()
                entities++
                let key = String(BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()))
                if (histogram[key] === undefined) {
                    histogram[key] = 1
                } else {
                    histogram[key] = histogram[key] + 1
                }
            }
            weather = 'rain=' + String(level.isRaining()) + ',thunder=' + String(level.isThundering())
            time = Number(level.getDayTime())
        } catch (sceneError) {
            console.info('[PW-SRVPERF] serverScene failed: ' + String(sceneError))
        }
        let pairs = []
        for (let key in histogram) {
            if (Object.prototype.hasOwnProperty.call(histogram, key)) {
                pairs.push([key, histogram[key]])
            }
        }
        pairs.sort(function (a, b) { return b[1] - a[1] })
        let top = []
        for (let i = 0; i < pairs.length && i < 24; i++) {
            top.push(pairs[i][0] + '=' + pairs[i][1])
        }
        let player = MinecraftClass.getInstance().player
        let pos = ''
        if (player !== null) {
            pos = Math.round(Number(player.getX())) + ',' + Math.round(Number(player.getY())) + ',' + Math.round(Number(player.getZ()))
        }
        return {
            tick: Number(server.getTickCount()),
            chunks: chunks,
            entities: entities,
            avgMspt: round3(Number(server.getAverageTickTime())),
            weather: weather,
            dayTime: time,
            playerPos: pos,
            topEntities: top
        }
    }

    function envInfo() {
        let info = {}
        try {
            let options = MinecraftClass.getInstance().options
            info.renderDistance = Number(options.renderDistance().get())
            info.simulationDistance = Number(options.simulationDistance().get())
        } catch (optError) {
            info.optionsError = String(optError)
        }
        try {
            info.maxFps = Number(MinecraftClass.getInstance().options.framerateLimit().get())
        } catch (fpsError) {
            info.maxFpsError = String(fpsError)
        }
        try {
            info.mcVersion = String(MinecraftClass.getInstance().getLaunchedVersion())
        } catch (mcError) {
            info.mcVersionError = String(mcError)
        }
        let modIds = ['forge', 'minecraft', 'kubejs', 'spark', 'effectification', 'alexscaves', 'dungeonsdelight', 'clanginghowl']
        let mods = {}
        try {
            let modsMap = Platform.getMods()
            for (let i = 0; i < modIds.length; i++) {
                let id = modIds[i]
                try {
                    let mi = modsMap.get(id)
                    if (mi !== null && mi !== undefined) {
                        mods[id] = String(mi.getVersion())
                    }
                } catch (modError) {
                    mods[id] = 'ERR ' + String(modError)
                }
            }
            info.modCount = Number(modsMap.size())
        } catch (listError) {
            info.modListError = String(listError)
        }
        info.mods = mods
        return info
    }

    function loopStep(index) {
        let elapsed = Date.now() - samplingStartMs
        if (elapsed >= SAMPLE_END_MS) {
            return page.waitForTimeout(Math.max(0, SAMPLE_END_MS - elapsed + 1500))
        }
        let wait = Math.min(STEP_MS, Math.max(50, SAMPLE_END_MS - elapsed))
        if (scenario === 'explore') {
            return page.waitForTimeout(wait).then(function () {
                return page.chat().command('tp @s ~6 ~ ~')
            }).then(function () {
                return loopStep(index + 1)
            })
        }
        if (scenario === 'chunk') {
            return page.waitForTimeout(wait).then(function () {
                return page.chat().command('tp @s ~32 ~ ~')
            }).then(function () {
                return loopStep(index + 1)
            })
        }
        return page.waitForTimeout(wait).then(function () {
            return loopStep(index + 1)
        })
    }

    function runScenario() {
        const worldName = worldForScenario()
        let env = null
        let sceneBefore = null
        return enterWorld(worldName).then(function () {
            record('entered-world', worldName)
            env = envInfo()
            record('environment', JSON.stringify(env))
            return chainCommand(setupCommands(), 0)
        }).then(function () {
            stage = 'warmup'
            return page.waitForTimeout(warmupMsForScenario())
        }).then(function () {
            sceneBefore = serverScene()
            record('warmup-done', JSON.stringify(sceneBefore))
            return page.screenshot().capture(screenshotPath('scene'))
        }).then(function () {
            record('screenshot:scene', screenshotPath('scene'))
            tickSamples = []
            tickStamps = []
            lastPolledTick = -1
            ringField = null
            samplingActive = true
            samplingStartMs = Date.now()
            return page.chat().command('spark profiler start --timeout ' + SPARK_TIMEOUT_SECONDS + ' --interval 2 --save-to-file')
        }).then(function () {
            record('spark-started', 'timeout=' + SPARK_TIMEOUT_SECONDS + ' interval=2 default-server-thread save-to-file')
            return loopStep(0)
        }).then(function () {
            samplingActive = false
            let wallMs = Date.now() - samplingStartMs
            let stats = computeTickStats(wallMs)
            record('tick-stats', JSON.stringify(stats))
            let sceneAfter = serverScene()
            record('scene-end', JSON.stringify(sceneAfter))
            let result = {
                runId: runId,
                scenario: scenario,
                world: worldName,
                env: env,
                sceneBefore: sceneBefore,
                sceneAfter: sceneAfter,
                tickStats: stats
            }
            console.info('[SRVPERF-SUMMARY] ' + JSON.stringify(result))
            PlaywrightTest.record('srvperf-summary', 'PASS', JSON.stringify(result))
            stage = 'after-screenshot'
            return page.screenshot().capture(screenshotPath('after'))
        }).then(function () {
            record('screenshot:after', screenshotPath('after'))
            if (scenario === 'combat') {
                return page.chat().command('gamemode creative @s')
            }
            return page.waitForTimeout(50)
        }).then(function () {
            // spark finishes its sampling at --timeout seconds and then serializes/saves the profile
            // asynchronously; PlaywrightTest.finish() exits the client, so keep it alive long enough
            // for large profiles (e.g. 400+ entity combat) to be written to disk.
            return page.waitForTimeout(30000)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'singleplayer perf probe completed: ' + scenario + ' world=' + worldName)
        })
    }

    ClientEvents.tick(function () {
        if (!samplingActive) {
            return
        }
        pollTickRing()
    })

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('srvperf-probe-started', 'PASS', runId + ' scenario=' + scenario)
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
