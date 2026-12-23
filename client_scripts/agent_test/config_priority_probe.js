(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const configPriorityProbeRunId = String(PlaywrightTest.runId())
    if (!configPriorityProbeRunId.startsWith('pwsp-config-')) {
        return
    }

    const FxConfig = Java.loadClass('com.misanthropy.linggango.let_there_be_atmosphere.client.fx.FxConfig')
    const LivingHorizonsConfig = Java.loadClass('dev.thekryzzz.livinghorizons.config.LivingHorizonsConfig')
    const Preset = Java.loadClass('dev.thekryzzz.livinghorizons.config.Preset')
    const ParticularConfig = Java.loadClass('com.leclowndu93150.particular.ParticularConfig')
    const ParticleRainConfigManager = Java.loadClass('pigcart.particlerain.config.ConfigManager')
    const HoarfrostClientConfig = Java.loadClass('com.pockyl.hoarfrost.ClientConfig')
    const ExplosiveConfig = Java.loadClass('dev.xylonity.explosiveenhancement.config.ExplosiveEnhancementConfig')
    const VolumeConfig = Java.loadClass('dev.arbor.extrasoundsnext.sounds.VolumeConfig')
    const SoundEntry = Java.loadClass('dev.arbor.extrasoundsnext.sounds.SoundEntry')
    const AppleSkinConfig = Java.loadClass('squeek.appleskin.ModConfig')

    const expectedFxBooleans = {
        groundLitter: true,
        fallingLeaves: false,
        litterSounds: false,
        waterReflections: false,
        skyReflection: true,
        sunShadows: true,
        cloudShadows: true,
        ambientOcclusion: true,
        indoorSunbeams: false,
        bloomEnabled: true,
        gradeEnabled: true,
        grassBlades: false,
        windSway: true,
        stormRain: false,
        stormClouds: false,
        stormBolts: false,
        wetSurfaces: true,
        blizzard: false,
        screenFrost: true,
        tumbleweeds: false,
        fireflies: false,
        breathPuffs: false,
        footstepPuffs: false,
        puddles: true,
        rainSplashes: false,
        caveDust: false,
        caveSparkle: true,
        caveDrips: false,
        waterfallFoam: false,
        shoreFoam: false,
        riverFoam: true,
        ripples: false,
        rainRings: false,
        livingWind: false,
        windParticles: false,
        windBits: false,
        windStreaks: false,
        caustics: true,
        waterSparkles: true,
        starSky: true
    }

    const expectedFxNumbers = {
        groundLitterAmount: 0.0,
        fallingLeavesAmount: 0.0,
        shadowResolution: 2.0,
        grassBladesDensity: 1.0
    }

    const expectedParticular = {
        waterSplash: true,
        cascades: true,
        waterfallSpray: true,
        fireflies: true,
        fallingLeaves: false,
        caveDust: true,
        rainRipples: false,
        waterDripRipples: true,
        cascadeMist: true,
        leafSnow: true,
        coldBreath: true,
        footstepDust: true,
        pollen: true,
        spores: true,
        embers: true,
        tumbleweeds: true,
        rainbows: true
    }

    const expectedLivingBooleans = {
        enabled: true,
        depthFog: false,
        softFogEdge: false,
        caveFog: false,
        colorGrading: false,
        skyGradient: false,
        cloudShading: false,
        aerialPerspective: false,
        groundFog: false,
        biomeAtmosphere: false,
        biomeFog: false,
        heatShimmer: false,
        wetSurfaces: false,
        lightningGlow: false,
        slantedRain: false,
        twinklingStars: false,
        milkyWay: false,
        aurora: false,
        shootingStars: false,
        sunShading: false,
        sunShadows: false,
        cloudShadows: false,
        contactShadows: false,
        lightShafts: false,
        sunGlare: false,
        sunRays: false,
        vignette: false,
        warmLight: false,
        moonlight: false,
        torchFlicker: false,
        sunGlitter: false,
        snowGlitter: false,
        moonGlitter: false,
        waterCaustics: false,
        cloudTint: false,
        waterRipples: true,
        rainRipples: false,
        shoreWaves: true,
        surfSpray: true,
        oceanSwells: true,
        boatWakes: true,
        grassTufts: false,
        miniFlowers: false,
        pebbles: false,
        groundTwigs: false,
        mushrooms: false,
        shells: false,
        fallenLeaves: false,
        windGusts: false,
        treeTwigs: false,
        smokeWind: false,
        footprints: true,
        waterfalls: false,
        leafSnow: false,
        fireEmbers: false,
        lavaSteam: false,
        crystalGlints: true,
        fallingLeaves: false,
        floatingLeaves: true,
        windStreaks: false,
        wetDrips: true,
        swampBubbles: true,
        elytraTrails: true,
        plantSway: false,
        leavesSway: false,
        butterflies: true,
        fireflies: false,
        birds: true,
        waterLife: true,
        airParticles: false,
        desertLife: false,
        coldLife: false,
        livingWorld: true
    }

    const expectedLivingNumbers = {
        tuftDensity: 0.75,
        tuftDistance: 32,
        pebbleAmount: 0.7,
        fallenLeafAmount: 0.5,
        rippleAmount: 0.8,
        lifeAmount: 0.85
    }

    let configPriorityProbeCompleted = false

    function readRuntimeConfig() {
        const living = LivingHorizonsConfig.get()
        const livingClass = living.getClass()
        const preset = Preset.matching(living)
        const particleRainConfig = ParticleRainConfigManager.getConfig()
        const failures = []
        const fxBooleans = {}
        const fxNumbers = {}
        const particular = {}
        const livingValues = {}
        Object.keys(expectedFxBooleans).forEach(function (fieldName) {
            fxBooleans[fieldName] = Boolean(FxConfig[fieldName])
            if (fxBooleans[fieldName] !== expectedFxBooleans[fieldName]) {
                failures.push('let_there_be_atmosphere.' + fieldName + '=' + fxBooleans[fieldName])
            }
        })
        Object.keys(expectedFxNumbers).forEach(function (fieldName) {
            fxNumbers[fieldName] = Number(FxConfig[fieldName])
            if (Math.abs(fxNumbers[fieldName] - expectedFxNumbers[fieldName]) > 0.000001) {
                failures.push('let_there_be_atmosphere.' + fieldName + '=' + fxNumbers[fieldName])
            }
        })
        Object.keys(expectedParticular).forEach(function (fieldName) {
            particular[fieldName] = fieldName === 'cascadeMist'
                ? Boolean(ParticularConfig.COMMON.cascadeMist.get())
                : Boolean(ParticularConfig[fieldName]())
            if (particular[fieldName] !== expectedParticular[fieldName]) {
                failures.push('particular.' + fieldName + '=' + particular[fieldName])
            }
        })
        Object.keys(expectedLivingBooleans).forEach(function (fieldName) {
            livingValues[fieldName] = Boolean(livingClass.getField(fieldName).getBoolean(living))
            if (livingValues[fieldName] !== expectedLivingBooleans[fieldName]) {
                failures.push('livinghorizons.' + fieldName + '=' + livingValues[fieldName])
            }
        })
        Object.keys(expectedLivingNumbers).forEach(function (fieldName) {
            const actual = Number(livingClass.getField(fieldName).getDouble(living))
            livingValues[fieldName] = actual
            if (Math.abs(actual - expectedLivingNumbers[fieldName]) > 0.000001) {
                failures.push('livinghorizons.' + fieldName + '=' + actual)
            }
        })

        const particleRain = {
            particleAmount: Number(particleRainConfig.perf.particleAmount),
            particleStormDensity: Number(particleRainConfig.perf.particleStormDensity),
            particleDistance: Number(particleRainConfig.perf.particleDistance),
            surfaceRange: Number(particleRainConfig.perf.surfaceRange),
            renderDefaultRain: Boolean(particleRainConfig.compat.renderDefaultRain),
            renderDefaultSnow: Boolean(particleRainConfig.compat.renderDefaultSnow),
            doDefaultSplashing: Boolean(particleRainConfig.compat.doDefaultSplashing)
        }
        if (particleRain.particleAmount !== 1500 || Math.abs(particleRain.particleStormDensity - 1.5) > 0.000001 ||
            particleRain.particleDistance !== 16 || particleRain.surfaceRange !== 100 ||
            particleRain.renderDefaultRain || particleRain.renderDefaultSnow || particleRain.doDefaultSplashing) {
            failures.push('particlerain=' + JSON.stringify(particleRain))
        }

        const hoarfrost = {
            quality: String(HoarfrostClientConfig.QUALITY.get()),
            snowfall: Boolean(HoarfrostClientConfig.SNOWFALL.get()),
            density: Number(HoarfrostClientConfig.DENSITY.get()),
            distant: Boolean(HoarfrostClientConfig.DISTANT.get()),
            particleRain: Boolean(HoarfrostClientConfig.PARTICLE_RAIN.get()),
            livingWind: Boolean(HoarfrostClientConfig.LIVING_WIND.get())
        }
        if (hoarfrost.quality !== 'HIGH' || !hoarfrost.snowfall || Math.abs(hoarfrost.density - 1.0) > 0.000001 ||
            !hoarfrost.distant || !hoarfrost.particleRain || !hoarfrost.livingWind) {
            failures.push('hoarfrost=' + JSON.stringify(hoarfrost))
        }

        const explosive = {
            modEnabled: Boolean(ExplosiveConfig.modEnabled.get()),
            showDefaultExplosion: Boolean(ExplosiveConfig.showDefaultExplosion.get()),
            showDefaultExplosionUnderwater: Boolean(ExplosiveConfig.showDefaultExplosionUnderwater.get())
        }
        if (!explosive.modEnabled || explosive.showDefaultExplosion || explosive.showDefaultExplosionUnderwater) {
            failures.push('explosive=' + JSON.stringify(explosive))
        }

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
            fx: fxBooleans,
            fxNumbers: fxNumbers,
            particular: particular,
            living: livingValues,
            particleRain: particleRain,
            hoarfrost: hoarfrost,
            explosive: explosive,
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
