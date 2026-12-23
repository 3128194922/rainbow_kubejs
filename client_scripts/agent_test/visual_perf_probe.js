/*
 * Isolated-desktop FPS and runtime-config probe for visual-effect tuning.
 * Runs only for Playwright run ids starting with pwsp-vperf-.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-vperf-') !== 0) {
        return
    }

    const FxConfigClass = Java.loadClass('com.misanthropy.linggango.let_there_be_atmosphere.client.fx.FxConfig')
    const LivingConfigClass = Java.loadClass('dev.thekryzzz.livinghorizons.config.LivingHorizonsConfig')
    const ParticularConfigClass = Java.loadClass('com.leclowndu93150.particular.ParticularConfig')
    const ParticleRainConfigManagerClass = Java.loadClass('pigcart.particlerain.config.ConfigManager')
    const HoarfrostClientConfigClass = Java.loadClass('com.pockyl.hoarfrost.ClientConfig')
    const ExplosiveConfigClass = Java.loadClass('dev.xylonity.explosiveenhancement.config.ExplosiveEnhancementConfig')

    const fxBooleanFields = [
        'groundLitter',
        'fallingLeaves',
        'litterSounds',
        'waterReflections',
        'skyReflection',
        'sunShadows',
        'cloudShadows',
        'ambientOcclusion',
        'indoorSunbeams',
        'bloomEnabled',
        'gradeEnabled',
        'grassBlades',
        'windSway',
        'stormRain',
        'stormClouds',
        'stormBolts',
        'wetSurfaces',
        'blizzard',
        'screenFrost',
        'tumbleweeds',
        'fireflies',
        'breathPuffs',
        'footstepPuffs',
        'puddles',
        'rainSplashes',
        'caveDust',
        'caveSparkle',
        'caveDrips',
        'waterfallFoam',
        'shoreFoam',
        'riverFoam',
        'ripples',
        'rainRings',
        'livingWind',
        'windParticles',
        'windBits',
        'windStreaks',
        'caustics',
        'waterSparkles',
        'starSky',
        'puddles',
        'riverFoam',
        'screenFrost'
    ]

    const fxNumberFields = [
        'groundLitterAmount',
        'fallingLeavesAmount',
        'shadowResolution',
        'grassBladesDensity',
        'waterReflectionStrength',
        'ambientOcclusionStrength'
    ]

    const particularBooleans = [
        'waterSplash',
        'cascades',
        'waterfallSpray',
        'fireflies',
        'fallingLeaves',
        'caveDust',
        'rainRipples',
        'waterDripRipples',
        'cascadeMist',
        'leafSnow',
        'coldBreath',
        'footstepDust',
        'pollen',
        'spores',
        'embers',
        'tumbleweeds',
        'rainbows'
    ]

    const livingBooleanFields = [
        'enabled',
        'sunShadows',
        'cloudShadows',
        'lightShafts',
        'grassTufts',
        'miniFlowers',
        'pebbles',
        'groundTwigs',
        'mushrooms',
        'shells',
        'fallenLeaves',
        'waterRipples',
        'rainRipples',
        'floorLeaves',
        'fallingLeaves',
        'fireflies'
    ]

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
        console.info('[PW-VPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function readStaticBoolean(configClass, fieldName) {
        return Boolean(configClass[fieldName])
    }

    function readStaticNumber(configClass, fieldName) {
        return Number(configClass[fieldName])
    }

    function readLivingBoolean(living, livingClass, fieldName) {
        return Boolean(livingClass.getField(fieldName).getBoolean(living))
    }

    function readRuntimeConfig() {
        const fx = {}
        const fxNumbers = {}
        const particular = {}
        const living = LivingConfigClass.get()
        const livingClass = living.getClass()
        const livingValues = {}
        const particleRainConfig = ParticleRainConfigManagerClass.getConfig()
        const hoarfrost = {
            quality: String(HoarfrostClientConfigClass.QUALITY.get()),
            snowfall: Boolean(HoarfrostClientConfigClass.SNOWFALL.get()),
            density: Number(HoarfrostClientConfigClass.DENSITY.get()),
            distant: Boolean(HoarfrostClientConfigClass.DISTANT.get()),
            particleRain: Boolean(HoarfrostClientConfigClass.PARTICLE_RAIN.get())
        }
        const explosive = {
            modEnabled: Boolean(ExplosiveConfigClass.modEnabled.get()),
            showDefaultExplosion: Boolean(ExplosiveConfigClass.showDefaultExplosion.get()),
            showDefaultExplosionUnderwater: Boolean(ExplosiveConfigClass.showDefaultExplosionUnderwater.get())
        }

        let index = 0
        for (index = 0; index < fxBooleanFields.length; index++) {
            fx[fxBooleanFields[index]] = readStaticBoolean(FxConfigClass, fxBooleanFields[index])
        }
        for (index = 0; index < fxNumberFields.length; index++) {
            fxNumbers[fxNumberFields[index]] = readStaticNumber(FxConfigClass, fxNumberFields[index])
        }
        for (index = 0; index < particularBooleans.length; index++) {
            if (particularBooleans[index] === 'cascadeMist') {
                particular[particularBooleans[index]] = Boolean(ParticularConfigClass.COMMON.cascadeMist.get())
            } else {
                particular[particularBooleans[index]] = Boolean(ParticularConfigClass[particularBooleans[index]]())
            }
        }
        for (index = 0; index < livingBooleanFields.length; index++) {
            try {
                livingValues[livingBooleanFields[index]] = readLivingBoolean(living, livingClass, livingBooleanFields[index])
            } catch (missingFieldError) {
                livingValues[livingBooleanFields[index]] = 'unavailable'
            }
        }

        return {
            fx: fx,
            fxNumbers: fxNumbers,
            particular: particular,
            living: livingValues,
            particleRain: {
                particleAmount: Number(particleRainConfig.perf.particleAmount),
                particleStormDensity: Number(particleRainConfig.perf.particleStormDensity),
                particleDistance: Number(particleRainConfig.perf.particleDistance),
                surfaceRange: Number(particleRainConfig.perf.surfaceRange),
                renderDefaultRain: Boolean(particleRainConfig.compat.renderDefaultRain),
                renderDefaultSnow: Boolean(particleRainConfig.compat.renderDefaultSnow),
                doDefaultSplashing: Boolean(particleRainConfig.compat.doDefaultSplashing)
            },
            hoarfrost: hoarfrost,
            explosive: explosive
        }
    }

    function fail(error) {
        samplingActive = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-VPERF] FAILED ' + detail)
        try {
            if (originalLimitValue !== null) {
                Minecraft.getInstance().options.framerateLimit().set(originalLimitValue)
            }
        } catch (restoreError) {
            console.error('[PW-VPERF] cleanup failed: ' + String(restoreError))
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('vperf-failure')).then(function () {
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
            record('entered-vperf-world', String(PlaywrightTest.worldName()))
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
            const options = Minecraft.getInstance().options
            originalLimitValue = options.framerateLimit().get()
            originalLimit = Number(originalLimitValue)
            const Integer = Java.loadClass('java.lang.Integer')
            options.framerateLimit().set(Integer.valueOf('260'))
            record('fps-cap-set', String(originalLimit) + ' -> ' + Number(options.framerateLimit().get()))
            return page.waitForTimeout(10000)
        }).then(function () {
            record('runtime-config', JSON.stringify(readRuntimeConfig()))
            return page.screenshot().capture(screenshotPath('vperf-before-measure'))
        }).then(function () {
            record('screenshot:vperf-before-measure', screenshotPath('vperf-before-measure'))
            startSampling()
            return page.waitForTimeout(15000)
        }).then(function () {
            const stats = stopSampling()
            const result = {
                runId: probeRunId,
                fpsOriginalLimit: originalLimit,
                fpsSampleSeconds: 15,
                fps: stats,
                runtimeConfig: readRuntimeConfig()
            }
            console.info('[VPERF-SUMMARY] ' + JSON.stringify(result))
            PlaywrightTest.record('vperf-summary', 'PASS', JSON.stringify(result))
            return page.screenshot().capture(screenshotPath('vperf-after-measure'))
        }).then(function () {
            record('screenshot:vperf-after-measure', screenshotPath('vperf-after-measure'))
            return page.chat().command('weather rain 100000')
        }).then(function () {
            return page.waitForTimeout(4000)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('vperf-rain'))
        }).then(function () {
            record('screenshot:vperf-rain', screenshotPath('vperf-rain'))
            return page.chat().command('weather clear 1000000')
        }).then(function () {
            return page.chat().command('time set midnight')
        }).then(function () {
            return page.waitForTimeout(3500)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('vperf-night'))
        }).then(function () {
            record('screenshot:vperf-night', screenshotPath('vperf-night'))
            return page.chat().command('time set noon')
        }).then(function () {
            const options = Minecraft.getInstance().options
            options.framerateLimit().set(originalLimitValue)
            return page.waitForTimeout(1000)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Visual performance probe completed')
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
            PlaywrightTest.record('vperf-script-started', 'PASS', 'visual performance probe')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
