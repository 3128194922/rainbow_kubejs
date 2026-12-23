/*
 * Normal-world plantSway A/B probe for pwsp-swayperf-* runs.
 * Builds a dense grass/flower patch on the fixed plains scene and samples FPS
 * twice per launch while logging the runtime sway config.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-swayperf-') !== 0) {
        return
    }

    const LivingConfigClass = Java.loadClass('dev.thekryzzz.livinghorizons.config.LivingHorizonsConfig')
    const FxConfigClass = Java.loadClass('com.misanthropy.linggango.let_there_be_atmosphere.client.fx.FxConfig')
    const LivingClientClass = Java.loadClass('dev.thekryzzz.livinghorizons.client.LivingHorizonsClient')
    const SodiumShaderPatchClass = Java.loadClass('dev.thekryzzz.livinghorizons.client.sway.SodiumShaderPatch')
    const SwayMarkerClass = Java.loadClass('dev.thekryzzz.livinghorizons.client.sway.SwayMarker')
    const ForgeRegistriesClass = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ResourceLocationClass = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const WindSwayClass = Java.loadClass('com.misanthropy.linggango.let_there_be_atmosphere.client.fx.WindSway')
    const IntegerClass = Java.loadClass('java.lang.Integer')

    let page = null
    let stage = 'startup'
    let samplingActive = false
    let samplingLastMs = 0
    let samplingSamples = []
    let originalLimitValue = null
    let originalLimit = 0
    let samples = {}

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-SWAYPERF] ' + name + ' PASS ' + String(detail || ''))
    }

    function readConfig() {
        const living = LivingConfigClass.get()
        const livingClass = living.getClass()
        return {
            enabled: Boolean(livingClass.getField('enabled').getBoolean(living)),
            plantSway: Boolean(livingClass.getField('plantSway').getBoolean(living)),
            leavesSway: Boolean(livingClass.getField('leavesSway').getBoolean(living)),
            ltbaWindSway: Boolean(FxConfigClass.windSway),
            windGusts: Boolean(livingClass.getField('windGusts').getBoolean(living)),
            grassTufts: Boolean(livingClass.getField('grassTufts').getBoolean(living)),
            miniFlowers: Boolean(livingClass.getField('miniFlowers').getBoolean(living))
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
            fps: Number(mc.getFps()),
            fpsLimit: Number(mc.options.framerateLimit().get())
        }
    }

    function readSwayDiagnostics() {
        return {
            livingWorldPackEnabled: Boolean(LivingClientClass.isLivingWorldEnabled()),
            sodiumShaderPatchSeen: Boolean(SodiumShaderPatchClass.seen),
            sodiumShaderPatchActive: Boolean(SodiumShaderPatchClass.active),
            swayMarkerShaderPackActive: Boolean(SwayMarkerClass.shaderPackActive),
            grassKind: markerKind('minecraft:grass'),
            poppyKind: markerKind('minecraft:poppy'),
            oakLeavesKind: markerKind('minecraft:oak_leaves'),
            plantMarkerAlphaHalf: Number(SwayMarkerClass.alpha(0, 0.5)),
            ltbaWindSwayTagged: Number(WindSwayClass.tagged)
        }
    }

    function markerKind(blockId) {
        try {
            var selectedBlock = ForgeRegistriesClass.BLOCKS.getValue(new ResourceLocationClass(blockId))
            return selectedBlock === null ? 'missing' : Number(SwayMarkerClass.kind(selectedBlock.defaultBlockState()))
        } catch (error) {
            return 'error:' + String(error)
        }
    }

    function fail(error) {
        samplingActive = false
        const detail = stage + ': ' + String(error)
        console.error('[PW-SWAYPERF] FAILED ' + detail)
        try {
            if (originalLimitValue !== null) {
                Minecraft.getInstance().options.framerateLimit().set(originalLimitValue)
            }
        } catch (restoreError) {
            console.error('[PW-SWAYPERF] cleanup failed: ' + String(restoreError))
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('swayperf-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function chainCommand(commands, index) {
        if (index >= commands.length) {
            return page.waitForTimeout(50)
        }
        return page.chat().command(commands[index]).then(function () {
            return chainCommand(commands, index + 1)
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

    function sampleOnce(label) {
        startSampling()
        return page.waitForTimeout(15000).then(function () {
            samples[label] = {
                fps: stopSampling(),
                state: readPlayerState()
            }
            record('sample-' + label, JSON.stringify(samples[label]))
        })
    }

    function buildVegetationRig() {
        const commands = [
            'kill @e[type=!player,distance=..96]',
            'fill ~-14 ~ ~-2 ~14 ~11 ~24 minecraft:air',
            'fill ~-14 ~-1 ~-2 ~14 ~-1 ~24 minecraft:grass_block',
            'fill ~-9 ~ ~10 ~-7 ~4 ~12 minecraft:stone',
            'fill ~-1 ~ ~16 ~1 ~4 ~18 minecraft:stone',
            'fill ~7 ~ ~9 ~9 ~4 ~11 minecraft:stone',
            'fill ~-4 ~ ~13 ~-2 ~4 ~15 minecraft:oak_log',
            'fill ~-10 ~5 ~9 ~10 ~5 ~19 minecraft:stone',
            'fill ~3 ~4 ~13 ~5 ~6 ~15 minecraft:oak_leaves',
            'fill ~-12 ~ ~2 ~-5 ~ ~22 minecraft:grass replace minecraft:air',
            'fill ~-4 ~ ~2 ~4 ~ ~22 minecraft:poppy replace minecraft:air',
            'fill ~5 ~ ~2 ~12 ~ ~22 minecraft:cornflower replace minecraft:air'
        ]
        return chainCommand(['forceload add 466 -323'], 0)
            .then(function () {
                return page.waitForTimeout(2500)
            })
            .then(function () {
                return page.chat().command('execute in minecraft:overworld positioned 466 320 -323 positioned over motion_blocking_no_leaves run tp @s ~ ~ ~ 0 12')
            })
            .then(function () {
                return page.waitForTimeout(3000)
            })
            .then(function () {
                return chainCommand(commands, 0)
            })
    }

    function runScenario() {
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            record('entered-normal-world', String(PlaywrightTest.worldName()))
            record('sway-diag-before', JSON.stringify(readSwayDiagnostics()))
            if (!LivingClientClass.isLivingWorldEnabled()) {
                LivingClientClass.setLivingWorldEnabled(true)
                Minecraft.getInstance().reloadResourcePacks()
                return page.waitForTimeout(9000)
            }
            return page.waitForTimeout(50)
        }).then(function () {
            record('sway-diag-after', JSON.stringify(readSwayDiagnostics()))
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
            return buildVegetationRig()
        }).then(function () {
            return page.waitForTimeout(14000)
        }).then(function () {
            const state = readPlayerState()
            record('scene-state', JSON.stringify(state))
            if (state.biome !== 'minecraft:plains') {
                throw new Error('正常场景群系不符: ' + state.biome)
            }
            const options = Minecraft.getInstance().options
            originalLimitValue = options.framerateLimit().get()
            originalLimit = Number(originalLimitValue)
            options.framerateLimit().set(IntegerClass.valueOf('260'))
            record('fps-cap-set', String(originalLimit) + ' -> ' + Number(options.framerateLimit().get()))
            return page.waitForTimeout(7000)
        }).then(function () {
            record('runtime-config', JSON.stringify(readConfig()))
            return page.screenshot().capture(screenshotPath('sway-motion-a'))
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('sway-motion-b'))
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('sway-motion-c'))
        }).then(function () {
            return page.screenshot().capture(screenshotPath('sway-rig'))
        }).then(function () {
            return sampleOnce('first')
        }).then(function () {
            return sampleOnce('second')
        }).then(function () {
            const result = {
                runId: probeRunId,
                world: String(PlaywrightTest.worldName()),
                sampleSeconds: 15,
                config: readConfig(),
                samples: samples,
                finalState: readPlayerState()
            }
            console.info('[SWAYPERF-SUMMARY] ' + JSON.stringify(result))
            PlaywrightTest.record('swayperf-summary', 'PASS', JSON.stringify(result))
            return page.screenshot().capture(screenshotPath('sway-after'))
        }).then(function () {
            const options = Minecraft.getInstance().options
            options.framerateLimit().set(originalLimitValue)
            PlaywrightTest.finish('PASS', 'Sway performance probe completed')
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
            PlaywrightTest.record('swayperf-script-started', 'PASS', 'normal-world sway probe')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
