/*
 * Isolated-desktop optimizer config + FPS probe for pwsp-optperf-* runs.
 * Verifies the in-memory config values of optimizing mods and the owned
 * duplicate-free pipelines, then samples Minecraft.getFps() for 15 seconds.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-optperf-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'
    let samplingActive = false
    let samplingLastMs = 0
    let samplingSamples = []
    let originalLimitValue = null
    let originalLimit = 0

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-OPTPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function fail(error) {
        samplingActive = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-OPTPERF] FAILED ' + detail)
        try {
            if (originalLimitValue !== null) {
                Minecraft.getInstance().options.framerateLimit().set(originalLimitValue)
            }
        } catch (restoreError) {
            console.error('[PW-OPTPERF] cleanup failed: ' + String(restoreError))
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('optperf-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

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
            stage = 'load-agent-world'
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(3000)
        })
    }

    function readOptimizerConfig() {
        let result = {}
        let failures = []
        let ruokConfig = null
        let fleroviumConfig = null
        let gnetumConfig = null

        try {
            ruokConfig = OptimizationRuOKConfig.get()
            result.ruok = {
                onCull: Boolean(ruokConfig.onCull),
                cullEntity: Boolean(ruokConfig.CullEntity),
                cullBlockEntity: Boolean(ruokConfig.CullBlockEntity),
                cullParticle: Boolean(ruokConfig.CullParticle),
                visibleCulling: Boolean(ruokConfig.VisibleCulling),
                softCull: Boolean(ruokConfig.SoftCull),
                dynamicEntityBudget: Boolean(ruokConfig.DynamicEntityBudget),
                entityRenderPerformance: Boolean(ruokConfig.EntityRenderPerformance),
                particlePerformance: Boolean(ruokConfig.ParticlePerformance),
                asyncCompute: Boolean(ruokConfig.AsyncCompute),
                hud: Boolean(ruokConfig.Hud),
                hudFps: Boolean(ruokConfig.HudFPS),
                maxEntityEntities: Number(ruokConfig.MaxEntityEntities),
                entityDistance: Number(ruokConfig.EntityDistance),
                maxBlockEntityCount: Number(ruokConfig.MaxBlockEntityCount),
                blockEntityDistance: Number(ruokConfig.BlockEntityDistance)
            }
            if (result.ruok.onCull || result.ruok.cullEntity || result.ruok.cullBlockEntity || result.ruok.cullParticle) {
                failures.push('ruok.culling must be delegated to Brute Force Culling / Flerovium / Embeddium')
            }
            if (result.ruok.visibleCulling || result.ruok.softCull || result.ruok.dynamicEntityBudget) {
                failures.push('ruok.culling helper flags must be false')
            }
            if (result.ruok.entityRenderPerformance) {
                failures.push('ruok.entityRenderPerformance must be false to keep vanilla nametag rendering')
            }
            if (result.ruok.particlePerformance || result.ruok.asyncCompute) {
                failures.push('ruok async particle/compute path must stay disabled')
            }
            if (!result.ruok.hud || !result.ruok.hudFps) {
                failures.push('ruok HUD/FPS telemetry must remain enabled')
            }
            if (result.ruok.maxEntityEntities !== 8 || result.ruok.entityDistance !== 4 ||
                result.ruok.maxBlockEntityCount !== 16 || result.ruok.blockEntityDistance !== 4) {
                failures.push('ruok idle culling budgets must stay minimal while onCull=false')
            }
        } catch (ruokError) {
            result.ruok = { unavailable: String(ruokError) }
            failures.push('ruok config unavailable: ' + String(ruokError))
        }

        try {
            fleroviumConfig = OptimizationFleroviumConfig.getConfig()
            result.flerovium = {
                entityBackFaceCulling: Boolean(fleroviumConfig.entityBackFaceCulling),
                itemBackFaceCulling: Boolean(fleroviumConfig.itemBackFaceCulling),
                reduceTerrainParticles: Boolean(fleroviumConfig.reduceTerrainParticles),
                disableSoundDistanceCull: Boolean(fleroviumConfig.disableSoundDistanceCull)
            }
            if (!result.flerovium.entityBackFaceCulling || !result.flerovium.itemBackFaceCulling ||
                !result.flerovium.reduceTerrainParticles || result.flerovium.disableSoundDistanceCull) {
                failures.push('flerovium runtime flags mismatch')
            }
        } catch (fleroviumError) {
            result.flerovium = { unavailable: String(fleroviumError) }
            failures.push('flerovium config unavailable: ' + String(fleroviumError))
        }

        try {
            gnetumConfig = OptimizationGnetumMod.config
            result.gnetum = {
                enabled: Boolean(gnetumConfig.enabled.get()),
                showHudFps: Boolean(gnetumConfig.showHudFps.get()),
                downscale: Boolean(gnetumConfig.downscale.get()),
                numberOfPasses: Number(gnetumConfig.numberOfPasses),
                maxFps: Number(gnetumConfig.getRawMaxFps()),
                screenMaxFps: Number(gnetumConfig.screenMaxFps)
            }
            if (!result.gnetum.enabled || !result.gnetum.showHudFps || result.gnetum.downscale ||
                result.gnetum.numberOfPasses !== 3 || result.gnetum.maxFps !== 60 ||
                result.gnetum.screenMaxFps !== 20) {
                failures.push('gnetum runtime flags mismatch')
            }
        } catch (gnetumError) {
            result.gnetum = { unavailable: String(gnetumError) }
            failures.push('gnetum config unavailable: ' + String(gnetumError))
        }

        try {
            result.fastChunkGen = {
                optimizeAsyncChunkRequest: Boolean(OptimizationFastChunkGenChunkAccess.enabled),
                threadedWorldGen: Boolean(OptimizationFastChunkGenWorldGen.enabled)
            }
            if (!result.fastChunkGen.optimizeAsyncChunkRequest || !result.fastChunkGen.threadedWorldGen) {
                failures.push('fastchunkgen runtime flags mismatch')
            }
        } catch (fastChunkGenError) {
            result.fastChunkGen = { unavailable: String(fastChunkGenError) }
            failures.push('fastchunkgen config unavailable: ' + String(fastChunkGenError))
        }

        return { values: result, failures: failures }
    }

    function startSampling() {
        samplingSamples = []
        samplingLastMs = 0
        samplingActive = true
    }

    function stopSampling() {
        samplingActive = false
        const sorted = samplingSamples.slice()
        sorted.sort(function (left, right) { return left - right })
        let total = 0
        let index = 0
        for (index = 0; index < samplingSamples.length; index++) {
            total += samplingSamples[index]
        }
        const mean = samplingSamples.length > 0 ? total / samplingSamples.length : 0
        let variance = 0
        let delta = 0
        for (index = 0; index < samplingSamples.length; index++) {
            delta = samplingSamples[index] - mean
            variance += delta * delta
        }
        return {
            count: samplingSamples.length,
            average: Math.round(mean * 100) / 100,
            min: sorted.length > 0 ? sorted[0] : 0,
            median: sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0,
            max: sorted.length > 0 ? sorted[sorted.length - 1] : 0,
            stddev: Math.round(Math.sqrt(variance / Math.max(1, samplingSamples.length)) * 100) / 100,
            samples: samplingSamples.slice()
        }
    }

    function runScenario() {
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            record('entered-optperf-world', String(PlaywrightTest.worldName()))
            return page.chat().command('gamerule sendCommandFeedback false')
        }).then(function () {
            return page.chat().command('gamerule doDaylightCycle false')
        }).then(function () {
            return page.chat().command('gamerule doWeatherCycle false')
        }).then(function () {
            return page.chat().command('gamerule doMobSpawning false')
        }).then(function () {
            return page.chat().command('time set noon')
        }).then(function () {
            return page.chat().command('weather clear 1000000')
        }).then(function () {
            return page.chat().command('kill @e[type=!player,distance=..96]')
        }).then(function () {
            return page.chat().command('tp @s 0 -60 49 0 15')
        }).then(function () {
            return page.chat().command('summon minecraft:armor_stand 1.5 -60 53 {CustomName:\'"RuOK Nametag Check"\',CustomNameVisible:1b,NoGravity:1b,Invulnerable:1b,Tags:["optperf_nametag"]}')
        }).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('optperf-nametag'))
        }).then(function () {
            record('screenshot:optperf-nametag', screenshotPath('optperf-nametag'))
            return page.chat().command('kill @e[type=minecraft:armor_stand,tag=optperf_nametag]')
        }).then(function () {
            const options = Minecraft.getInstance().options
            originalLimitValue = options.framerateLimit().get()
            originalLimit = Number(originalLimitValue)
            options.framerateLimit().set(JavaInteger.valueOf('260'))
            record('fps-cap-set', String(originalLimit) + ' -> ' + Number(options.framerateLimit().get()))
            return page.waitForTimeout(10000)
        }).then(function () {
            const configCheck = readOptimizerConfig()
            record('optimizer-config-runtime', JSON.stringify(configCheck))
            if (configCheck.failures.length > 0) {
                throw new Error('optimizer runtime config mismatch: ' + configCheck.failures.join(','))
            }
            return page.screenshot().capture(screenshotPath('optperf-before-measure'))
        }).then(function () {
            record('screenshot:optperf-before-measure', screenshotPath('optperf-before-measure'))
            startSampling()
            return page.waitForTimeout(15000)
        }).then(function () {
            const stats = stopSampling()
            const result = {
                runId: probeRunId,
                fpsOriginalLimit: originalLimit,
                fpsSampleSeconds: 15,
                fps: stats,
                optimizerConfig: readOptimizerConfig()
            }
            console.info('[OPTPERF-SUMMARY] ' + JSON.stringify(result))
            PlaywrightTest.record('optperf-summary', 'PASS', JSON.stringify(result))
            return page.screenshot().capture(screenshotPath('optperf-after-measure'))
        }).then(function () {
            record('screenshot:optperf-after-measure', screenshotPath('optperf-after-measure'))
            const options = Minecraft.getInstance().options
            options.framerateLimit().set(originalLimitValue)
            return page.waitForTimeout(1000)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Optimization performance probe completed')
        })
    }

    ClientEvents.tick(function () {
        if (!samplingActive || Client.player === null) {
            return
        }
        const now = Date.now()
        if (samplingLastMs === 0 || now - samplingLastMs >= 1000) {
            samplingSamples.push(Number(Minecraft.getInstance().getFps()))
            samplingLastMs = now
        }
    })

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('optperf-script-started', 'PASS', 'optimization performance probe')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
