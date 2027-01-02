/*
 * Client render performance audit probe (isolated TestClient, singleplayer).
 *
 *   runId shape: pwsp-cliperf-<scene>-a<N>
 *   scene = pilot | idle | rotate | explore | entities | combatfx
 *
 * Measures client frame deltas from RenderJS RenderGuiEvent.Post (every rendered frame),
 * records per-frame samples in chunked records, runs a Spark client profile on the render
 * thread ("Render.*" regex, one token, no spaces) for the same window, and records the
 * runtime environment / window focus / framerate-cap state.
 * This file is inert during normal play (PlaywrightTest only exists for -PlaywrightRunId).
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-cliperf-') !== 0) {
        return
    }

    const parts = probeRunId.split('-')
    const scenario = parts.length >= 3 ? String(parts[2]) : 'idle'
    const pilot = scenario === 'pilot'

    const MinecraftClass = Java.loadClass('net.minecraft.client.Minecraft')
    const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

    let UtilClass = null
    try {
        UtilClass = Java.loadClass('net.minecraft.Util')
    } catch (utilError) {
        UtilClass = null
    }
    let GLFWClass = null
    try {
        GLFWClass = Java.loadClass('org.lwjgl.glfw.GLFW')
    } catch (glfwError) {
        GLFWClass = null
    }

    const SAMPLE_MS = pilot ? 15000 : 45000
    const WARMUP_MS = pilot ? 6000 : 10000
    const SPARK_TIMEOUT_SECONDS = pilot ? 15 : 45
    const SPARK_WAIT_MS = pilot ? 10000 : 18000
    const STEP_MS = 250
    const CHUNK_SIZE = 2500

    let page = null
    let stage = 'startup'
    let sampling = false
    let sampleStartEpochMs = 0
    let sampleEndEpochMs = 0
    let lastFrameSec = 0
    let rotLastSec = 0
    let frameEvents = 0
    let sampleDeltas = []
    let focusedSamples = 0
    let unfocusedSamples = 0
    let screenSamples = 0
    let turnErrors = 0
    let lastTurnError = ''
    let envInfoCached = null
    let exploreLoopIndex = 0
    let fxBursts = 0
    let fxRockets = 0

    const FX_PARTICLES = [
        ['minecraft:flame', 1.5, 80],
        ['minecraft:soul_fire_flame', 1.5, 80],
        ['minecraft:crit', 2.0, 80],
        ['minecraft:enchanted_hit', 2.0, 80],
        ['minecraft:electric_spark', 2.0, 80],
        ['minecraft:end_rod', 2.0, 80],
        ['minecraft:lava', 1.5, 60],
        ['minecraft:smoke', 2.0, 60]
    ]
    const FX_FIREWORK = 'execute at @s anchored eyes positioned ^ ^ ^8 run summon minecraft:firework_rocket ~ ~ ~ ' +
        '{Life:0,LifeTime:6,FireworksItem:{id:"minecraft:firework_rocket",Count:1b,tag:{Fireworks:{Flight:1,' +
        'Explosions:[{Type:1,Colors:[I;16724787,16776960],FadeColors:[I;16711871],Trail:1b,Flicker:1b}]}}}}'
    const FX_EXPLOSION_EMITTER = 'execute at @s anchored eyes positioned ^ ^ ^6 run particle minecraft:explosion_emitter ~ ~ ~ 0 0 0 0 1 normal'

    function nowSec() {
        if (UtilClass !== null) {
            try {
                return Number(UtilClass.getNanos()) / 1000000000.0
            } catch (utilCallError) {
                UtilClass = null
            }
        }
        if (GLFWClass !== null) {
            try {
                return Number(GLFWClass.glfwGetTime())
            } catch (glfwCallError) {
                GLFWClass = null
            }
        }
        return Date.now() / 1000.0
    }

    function round2(value) {
        return Math.round(Number(value) * 100) / 100
    }

    function round3(value) {
        return Math.round(Number(value) * 1000) / 1000
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-CLIPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function safeRecord(name, detail) {
        try {
            PlaywrightTest.record(name, 'PASS', String(detail || ''))
        } catch (recordError) {
            console.error('[PW-CLIPERF] record failed: ' + String(recordError))
        }
    }

    function fail(error) {
        sampling = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-CLIPERF] FAILED ' + detail)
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
            return page.waitForTimeout(60)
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
            return page.waitForTimeout(2000)
        })
    }

    function worldForScenario() {
        if (scenario === 'entities') {
            return 'SrvPerfCombat'
        }
        return 'SrvPerfBase'
    }

    function optionText(options, name) {
        try {
            let opt = options[name]()
            if (opt === null || opt === undefined) {
                return 'null'
            }
            return String(opt.get())
        } catch (optionError) {
            return 'ERR ' + String(optionError)
        }
    }

    function envInfo() {
        if (envInfoCached !== null) {
            return envInfoCached
        }
        let info = {}
        try {
            let mc = MinecraftClass.getInstance()
            let options = mc.options
            info.renderDistance = Number(options.renderDistance().get())
            info.simulationDistance = Number(options.simulationDistance().get())
            info.maxFps = Number(options.framerateLimit().get())
            info.enableVsync = optionText(options, 'enableVsync')
            info.fullscreenOption = optionText(options, 'fullscreen')
            info.graphicsMode = optionText(options, 'graphicsMode')
            info.particles = optionText(options, 'particles')
            info.entityShadows = optionText(options, 'entityShadows')
            info.ao = optionText(options, 'ambientOcclusion')
            info.biomeBlendRadius = Number(options.biomeBlendRadius().get())
            info.renderClouds = optionText(options, 'cloudStatus')
            info.entityDistanceScaling = Number(options.entityDistanceScaling().get())
            info.mipmapLevels = Number(options.mipmapLevels().get())
            info.fov = Number(options.fov().get())
            info.guiScaleOption = Number(options.guiScale().get())
            info.gamma = Number(options.gamma().get())
            try {
                info.pauseOnLostFocus = String(options.pauseOnLostFocus)
            } catch (pauseError) {
                info.pauseOnLostFocus = 'ERR ' + String(pauseError)
            }
            info.mcVersion = String(mc.getLaunchedVersion())
        } catch (optionsError) {
            info.optionsError = String(optionsError)
        }
        try {
            let mc = MinecraftClass.getInstance()
            let win = mc.getWindow()
            info.windowWidth = Number(win.getWidth())
            info.windowHeight = Number(win.getHeight())
            info.screenWidth = Number(win.getScreenWidth())
            info.screenHeight = Number(win.getScreenHeight())
            info.guiScaledWidth = Number(win.getGuiScaledWidth())
            info.guiScaledHeight = Number(win.getGuiScaledHeight())
            info.guiScale = Number(win.getGuiScale())
            info.isFullscreen = Boolean(win.isFullscreen())
            info.windowFramerateLimit = Number(win.getFramerateLimit())
            info.refreshRate = Number(win.getRefreshRate())
            info.getFps = Number(mc.getFps())
            info.isWindowActive = Boolean(mc.isWindowActive())
        } catch (windowError) {
            info.windowError = String(windowError)
        }
        try {
            info.timerBackend = (UtilClass !== null ? 'minecraft.Util.getNanos' : (GLFWClass !== null ? 'glfwGetTime' : 'Date.now'))
        } catch (timerError) {
            info.timerBackend = String(timerError)
        }
        let modIds = [
            'forge', 'minecraft', 'kubejs', 'rhino', 'renderjs', 'spark', 'effectification', 'geckolib',
            'geckojs', 'entityjs', 'embeddium', 'emberbium', 'radium', 'ferritecore', 'modernui', 'gnetum',
            'inventoryhud', 'overflowingbars', 'livinghorizons', 'let_there_be_atmosphere', 'particular',
            'particlerain', 'hoarfrost', 'visuality', 'explosiveenhancement', 'wildscapes', 'clanginghowl',
            'irons_artifice', 'mechaniciancombat', 'tkgun', 'mutantmore', 'alexscaves', 'cataclysm',
            'bruteforceculling', 'ruok', 'flerovium', 'ixeris', 'gpu_tape', 'gp tape', 'playeranimator',
            'kubejs_playeranim', 'particlejs', 'skillwheel', 'miniboss', 'apricityui', 'jei', 'curios',
            'immersivestorms', 'create', 'fancytoasts', 'jade', 'mapatlases', 'treasuredistance', 'embersatlas'
        ]
        let mods = {}
        try {
            let modsMap = Platform.getMods()
            info.modCount = Number(modsMap.size())
            for (let i = 0; i < modIds.length; i++) {
                let id = modIds[i]
                try {
                    let mi = modsMap.get(id)
                    if (mi !== null && mi !== undefined) {
                        mods[id] = String(mi.getVersion())
                    }
                } catch (modError) {
                    mods[id] = 'ERR'
                }
            }
        } catch (modListError) {
            info.modListError = String(modListError)
        }
        info.mods = mods
        envInfoCached = info
        return info
    }

    function sceneState() {
        let state = {
            epochMs: Date.now(),
            fps: -1,
            isWindowActive: null,
            screen: '',
            windowFramerateLimit: -1,
            windowWidth: -1,
            windowHeight: -1,
            px: 0,
            py: 0,
            pz: 0,
            yaw: 0,
            pitch: 0,
            clientTicks: -1,
            clientEntities: -1,
            clientChunks: -1,
            topEntities: []
        }
        try {
            let mc = MinecraftClass.getInstance()
            let win = mc.getWindow()
            state.fps = Number(mc.getFps())
            state.isWindowActive = Boolean(mc.isWindowActive())
            state.windowFramerateLimit = Number(win.getFramerateLimit())
            state.windowWidth = Number(win.getWidth())
            state.windowHeight = Number(win.getHeight())
            state.screen = (mc.screen === null || mc.screen === undefined) ? '' : String(mc.screen.getClass().getName())
            let player = mc.player
            if (player !== null) {
                try {
                    state.px = round2(Number(player.getX()))
                    state.py = round2(Number(player.getY()))
                    state.pz = round2(Number(player.getZ()))
                } catch (posError) {
                    state.posError = String(posError)
                }
                try {
                    state.yaw = round2(Number(player.yaw))
                    state.pitch = round2(Number(player.pitch))
                } catch (rotError) {
                    state.rotError = String(rotError)
                }
            }
            let server = null
            try {
                server = mc.getSingleplayerServer()
            } catch (serverError) {
                state.serverError = String(serverError)
            }
            if (server !== null && server !== undefined) {
                let level = null
                try {
                    level = server.overworld()
                } catch (overworldError) {
                    state.overworldError = String(overworldError)
                }
                if (level !== null && level !== undefined) {
                    try {
                        state.clientTicks = Number(level.getDayTime())
                    } catch (ticksError) {
                        state.clientTicks = -2
                    }
                    try {
                        state.clientChunks = Number(level.getChunkSource().getLoadedChunksCount())
                    } catch (chunkError) {
                        state.clientChunks = -2
                    }
                    try {
                        let histogram = {}
                        let count = 0
                        let it = level.getAllEntities().iterator()
                        while (it.hasNext()) {
                            let entity = it.next()
                            count++
                            let key = String(BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()))
                            if (histogram[key] === undefined) {
                                histogram[key] = 1
                            } else {
                                histogram[key] = histogram[key] + 1
                            }
                        }
                        state.clientEntities = count
                        let pairs = []
                        for (let key in histogram) {
                            if (Object.prototype.hasOwnProperty.call(histogram, key)) {
                                pairs.push([key, histogram[key]])
                            }
                        }
                        pairs.sort(function (a, b) { return b[1] - a[1] })
                        let top = []
                        for (let i = 0; i < pairs.length && i < 20; i++) {
                            top.push(pairs[i][0] + '=' + pairs[i][1])
                        }
                        state.topEntities = top
                    } catch (levelError) {
                        state.levelError = String(levelError)
                    }
                }
            }
        } catch (stateError) {
            state.stateError = String(stateError)
        }
        return state
    }

    function commonCommands() {
        return [
            'gamerule sendCommandFeedback false',
            'gamerule doWeatherCycle false',
            'gamerule doDaylightCycle false',
            'gamerule doMobSpawning false',
            'time set 6000',
            'weather clear 1000000',
            'effect clear @s',
            'kill @e[tag=cliperf]'
        ]
    }

    function setupCommands() {
        let commands = commonCommands()
        if (scenario === 'entities') {
            commands.push('gamerule mobGriefing false')
            commands.push('gamemode creative @s')
            commands.push('execute in minecraft:overworld positioned 4.5 320 32.5 positioned over motion_blocking_no_leaves run tp @s ~ ~ ~ -90 5')
            let geoKinds = [
                'wildscapes:abomination',
                'wildscapes:abomination',
                'wildscapes:abomination',
                'wildscapes:abomination',
                'clanginghowl:prowler',
                'clanginghowl:prowler',
                'clanginghowl:prowler',
                'clanginghowl:prowler',
                'clanginghowl:flesh_maiden',
                'clanginghowl:flesh_maiden',
                'clanginghowl:blood_spreader',
                'clanginghowl:blood_spreader',
                'irons_artifice:gunslinger',
                'irons_artifice:gunslinger',
                'irons_artifice:gunslinger',
                'irons_artifice:gunslinger',
                'rainbow:kuchiyose_scroll',
                'rainbow:kuchiyose_scroll',
                'rainbow:psychic_scroll',
                'rainbow:psychic_scroll'
            ]
            for (let i = 0; i < geoKinds.length; i++) {
                let angle = i * 1.17
                let radius = 9 + (i % 5) * 2
                let ox = Math.round(Math.cos(angle) * radius * 10) / 10
                let oz = Math.round(Math.sin(angle) * radius * 10) / 10
                let oy = (i % 3)
                commands.push('execute at @s run summon ' + geoKinds[i] + ' ~' + ox + ' ~' + oy + ' ~' + oz +
                    ' {NoAI:1b,NoGravity:1b,Silent:1b,Invulnerable:1b,PersistenceRequired:1b,Tags:["cliperf"]}')
            }
            return commands
        }
        commands.push('gamemode creative @s')
        if (scenario === 'combatfx') {
            commands.push('execute in minecraft:overworld positioned 0 320 32 positioned over motion_blocking_no_leaves run tp @s ~ ~ ~ -90 0')
        } else {
            commands.push('execute in minecraft:overworld positioned 0 320 32 positioned over motion_blocking_no_leaves run tp @s ~ ~ ~ -90 10')
        }
        return commands
    }

    function warmupMs() {
        if (scenario === 'entities') {
            return WARMUP_MS + 4000
        }
        return WARMUP_MS
    }

    function onFrame() {
        let now = nowSec()
        frameEvents++
        if (!sampling) {
            lastFrameSec = 0
            rotLastSec = 0
            return
        }
        if (lastFrameSec <= 0) {
            lastFrameSec = now
            rotLastSec = now
            return
        }
        let deltaMs = (now - lastFrameSec) * 1000.0
        lastFrameSec = now
        if (deltaMs >= 0) {
            sampleDeltas.push(deltaMs)
        }
        if (scenario === 'rotate' || scenario === 'entities') {
            try {
                let mc = MinecraftClass.getInstance()
                let player = mc.player
                if (player !== null) {
                    let elapsed = now - rotLastSec
                    if (elapsed < 0) {
                        elapsed = 0
                    }
                    if (elapsed > 0.25) {
                        elapsed = 0.25
                    }
                    let dps = scenario === 'rotate' ? 140.0 : 36.0
                    player.turn(dps * elapsed, 0.0)
                }
            } catch (turnError) {
                turnErrors++
                if (lastTurnError === '') {
                    lastTurnError = String(turnError)
                }
            }
        }
        rotLastSec = now
        if ((frameEvents % 40) === 0) {
            try {
                let mc = MinecraftClass.getInstance()
                if (mc.isWindowActive()) {
                    focusedSamples++
                } else {
                    unfocusedSamples++
                }
                if (mc.screen !== null && mc.screen !== undefined) {
                    screenSamples++
                }
            } catch (focusError) {
                unfocusedSamples += 0
            }
        }
    }

    RenderJSEvents.onGuiPostRender(function (event) {
        onFrame()
    })

    ClientEvents.tick(function () {
        // Client tick runs on the same render thread; kept only as a liveness counter.
    })

    function computeStats() {
        let n = sampleDeltas.length
        let sorted = sampleDeltas.slice(0)
        sorted.sort(function (a, b) { return a - b })
        let sum = 0
        let i = 0
        for (i = 0; i < n; i++) {
            sum += sampleDeltas[i]
        }
        function pct(p) {
            if (n === 0) {
                return 0
            }
            let idx = (n - 1) * p
            let lo = Math.floor(idx)
            let hi = Math.min(n - 1, lo + 1)
            return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
        }
        function lowFps(fraction) {
            if (n === 0) {
                return 0
            }
            let k = Math.max(1, Math.ceil(n * fraction))
            let s = 0
            for (let j = 0; j < k; j++) {
                s += sorted[n - 1 - j]
            }
            return s > 0 ? 1000.0 * k / s : 0
        }
        let over33 = 0
        let over50 = 0
        let over100 = 0
        let over250 = 0
        for (i = 0; i < n; i++) {
            if (sampleDeltas[i] > 33.333) {
                over33++
            }
            if (sampleDeltas[i] > 50.0) {
                over50++
            }
            if (sampleDeltas[i] > 100.0) {
                over100++
            }
            if (sampleDeltas[i] > 250.0) {
                over250++
            }
        }
        let durationSec = sum / 1000.0
        let meanFrameMs = n > 0 ? sum / n : 0
        let buckets = []
        try {
            let bucketMs = 5000.0
            let count = Math.max(1, Math.ceil(sum / bucketMs))
            for (let b = 0; b < count; b++) {
                buckets.push({ count: 0, sum: 0, max: 0 })
            }
            let acc = 0
            for (i = 0; i < n; i++) {
                let b = Math.floor(acc / bucketMs)
                if (b >= count) {
                    b = count - 1
                }
                let bucket = buckets[b]
                bucket.count++
                bucket.sum += sampleDeltas[i]
                if (sampleDeltas[i] > bucket.max) {
                    bucket.max = sampleDeltas[i]
                }
                acc += sampleDeltas[i]
            }
            let summary = []
            for (let b = 0; b < buckets.length; b++) {
                let bucket = buckets[b]
                if (bucket.count > 0) {
                    summary.push(round2(1000.0 * bucket.count / bucket.sum) + '/' + round2(bucket.max) + 'x' + bucket.count)
                } else {
                    summary.push('0')
                }
            }
            buckets = summary
        } catch (bucketError) {
            buckets = ['bucketError:' + String(bucketError)]
        }
        return {
            sampleCount: n,
            durationSec: round3(durationSec),
            meanFps: round2(durationSec > 0 ? n / durationSec : 0),
            fps1Low: round2(lowFps(0.01)),
            fps01Low: round2(lowFps(0.001)),
            meanFrameMs: round3(meanFrameMs),
            p50FrameMs: round3(pct(0.50)),
            p95FrameMs: round3(pct(0.95)),
            p99FrameMs: round3(pct(0.99)),
            maxFrameMs: round3(n > 0 ? sorted[n - 1] : 0),
            minFrameMs: round3(n > 0 ? sorted[0] : 0),
            framesOver33: over33,
            framesOver50: over50,
            framesOver100: over100,
            framesOver250: over250,
            bucket5sFpsMax: buckets,
            focusedSamples: focusedSamples,
            unfocusedSamples: unfocusedSamples,
            screenSamples: screenSamples,
            frameEvents: frameEvents,
            turnErrors: turnErrors,
            turnError: lastTurnError,
            sampleStartEpochMs: sampleStartEpochMs,
            sampleEndEpochMs: sampleEndEpochMs
        }
    }

    function emitSamples() {
        let values = []
        for (let i = 0; i < sampleDeltas.length; i++) {
            values.push(String(round2(sampleDeltas[i])))
        }
        let chunkIndex = 0
        for (let start = 0; start < values.length; start += CHUNK_SIZE) {
            let end = Math.min(values.length, start + CHUNK_SIZE)
            safeRecord('frame-samples-' + chunkIndex, values.slice(start, end).join(','))
            chunkIndex++
        }
        return chunkIndex
    }

    function startSampling() {
        sampleDeltas = []
        focusedSamples = 0
        unfocusedSamples = 0
        screenSamples = 0
        turnErrors = 0
        lastTurnError = ''
        lastFrameSec = 0
        rotLastSec = 0
        sampling = true
        sampleStartEpochMs = Date.now()
    }

    function stopSampling() {
        sampling = false
        sampleEndEpochMs = Date.now()
    }

    function startSpark() {
        let command = 'spark profiler start --timeout ' + SPARK_TIMEOUT_SECONDS +
            ' --interval 2 --thread Render.* --regex --save-to-file'
        return page.chat().command(command).then(function () {
            record('spark-started', command)
            return page.waitForTimeout(900)
        }).then(function () {
            return page.chat().last()
        }).then(function (message) {
            let text = ''
            try {
                text = JSON.stringify(message)
            } catch (jsonError) {
                text = String(message)
            }
            safeRecord('spark-response', text)
            return page.waitForTimeout(100)
        }).catchError(function (chatError) {
            safeRecord('spark-response-error', String(chatError))
            return page.waitForTimeout(100)
        })
    }

    function exploreStep() {
        let elapsed = Date.now() - sampleStartEpochMs
        if (elapsed >= SAMPLE_MS) {
            return page.waitForTimeout(30)
        }
        let wait = Math.min(STEP_MS, Math.max(50, SAMPLE_MS - elapsed))
        return page.waitForTimeout(wait).then(function () {
            return page.chat().command('execute at @s positioned ~1 ~ ~ positioned over motion_blocking_no_leaves run tp @s ~ ~ ~')
        }).then(function () {
            return exploreStep()
        })
    }

    function combatFxBurst() {
        let commands = []
        for (let i = 0; i < FX_PARTICLES.length; i++) {
            let p = FX_PARTICLES[i]
            commands.push('execute at @s anchored eyes positioned ^ ^ ^4 run particle ' + p[0] +
                ' ~ ~ ~ ' + p[1] + ' ' + p[1] + ' ' + p[1] + ' 0.05 ' + p[2] + ' force')
        }
        if ((fxBursts % 2) === 0) {
            commands.push(FX_FIREWORK)
            commands.push(FX_EXPLOSION_EMITTER)
            fxRockets++
        }
        fxBursts++
        return chainCommand(commands, 0)
    }

    function combatFxStep() {
        let elapsed = Date.now() - sampleStartEpochMs
        if (elapsed >= SAMPLE_MS) {
            return page.waitForTimeout(30)
        }
        let wait = Math.min(600, Math.max(50, SAMPLE_MS - elapsed))
        return page.waitForTimeout(wait).then(function () {
            return combatFxBurst()
        }).then(function () {
            return combatFxStep()
        })
    }

    function waitStep() {
        let elapsed = Date.now() - sampleStartEpochMs
        if (elapsed >= SAMPLE_MS) {
            return page.waitForTimeout(30)
        }
        let wait = Math.min(1000, Math.max(50, SAMPLE_MS - elapsed))
        return page.waitForTimeout(wait).then(function () {
            return waitStep()
        })
    }

    function captureScene(name) {
        stage = 'screenshot:' + name
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        }).catchError(function (shotError) {
            record('screenshot-error:' + name, String(shotError))
        })
    }

    function runScenario() {
        const worldName = worldForScenario()
        let env = null
        let sceneBefore = null
        let sparkSeconds = SPARK_TIMEOUT_SECONDS
        return enterWorld(worldName).then(function () {
            record('entered-world', worldName)
            env = envInfo()
            record('environment', JSON.stringify(env))
            return chainCommand(setupCommands(), 0)
        }).then(function () {
            stage = 'warmup'
            return page.waitForTimeout(warmupMs())
        }).then(function () {
            sceneBefore = sceneState()
            record('scene-before', JSON.stringify(sceneBefore))
            return captureScene('scene')
        }).then(function () {
            startSampling()
            safeRecord('sampling-start', 'epochMs=' + String(sampleStartEpochMs) + ' scenario=' + scenario + ' sampleMs=' + SAMPLE_MS)
            return startSpark()
        }).then(function () {
            if (scenario === 'explore') {
                return exploreStep()
            }
            if (scenario === 'combatfx') {
                return combatFxStep()
            }
            return waitStep()
        }).then(function () {
            let extra = sampleStartEpochMs + SAMPLE_MS - Date.now() + 800
            if (extra > 30) {
                return page.waitForTimeout(extra)
            }
            return page.waitForTimeout(30)
        }).then(function () {
            stopSampling()
            let stats = computeStats()
            let chunkCount = emitSamples()
            record('frame-stats', JSON.stringify(stats))
            record('frame-samples-info', 'chunks=' + chunkCount + ' count=' + sampleDeltas.length)
            let sceneAfter = sceneState()
            record('scene-after', JSON.stringify(sceneAfter))
            let result = {
                runId: probeRunId,
                scenario: scenario,
                world: worldName,
                env: env,
                sceneBefore: sceneBefore,
                sceneAfter: sceneAfter,
                frameStats: stats,
                fxBursts: fxBursts,
                fxRockets: fxRockets,
                sparkCommand: 'spark profiler start --timeout ' + sparkSeconds + ' --interval 2 --thread Render.* --regex --save-to-file'
            }
            safeRecord('cliperf-summary', JSON.stringify(result))
            stage = 'fx-shot'
            return captureScene('scene-fx')
        }).then(function () {
            // Let spark serialize and write the profile before PlaywrightTest.finish() exits the client.
            return page.waitForTimeout(SPARK_WAIT_MS)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'client perf probe completed: ' + scenario + ' world=' + worldName)
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('cliperf-probe-started', 'PASS', probeRunId + ' scenario=' + scenario)
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
