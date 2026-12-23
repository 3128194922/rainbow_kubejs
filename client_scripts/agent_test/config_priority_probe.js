(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const configPriorityProbeRunId = String(PlaywrightTest.runId())
    if (!configPriorityProbeRunId.startsWith('pwsp-config-')) {
        return
    }

    let configPriorityProbeCompleted = false

    function readRuntimeConfig() {
        const LivingHorizonsConfig = Java.loadClass('dev.thekryzzz.livinghorizons.config.LivingHorizonsConfig')
        const Preset = Java.loadClass('dev.thekryzzz.livinghorizons.config.Preset')
        const ParticularConfig = Java.loadClass('com.leclowndu93150.particular.ParticularConfig')
        const VolumeConfig = Java.loadClass('dev.arbor.extrasoundsnext.sounds.VolumeConfig')
        const SoundEntry = Java.loadClass('dev.arbor.extrasoundsnext.sounds.SoundEntry')
        const AppleSkinConfig = Java.loadClass('squeek.appleskin.ModConfig')

        const living = LivingHorizonsConfig.get()
        const preset = Preset.matching(living)
        const failures = []

        const expectedLiving = {
            enabled: true,
            sunShadows: true,
            cloudShadows: false,
            lightShafts: false,
            pebbles: false,
            groundTwigs: false,
            mushrooms: false,
            shells: false,
            fallenLeaves: false,
            waterRipples: false,
            rainRipples: false,
            waterfalls: false,
            fireflies: false,
            fallingLeaves: false,
            leafSnow: false,
            airParticles: false,
            fireEmbers: false,
            desertLife: false,
            coldLife: false
        }
        const expectedLivingNumbers = {
            tuftDensity: 0.75,
            tuftDistance: 32,
            pebbleAmount: 0.7,
            fallenLeafAmount: 0.5,
            rippleAmount: 0.8,
            lifeAmount: 0.85
        }
        const expectedParticular = {
            waterSplash: true,
            cascades: true,
            waterfallSpray: true,
            fireflies: true,
            fallingLeaves: true,
            cascadeMist: true,
            leafSnow: true,
            coldBreath: true,
            footstepDust: true,
            pollen: true,
            embers: true,
            tumbleweeds: true,
            rainRipples: false
        }

        const livingValues = {}
        Object.keys(expectedLiving).forEach(function (key) {
            livingValues[key] = Boolean(living[key])
            if (livingValues[key] !== expectedLiving[key]) {
                failures.push('living.' + key + '=' + livingValues[key])
            }
        })
        Object.keys(expectedLivingNumbers).forEach(function (key) {
            var actual = Number(living[key])
            livingValues[key] = actual
            if (Math.abs(actual - expectedLivingNumbers[key]) > 0.000001) {
                failures.push('living.' + key + '=' + actual)
            }
        })

        const particularValues = {}
        Object.keys(expectedParticular).forEach(function (key) {
            particularValues[key] = key === 'cascadeMist'
                ? Boolean(ParticularConfig.COMMON.cascadeMist.get())
                : Boolean(ParticularConfig[key]())
            if (particularValues[key] !== expectedParticular[key]) {
                failures.push('particular.' + key + '=' + particularValues[key])
            }
        })

        const extraSoundsBowPull = Boolean(VolumeConfig.isSoundEnabled(SoundEntry.BOW_PULL))
        const appleSkinFoodHealthHudOverlay = Boolean(AppleSkinConfig.SHOW_FOOD_HEALTH_HUD_OVERLAY.get())
        if (extraSoundsBowPull) {
            failures.push('extrasounds.bow_pull=true')
        }
        if (appleSkinFoodHealthHudOverlay) {
            failures.push('appleskin.showFoodHealthHudOverlay=true')
        }
        return {
            runId: configPriorityProbeRunId,
            livingPreset: preset === null ? 'custom' : String(preset.key),
            living: livingValues,
            particular: particularValues,
            extraSoundsBowPull: extraSoundsBowPull,
            appleSkinFoodHealthHudOverlay: appleSkinFoodHealthHudOverlay,
            failures: failures
        }
    }

    ClientEvents.tick(function () {
        if (configPriorityProbeCompleted || Client.player === null) {
            return
        }
        configPriorityProbeCompleted = true
        try {
            var configPriorityProbeResult = readRuntimeConfig()
            console.info('[CONFIG-PRIORITY-VERIFY] ' + JSON.stringify(configPriorityProbeResult))
            if (configPriorityProbeResult.failures.length === 0) {
                PlaywrightTest.record('config-priority-runtime', 'PASS', JSON.stringify(configPriorityProbeResult))
                console.info('[CONFIG-PRIORITY-VERIFY] PASS')
            } else {
                PlaywrightTest.record('config-priority-runtime', 'FAIL', configPriorityProbeResult.failures.join(','))
                console.error('[CONFIG-PRIORITY-VERIFY] FAIL ' + configPriorityProbeResult.failures.join(','))
            }
        } catch (configPriorityProbeError) {
            PlaywrightTest.record('config-priority-runtime', 'FAIL', String(configPriorityProbeError))
            console.error('[CONFIG-PRIORITY-VERIFY] ERROR ' + String(configPriorityProbeError))
        }
    })
})()
