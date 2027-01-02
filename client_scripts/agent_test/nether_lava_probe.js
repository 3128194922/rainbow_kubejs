/*
 * 下界岩浆表面特效（let_there_be_atmosphere lava_crust）限定原版岩浆隔离实机探针。
 * 仅当 Playwright run id 以 pwsp-netlava- 开头时运行（前缀已在 agent_test/main.js 排除）。
 *
 * 场景：NormalWorld1 / 下界 (1000,118,1000) 附近搭建石台，同屏摆放：
 *   原版静止岩浆池、原版流动岩浆池、原版水池、alexscaves:acid、netherexp:ectoplasm、
 *   oreganized:molten_lead（模组熔融金属，岩浆变种外观）。
 * 另外搭建“原版岩浆与模组酸液直接相邻”区域，用于验证特效不越界。
 *
 * 每张截图使用固定坐标/固定视角，便于修复前后逐像素对比。
 * 探针只负责搭建场景、记录方块状态并截图，视觉效果本身以截图为验收依据。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-netlava-') !== 0) {
        return
    }

    const BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')

    const FLOOR_Y = 117
    const SURFACE_Y = 118
    const POOL_Z = 1000

    let page = null
    let stage = 'startup'
    let summary = { runId: probeRunId }

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-NETLAVA] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-NETLAVA] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('netlava-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 120 : waitMs)
        })
    }

    function wait(ms) {
        return page.waitForTimeout(ms)
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function dimId() {
        let level = mc().level
        if (level == null) return ''
        let dimension = null
        try {
            dimension = level.dimension
            if (typeof dimension === 'function') dimension = level.dimension()
        } catch (error) {
            return 'error:' + String(error)
        }
        if (dimension == null) return ''
        if (typeof dimension === 'string') return dimension
        try {
            if (typeof dimension.location === 'function') return String(dimension.location())
        } catch (error) {
            // fall through to string parsing
        }
        let value = String(dimension)
        let separator = value.lastIndexOf(' / ')
        if (value.indexOf('ResourceKey[') === 0 && separator >= 0) {
            value = value.substring(separator + 3)
            if (value.endsWith(']')) value = value.substring(0, value.length - 1)
        }
        return value
    }

    function blockIdAt(x, y, z) {
        try {
            let level = mc().level
            if (level == null) return 'no-level'
            let state = level.getBlockState(new BlockPos(x, y, z))
            let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
            return key == null ? 'unknown' : String(key)
        } catch (error) {
            return 'error:' + String(error)
        }
    }

    // DevWorld 等存档可能残留死亡界面：进入世界后轮询 GUI，命中 DeathScreen 则重生。
    function settleInitialScreen(attempts) {
        return wait(1000).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'DeathScreen') {
                return wait(1500).then(function () {
                    return page.locator('translation=deathScreen.respawn').click()
                }).then(function () {
                    return wait(1500)
                })
            }
            if (type === '' || type === 'LevelLoadingScreen' || type === 'ReceivingLevelScreen') {
                if (attempts <= 1) return null
                return settleInitialScreen(attempts - 1)
            }
            return null
        }).catchError(function () {
            if (attempts <= 1) return null
            return settleInitialScreen(attempts - 1)
        })
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return wait(1500)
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
            return settleInitialScreen(20)
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return wait(1200)
        })
    }

    function tpNether(x, y, z, yaw, pitch, waitMs) {
        return command('execute in minecraft:the_nether run tp @s ' + x + ' ' + y + ' ' + z + ' ' + yaw + ' ' + pitch, waitMs == null ? 700 : waitMs)
    }

    function shot(name) {
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function buildArena() {
        stage = 'build-arena'
        // 整块展台 + 观察走廊：x 984..1020，z 994..1040，y 117/118 两层石头；上方清空
        return command('fill 984 ' + FLOOR_Y + ' 994 1020 ' + SURFACE_Y + ' 1040 minecraft:stone', 600).then(function () {
            return command('fill 984 119 994 1020 130 1040 minecraft:air', 600)
        })
    }

    function fillPools() {
        stage = 'fill-pools'
        // 1) 原版静止岩浆池（9 个源方块）
        return command('fill 991 ' + SURFACE_Y + ' 999 993 ' + SURFACE_Y + ' 1001 minecraft:lava', 300).then(function () {
            // 2) 原版流动岩浆池：3x3 空气，仅中心一个源方块，向外生成流动岩浆
            return command('fill 995 ' + SURFACE_Y + ' 999 997 ' + SURFACE_Y + ' 1001 minecraft:air', 200)
        }).then(function () {
            return command('setblock 996 ' + SURFACE_Y + ' 1000 minecraft:lava', 300)
        }).then(function () {
            // 3) 原版水池
            return command('fill 999 ' + SURFACE_Y + ' 999 1001 ' + SURFACE_Y + ' 1001 minecraft:water', 200)
        }).then(function () {
            // 4) Alex's Caves 酸液
            return command('fill 1003 ' + SURFACE_Y + ' 999 1005 ' + SURFACE_Y + ' 1001 alexscaves:acid', 200)
        }).then(function () {
            // 5) Jaden's Nether Expansion 灵质
            return command('fill 1007 ' + SURFACE_Y + ' 999 1009 ' + SURFACE_Y + ' 1001 netherexp:ectoplasm', 200)
        }).then(function () {
            // 6) Oreganized 熔融铅
            return command('fill 1011 ' + SURFACE_Y + ' 999 1013 ' + SURFACE_Y + ' 1001 oreganized:molten_lead', 200)
        }).then(function () {
            // 相邻测试台：左 3x3 原版岩浆（x 1000..1002），右 3x3 酸液（x 1003..1005），z 1029..1031
            return command('fill 1000 ' + SURFACE_Y + ' 1029 1002 ' + SURFACE_Y + ' 1031 minecraft:lava', 200)
        }).then(function () {
            return command('fill 1003 ' + SURFACE_Y + ' 1029 1005 ' + SURFACE_Y + ' 1031 alexscaves:acid', 300)
        }).then(function () {
            return wait(1800)
        })
    }

    function collectState() {
        let state = {
            dimension: dimId(),
            lavaStill: blockIdAt(992, SURFACE_Y, POOL_Z),
            lavaFlowCenter: blockIdAt(996, SURFACE_Y, POOL_Z),
            lavaFlowOuter: blockIdAt(995, SURFACE_Y, POOL_Z),
            water: blockIdAt(1000, SURFACE_Y, POOL_Z),
            acid: blockIdAt(1004, SURFACE_Y, POOL_Z),
            ectoplasm: blockIdAt(1008, SURFACE_Y, POOL_Z),
            moltenLead: blockIdAt(1012, SURFACE_Y, POOL_Z),
            adjacentLava: blockIdAt(1001, SURFACE_Y, 1030),
            adjacentAcid: blockIdAt(1004, SURFACE_Y, 1030)
        }
        summary.state = state
        return state
    }

    function fps() {
        try {
            return Number(mc().getFps())
        } catch (error) {
            return -1
        }
    }

    function runScenario() {
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare-world'
            return command('gamemode creative @s', 250)
        }).then(function () {
            return command('effect clear @s', 200)
        }).then(function () {
            return command('gamerule sendCommandFeedback false', 150)
        }).then(function () {
            return command('gamerule commandBlockOutput false', 150)
        }).then(function () {
            return command('gamerule doMobSpawning false', 150)
        }).then(function () {
            return command('gamerule doWeatherCycle false', 150)
        }).then(function () {
            return command('weather clear', 200)
        }).then(function () {
            return command('clear @s', 150)
        }).then(function () {
            stage = 'teleport-nether'
            return tpNether(1002.5, 140, 1016.5, 180, 22, 2800)
        }).then(function () {
            return buildArena()
        }).then(function () {
            return fillPools()
        }).then(function () {
            stage = 'collect-state'
            let state = collectState()
            record('state', JSON.stringify(state))
            check(state.dimension === 'minecraft:the_nether', 'not in nether: ' + state.dimension)
            check(state.lavaStill === 'minecraft:lava', 'lava source pool missing: ' + state.lavaStill)
            check(state.lavaFlowCenter === 'minecraft:lava', 'flowing lava source missing: ' + state.lavaFlowCenter)
        }).then(function () {
            stage = 'screenshot-overview'
            return tpNether(1002.5, SURFACE_Y, 1012.5, 180, 28, 800)
        }).then(function () {
            summary.fpsOverview = fps()
            return shot('overview')
        }).then(function () {
            stage = 'screenshot-lava'
            return tpNether(994.5, SURFACE_Y, 1006.5, 180, 30, 600)
        }).then(function () {
            return shot('lava-closeup')
        }).then(function () {
            stage = 'screenshot-water'
            return tpNether(1000.5, SURFACE_Y, 1006.5, 180, 30, 600)
        }).then(function () {
            return shot('water-closeup')
        }).then(function () {
            stage = 'screenshot-mixed'
            return tpNether(1002.5, SURFACE_Y, 1007.5, 180, 28, 600)
        }).then(function () {
            return shot('mixed')
        }).then(function () {
            stage = 'screenshot-mods'
            return tpNether(1008.5, SURFACE_Y, 1006.5, 180, 30, 600)
        }).then(function () {
            return shot('mods-closeup')
        }).then(function () {
            stage = 'screenshot-adjacent'
            return tpNether(1002.5, SURFACE_Y, 1036.5, 180, 38, 700)
        }).then(function () {
            return shot('adjacent')
        }).then(function () {
            stage = 'remove-fluid'
            return command('fill 1000 ' + SURFACE_Y + ' 1029 1005 ' + SURFACE_Y + ' 1031 minecraft:air', 300)
        }).then(function () {
            return wait(900)
        }).then(function () {
            let acidAfterRemove = blockIdAt(1004, SURFACE_Y, 1030)
            let lavaAfterRemove = blockIdAt(1001, SURFACE_Y, 1030)
            summary.acidAfterRemove = acidAfterRemove
            summary.lavaAfterRemove = lavaAfterRemove
            record('removed-fluid', 'acid cell=' + acidAfterRemove + ', lava cell=' + lavaAfterRemove)
            return shot('adjacent-removed')
        }).then(function () {
            stage = 'restore-fluid'
            return command('fill 1000 ' + SURFACE_Y + ' 1029 1002 ' + SURFACE_Y + ' 1031 minecraft:lava', 300)
        }).then(function () {
            return command('fill 1003 ' + SURFACE_Y + ' 1029 1005 ' + SURFACE_Y + ' 1031 alexscaves:acid', 300)
        }).then(function () {
            return wait(600)
        }).then(function () {
            stage = 'dimension-switch'
            return command('execute in minecraft:overworld run tp @s 0 150 0 0 0', 900)
        }).then(function () {
            summary.dimensionAfterSwitch = dimId()
            return shot('overworld')
        }).then(function () {
            stage = 'dimension-back'
            return tpNether(1002.5, SURFACE_Y, 1012.5, 180, 28, 1200)
        }).then(function () {
            return shot('nether-after-dimension-switch')
        }).then(function () {
            stage = 'chunk-reload'
            return tpNether(1500.5, 140, 1016.5, 180, 22, 900)
        }).then(function () {
            return tpNether(1002.5, SURFACE_Y, 1012.5, 180, 28, 1200)
        }).then(function () {
            summary.dimensionAfterReload = dimId()
            return shot('nether-after-chunk-reload')
        }).then(function () {
            stage = 'perf-sample'
            let samples = []
            return page.waitForTimeout(250).then(function () {
                samples.push(fps())
                return wait(300)
            }).then(function () {
                samples.push(fps())
                return wait(300)
            }).then(function () {
                samples.push(fps())
                return wait(300)
            }).then(function () {
                samples.push(fps())
                summary.fpsSamples = samples
                record('fps-samples', JSON.stringify(samples))
            })
        }).then(function () {
            stage = 'kubejs-errors'
            return command('kubejs errors', 500)
        }).then(function () {
            stage = 'finish'
            PlaywrightTest.finish('PASS', 'nether lava surface probe: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('netlava-probe-started', 'PASS', 'isolated Playwright TestClient')
            runScenario().catchError(function (error) {
                fail(error)
            })
        }).catchError(function (error) {
            fail(error)
        })
    } catch (error) {
        fail(error)
    }
})()
