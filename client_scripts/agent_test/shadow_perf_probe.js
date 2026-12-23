/*
 * Normal-world shadow A/B probe for pwsp-shadowperf-* runs.
 * Builds an identical shadow rig in a normal land scene and a snowy scene,
 * then samples clear/rain/snow at a fixed time of day.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-shadowperf-') !== 0) {
        return
    }

    const FxConfigClass = Java.loadClass('com.misanthropy.linggango.let_there_be_atmosphere.client.fx.FxConfig')
    const LivingConfigClass = Java.loadClass('dev.thekryzzz.livinghorizons.config.LivingHorizonsConfig')
    const IntegerClass = Java.loadClass('java.lang.Integer')

    let page = null
    let stage = 'startup'
    let samplingActive = false
    let samplingLastMs = 0
    let samplingSamples = []
    let originalLimitValue = null
    let originalLimit = 0
    let sceneResults = {}
    let scanResult = null

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-SHADOWPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function fail(error) {
        samplingActive = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-SHADOWPERF] FAILED ' + detail)
        try {
            if (originalLimitValue !== null) {
                Minecraft.getInstance().options.framerateLimit().set(originalLimitValue)
            }
        } catch (restoreError) {
            console.error('[PW-SHADOWPERF] cleanup failed: ' + String(restoreError))
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('shadowperf-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function readConfig() {
        const living = LivingConfigClass.get()
        const livingClass = living.getClass()
        const ltba = {
            sunShadows: Boolean(FxConfigClass.sunShadows),
            cloudShadows: Boolean(FxConfigClass.cloudShadows),
            shadowResolution: Number(FxConfigClass.shadowResolution)
        }
        const livingValues = {
            sunShading: Boolean(livingClass.getField('sunShading').getBoolean(living)),
            sunShadows: Boolean(livingClass.getField('sunShadows').getBoolean(living)),
            cloudShadows: Boolean(livingClass.getField('cloudShadows').getBoolean(living)),
            contactShadows: Boolean(livingClass.getField('contactShadows').getBoolean(living)),
            shadowStrength: Number(livingClass.getField('shadowStrength').getDouble(living))
        }
        let profile = 'mixed_or_other'
        if (ltba.sunShadows && ltba.cloudShadows && ltba.shadowResolution === 2 &&
            !livingValues.sunShadows && !livingValues.cloudShadows) {
            profile = 'ltba_fullres'
        } else if (!ltba.sunShadows && !ltba.cloudShadows &&
            livingValues.sunShadows && livingValues.cloudShadows) {
            profile = 'living_horizons'
        }
        return {
            profile: profile,
            ltba: ltba,
            living: livingValues
        }
    }

    function readPlayerState() {
        const mc = Minecraft.getInstance()
        const player = mc.player
        const level = mc.level
        const pos = player.blockPosition()
        const holder = level.getBiome(pos)
        const key = holder.unwrapKey().orElse(null)
        return {
            x: Math.round(Number(player.x) * 100) / 100,
            y: Math.round(Number(player.y) * 100) / 100,
            z: Math.round(Number(player.z) * 100) / 100,
            yaw: Math.round(Number(player.yaw) * 100) / 100,
            pitch: Math.round(Number(player.pitch) * 100) / 100,
            biome: key === null ? 'unknown' : String(key.location()),
            isRaining: Boolean(level.isRaining()),
            isThundering: Boolean(level.isThundering()),
            fps: Number(mc.getFps()),
            fpsLimit: Number(mc.options.framerateLimit().get())
        }
    }

    function fixedScenes() {
        return {
            normal: { x: 466, z: -323, biome: 'minecraft:plains' },
            snow: { x: 1234, z: -611, biome: 'minecraft:snowy_plains' }
        }
    }

    function chainCommand(commands, index) {
        if (index >= commands.length) {
            return page.waitForTimeout(50)
        }
        return page.chat().command(commands[index]).then(function () {
            return chainCommand(commands, index + 1)
        })
    }

    function buildShadowRig(floorBlock) {
        const commands = [
            'fill ~-14 ~ ~-2 ~14 ~11 ~24 minecraft:air',
            'fill ~-14 ~-1 ~-2 ~14 ~-1 ~24 ' + floorBlock,
            'fill ~-9 ~ ~10 ~-7 ~4 ~12 minecraft:stone',
            'fill ~-1 ~ ~16 ~1 ~4 ~18 minecraft:stone',
            'fill ~7 ~ ~9 ~9 ~4 ~11 minecraft:stone',
            'fill ~-4 ~ ~13 ~-2 ~4 ~15 minecraft:oak_log',
            'fill ~-10 ~5 ~9 ~10 ~5 ~19 minecraft:stone',
            'fill ~3 ~4 ~13 ~5 ~6 ~15 minecraft:oak_leaves'
        ]
        return chainCommand(commands, 0)
    }

    function teleportToScene(scene) {
        return page.chat().command('forceload add ' + scene.x + ' ' + scene.z)
            .then(function () {
                return page.waitForTimeout(2000)
            })
            .then(function () {
                return page.chat().command('execute in minecraft:overworld positioned ' + scene.x + ' 320 ' + scene.z +
                    ' positioned over motion_blocking_no_leaves run tp @s ~ ~ ~ 0 12')
            })
            .then(function () {
                return page.waitForTimeout(3000)
            })
            .then(function () {
                return page.chat().command('kill @e[type=!player,distance=..96]')
            })
            .then(function () {
                return page.waitForTimeout(300)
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

    function sampleWeather(sceneName, weatherCommand, warmupMs) {
        return chainCommand([weatherCommand], 0)
            .then(function () {
                return page.waitForTimeout(warmupMs)
            })
            .then(function () {
                record('weather-' + sceneName, JSON.stringify({
                    player: readPlayerState(),
                    config: readConfig().profile
                }))
                startSampling()
                return page.waitForTimeout(15000)
            })
            .then(function () {
                const stats = stopSampling()
                sceneResults[sceneName] = {
                    fps: stats,
                    state: readPlayerState()
                }
                return page.screenshot().capture(screenshotPath('shadow-' + sceneName))
            })
            .then(function () {
                record('screenshot:shadow-' + sceneName, screenshotPath('shadow-' + sceneName))
                record('sample-' + sceneName, JSON.stringify(sceneResults[sceneName]))
            })
    }

    function runScenario() {
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            record('entered-normal-world', String(PlaywrightTest.worldName()))
            const commands = [
                'gamerule sendCommandFeedback false',
                'gamerule doDaylightCycle false',
                'gamerule doWeatherCycle false',
                'gamerule doMobSpawning false',
                'time set 8000',
                'weather clear 1000000',
                'gamemode creative @s',
                'effect clear @s'
            ]
            return chainCommand(commands, 0)
        }).then(function () {
            scanResult = fixedScenes()
            record('scene-scan', JSON.stringify(scanResult))
            return teleportToScene(scanResult.normal)
        }).then(function () {
            const normalState = readPlayerState()
            record('normal-scene-state', JSON.stringify(normalState))
            if (normalState.biome !== 'minecraft:plains') {
                throw new Error('正常场景群系不符: ' + normalState.biome)
            }
            return buildShadowRig('minecraft:grass_block')
        }).then(function () {
            const options = Minecraft.getInstance().options
            originalLimitValue = options.framerateLimit().get()
            originalLimit = Number(originalLimitValue)
            options.framerateLimit().set(IntegerClass.valueOf('260'))
            record('fps-cap-set', String(originalLimit) + ' -> ' + Number(options.framerateLimit().get()))
            return page.waitForTimeout(10000)
        }).then(function () {
            record('runtime-config', JSON.stringify(readConfig()))
            record('normal-scene-built', JSON.stringify(readPlayerState()))
            return page.screenshot().capture(screenshotPath('shadow-rig-normal'))
        }).then(function () {
            return sampleWeather('clear', 'weather clear 1000000', 7000)
        }).then(function () {
            return sampleWeather('rain', 'weather rain 1000000', 9000)
        }).then(function () {
            return chainCommand(['weather clear 1000000'], 0)
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return teleportToScene(scanResult.snow)
        }).then(function () {
            const snowState = readPlayerState()
            record('snow-scene-state', JSON.stringify(snowState))
            if (String(snowState.biome).indexOf('snowy_') !== 0 &&
                String(snowState.biome).indexOf('minecraft:snowy_') !== 0) {
                throw new Error('雪地场景群系不符: ' + snowState.biome)
            }
            return buildShadowRig('minecraft:snow_block')
        }).then(function () {
            return page.waitForTimeout(12000)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('shadow-rig-snow'))
        }).then(function () {
            return sampleWeather('snow-clear', 'weather clear 1000000', 7000)
        }).then(function () {
            return sampleWeather('snow', 'weather rain 1000000', 9000)
        }).then(function () {
            const options = Minecraft.getInstance().options
            options.framerateLimit().set(originalLimitValue)
            return chainCommand(['weather clear 1000000'], 0)
        }).then(function () {
            const result = {
                runId: probeRunId,
                world: String(PlaywrightTest.worldName()),
                sampleSeconds: 15,
                scenes: scanResult,
                config: readConfig(),
                results: sceneResults,
                finalState: readPlayerState()
            }
            console.info('[SHADOWPERF-SUMMARY] ' + JSON.stringify(result))
            PlaywrightTest.record('shadowperf-summary', 'PASS', JSON.stringify(result))
            PlaywrightTest.finish('PASS', 'Shadow performance probe completed')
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
            PlaywrightTest.record('shadowperf-script-started', 'PASS', 'normal-world shadow probe')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
