/*
 * Agent-only Effectification regression probe (isolated TestClient singleplayer).
 *
 *   pwsp-efffunc-*  functional regression (fix verification):
 *     - unifier version stays constant while the world ticks normally and
 *       entities tick / spawn checks run (no MappingSync.clear during gameplay)
 *     - the dynamic mapping minecraft:resistance -> rainbow:resistance is applied
 *     - /reload rebuilds the unifier once and keeps the mappings effective
 *     - "Save and Quit to Title" clears the client mapping state exactly once
 *     - re-entering the world restores the mappings and stays stable again
 *
 *   pwsp-effperf-*  integrated-server Spark sampling (before/after comparison):
 *     - fixed scene (clear weather, noon, fixed pig grid around the player)
 *     - 30s warmup, then /spark profiler start --timeout 100 --interval 2 --save-to-file
 *       (spark's server platform defaults to its own server thread; a quoted --thread value
 *       is not supported by spark's greedy-string argument splitting)
 *     - records whether the unifier version changed while the profiler runs
 *
 * PlaywrightTest only exists for -PlaywrightRunId launches, so this file is inert
 * during normal play.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    const perfMode = probeRunId.indexOf('pwsp-effperf-') === 0
    const funcMode = probeRunId.indexOf('pwsp-efffunc-') === 0
    if (!perfMode && !funcMode) {
        return
    }

    const Effectification = Java.loadClass('dev.utherhel.effectification.Effectification')
    const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

    let page = null
    let stage = 'startup'
    let versionBefore = 0

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-EFF] ' + name + ' PASS ' + String(detail || ''))
    }

    function fail(error) {
        const detail = stage + ': ' + String(error)
        console.error('[PW-EFF] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('eff-failure')).then(function () {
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
            return page.waitForTimeout(4000)
        })
    }

    function unifierVersion() {
        return Number(Effectification.getEffectUnifierVersion())
    }

    function dynamicMappingCount() {
        return Number(Effectification.getDynamicMappings().size())
    }

    function activeEffectIds() {
        const ids = []
        const player = Minecraft.getInstance().player
        if (player === null) {
            return ids
        }
        const map = player.getActiveEffectsMap()
        const it = map.keySet().iterator()
        while (it.hasNext()) {
            const effect = it.next()
            const id = BuiltInRegistries.MOB_EFFECT.getKey(effect)
            ids.push(id === null ? 'unknown' : String(id))
        }
        return ids
    }

    function giveAndExpectResistance(label) {
        let attempts = 0
        function attempt() {
            attempts++
            return page.chat().command('effect give @s minecraft:resistance 30 0').then(function () {
                return page.waitForTimeout(1500)
            }).then(function () {
                const ids = activeEffectIds()
                if (ids.indexOf('rainbow:resistance') >= 0 && ids.indexOf('minecraft:resistance') < 0) {
                    return { ids: ids, attempts: attempts }
                }
                if (attempts >= 4) {
                    throw new Error('dynamic mapping not applied (' + label + '), active effects: ' + JSON.stringify(ids))
                }
                return page.waitForTimeout(900).then(function () {
                    return attempt()
                })
            })
        }
        return attempt()
    }

    function serverSample() {
        const server = Minecraft.getInstance().getSingleplayerServer()
        if (server === null) {
            return null
        }
        let chunks = -1
        let entities = -1
        try {
            let overworldLevel = server.overworld()
            chunks = Number(overworldLevel.getChunkSource().getLoadedChunksCount())
            let count = 0
            let it = overworldLevel.getAllEntities().iterator()
            while (it.hasNext()) {
                it.next()
                count++
            }
            entities = count
        } catch (sampleError) {
            console.info('[PW-EFF] serverSample failed: ' + String(sampleError))
        }
        return {
            tick: Number(server.getTickCount()),
            chunks: chunks,
            entities: entities,
            avgMspt: Math.round(Number(server.getAverageTickTime()) * 100) / 100,
            unifierVersion: unifierVersion(),
            dynamicMappings: dynamicMappingCount()
        }
    }

    function waitVersionChange(from, timeoutMs) {
        const deadline = Date.now() + timeoutMs
        function poll() {
            if (unifierVersion() !== from) {
                return page.waitForTimeout(10).then(function () {
                    return unifierVersion()
                })
            }
            if (Date.now() >= deadline) {
                throw new Error('/reload did not change the unifier version within ' + timeoutMs + 'ms')
            }
            return page.waitForTimeout(500).then(function () {
                return poll()
            })
        }
        return poll()
    }

    function sceneCommands() {
        const commands = [
            'gamerule sendCommandFeedback false',
            'gamerule doMobSpawning false',
            'gamerule doWeatherCycle false',
            'gamerule doDaylightCycle false',
            'time set 6000',
            'weather clear 1000000',
            'gamemode creative @s',
            'effect clear @s',
            'kill @e[type=!minecraft:player,tag=!effperf,tag=!efffunc,distance=..160]',
            'kill @e[type=minecraft:pig,tag=effperf]',
            'kill @e[type=minecraft:pig,tag=efffunc]'
        ]
        return commands
    }

    function pigGrid(tag, side) {
        const commands = []
        const start = -7
        let dx = 0
        let dz = 0
        for (dx = 0; dx < side; dx++) {
            for (dz = 0; dz < side; dz++) {
                const ox = start + dx * 2
                const oz = start + dz * 2
                commands.push('execute at @s run summon minecraft:pig ~' + ox + ' ~ ~' + oz +
                    ' {Tags:["' + tag + '"],PersistenceRequired:1b,Invulnerable:1b}')
            }
        }
        return commands
    }

    function runPerf() {
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            record('entered-world', String(PlaywrightTest.worldName()))
            return chainCommand(sceneCommands(), 0)
        }).then(function () {
            return chainCommand(pigGrid('effperf', 8), 0)
        }).then(function () {
            return page.waitForTimeout(5000)
        }).then(function () {
            record('scene-ready', JSON.stringify(serverSample()))
            return page.waitForTimeout(30000)
        }).then(function () {
            versionBefore = unifierVersion()
            record('warmup-done', JSON.stringify(serverSample()))
            return page.screenshot().capture(screenshotPath('effperf-scene'))
        }).then(function () {
            record('screenshot:effperf-scene', screenshotPath('effperf-scene'))
            stage = 'spark-start'
            // No --thread flag: spark's server platform defaults to its specific server thread
            // (spark >= 1.10 splits greedy command input on spaces, so a quoted name would not match).
            return page.chat().command('spark profiler start --timeout 100 --interval 2 --save-to-file')
        }).then(function () {
            record('spark-started', 'timeout=100 interval=2 default-server-thread save-to-file')
            return page.waitForTimeout(108000)
        }).then(function () {
            record('spark-mid', JSON.stringify(serverSample()))
            return page.waitForTimeout(12000)
        }).then(function () {
            const versionAfter = unifierVersion()
            const result = {
                world: String(PlaywrightTest.worldName()),
                unifierVersionBefore: versionBefore,
                unifierVersionAfter: versionAfter,
                versionStable: versionBefore === versionAfter,
                sample: serverSample()
            }
            record('spark-finished', JSON.stringify(result))
            console.info('[EFF-PERF-SUMMARY] ' + JSON.stringify(result))
            return page.screenshot().capture(screenshotPath('effperf-after'))
        }).then(function () {
            record('screenshot:effperf-after', screenshotPath('effperf-after'))
            PlaywrightTest.finish('PASS', 'Effectification integrated-server profile capture completed')
        })
    }

    function runFunc() {
        const results = {
            world: String(PlaywrightTest.worldName()),
            versions: {}
        }
        let v0 = 0
        let v1 = 0
        let v2 = 0
        let v3 = 0
        let v4 = 0
        let v5 = 0
        let v6 = 0
        let v7 = 0
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            record('entered-world', String(PlaywrightTest.worldName()))
            return chainCommand([
                'gamerule sendCommandFeedback false',
                'gamerule doWeatherCycle false',
                'time set 6000',
                'weather clear 1000000',
                'gamemode creative @s',
                'effect clear @s',
                'kill @e[type=minecraft:pig,tag=efffunc]'
            ], 0)
        }).then(function () {
            return chainCommand(pigGrid('efffunc', 4), 0)
        }).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            v0 = unifierVersion()
            results.versions.v0 = v0
            results.dynamicOnEnter = dynamicMappingCount()
            results.sceneOnEnter = serverSample()
            if (results.dynamicOnEnter <= 0) {
                throw new Error('no dynamic mappings loaded on world enter: ' + results.dynamicOnEnter)
            }
            return page.waitForTimeout(10000)
        }).then(function () {
            v1 = unifierVersion()
            results.versions.v1 = v1
            results.sceneAfterTicks = serverSample()
            results.stableDuringGameplay = v1 === v0
            if (v1 !== v0) {
                throw new Error('unifier version changed during normal gameplay: ' + v0 + ' -> ' + v1)
            }
            record('stable-during-gameplay', JSON.stringify(results.sceneAfterTicks))
            return giveAndExpectResistance('on world enter')
        }).then(function (give) {
            results.effectsOnEnter = give.ids
            results.giveAttemptsOnEnter = give.attempts
            results.convertedOnEnter = true
            record('dynamic-mapping-effective', JSON.stringify(give))
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            stage = 'reload'
            return page.chat().command('reload')
        }).then(function () {
            return waitVersionChange(v1, 90000)
        }).then(function (value) {
            v2 = value
            results.versions.v2 = v2
            results.reloadDelta = v2 - v1
            if (v2 <= v1) {
                throw new Error('/reload did not rebuild the unifier: ' + v1 + ' -> ' + v2)
            }
            return page.waitForTimeout(6000)
        }).then(function () {
            results.dynamicAfterReload = dynamicMappingCount()
            results.sceneAfterReload = serverSample()
            if (results.dynamicAfterReload <= 0) {
                throw new Error('dynamic mappings missing after /reload: ' + results.dynamicAfterReload)
            }
            record('reload-mappings', JSON.stringify(results.sceneAfterReload))
            return giveAndExpectResistance('after /reload')
        }).then(function (give) {
            results.effectsAfterReload = give.ids
            results.giveAttemptsAfterReload = give.attempts
            results.convertedAfterReload = true
            record('dynamic-mapping-after-reload', JSON.stringify(give))
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.waitForTimeout(6000)
        }).then(function () {
            v3 = unifierVersion()
            results.versions.v3 = v3
            results.stableAfterReload = v3 === v2
            if (v3 !== v2) {
                throw new Error('unifier rebuilt by unrelated events after /reload: ' + v2 + ' -> ' + v3)
            }
            stage = 'logout'
            return page.input().press('escape')
        }).then(function () {
            return page.gui().waitFor('PauseScreen', 30000)
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            return page.locator('translation=menu.returnToMenu').click()
        }).then(function () {
            return page.gui().waitFor('TitleScreen', 180000)
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            v4 = unifierVersion()
            results.versions.v4 = v4
            results.logoutDelta = v4 - v3
            results.dynamicAtTitle = dynamicMappingCount()
            if (results.dynamicAtTitle !== 0) {
                throw new Error('client mapping state was not cleared on logout: ' + results.dynamicAtTitle)
            }
            if (v4 <= v3) {
                throw new Error('logout did not rebuild the unifier: ' + v3 + ' -> ' + v4)
            }
            record('logout-cleanup', JSON.stringify({
                versionBeforeLogout: v3,
                versionAtTitle: v4,
                dynamicMappings: results.dynamicAtTitle
            }))
            return page.waitForTimeout(6000)
        }).then(function () {
            v5 = unifierVersion()
            results.versions.v5 = v5
            results.stableAtTitle = v5 === v4
            if (v5 !== v4) {
                throw new Error('unifier rebuilt while sitting at the title screen: ' + v4 + ' -> ' + v5)
            }
            stage = 'rejoin'
            return enterWorld(String(PlaywrightTest.worldName()))
        }).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            v6 = unifierVersion()
            results.versions.v6 = v6
            results.dynamicAfterRejoin = dynamicMappingCount()
            results.sceneAfterRejoin = serverSample()
            if (results.dynamicAfterRejoin <= 0) {
                throw new Error('dynamic mappings missing after re-entering the world: ' + results.dynamicAfterRejoin)
            }
            record('rejoin-mappings', JSON.stringify(results.sceneAfterRejoin))
            return giveAndExpectResistance('after rejoin')
        }).then(function (give) {
            results.effectsAfterRejoin = give.ids
            results.giveAttemptsAfterRejoin = give.attempts
            results.convertedAfterRejoin = true
            record('dynamic-mapping-after-rejoin', JSON.stringify(give))
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.waitForTimeout(8000)
        }).then(function () {
            v7 = unifierVersion()
            results.versions.v7 = v7
            results.stableAfterRejoin = v7 === v6
            if (v7 !== v6) {
                throw new Error('unifier rebuilt during gameplay after rejoin: ' + v6 + ' -> ' + v7)
            }
            console.info('[EFF-FUNC-SUMMARY] ' + JSON.stringify(results))
            PlaywrightTest.record('effectification-functional-summary', 'PASS', JSON.stringify(results))
            return page.screenshot().capture(screenshotPath('efffunc-rejoined'))
        }).then(function () {
            record('screenshot:efffunc-rejoined', screenshotPath('efffunc-rejoined'))
            PlaywrightTest.finish('PASS', 'Effectification functional regression probe completed')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('effectification-probe-started', 'PASS', probeRunId)
            const run = perfMode ? runPerf() : runFunc()
            run.catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
