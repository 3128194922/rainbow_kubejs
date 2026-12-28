/*
 * Backroom random event (power outage) live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-event-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：进入后室 → 等待事件判定 → 附近房间天花灯被换成不发光灯且保留应急灯 → 事件到期后全部恢复。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const eventProbeRunId = String(PlaywrightTest.runId())
    if (eventProbeRunId.indexOf('pwsp-backroom-event-') !== 0) {
        return
    }

    const EVENT_LAMP_ON = 'rainbow:bedrock_sea_lantern'
    const EVENT_LAMP_OFF = 'rainbow:backroom_lamp_off'
    const EVENT_LAMP_POINTS = [[3, 3], [3, 11], [11, 3], [11, 11]]

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-EVENT] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + eventProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-EVENT] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-event-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function ensureTestUnpaused(tag) {
        try {
            let mc = Minecraft.getInstance()
            mc.options.pauseOnLostFocus = false
            if (mc.screen != null && String(mc.screen.getClass().getName()).indexOf('PauseScreen') >= 0) {
                mc.setScreen(null)
            }
        } catch (error) {
            console.error('[PW-EVENT] unpause error at ' + tag + ': ' + String(error))
        }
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
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        })
    }

    function useEntryUntilBackroom(attempts) {
        return page.inventory().selectHotbar(0).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return page.status().world()
        }).then(function (world) {
            if (String(world.get('dimension')) === 'backroomroguelike:backroom') return world
            if (attempts <= 0) throw new Error('entry item did not reach backroom')
            return useEntryUntilBackroom(attempts - 1)
        })
    }

    function backroomLevel() {
        let server = Minecraft.getInstance().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        for (let level of server.getAllLevels()) {
            if (String(level.dimension) === 'backroomroguelike:backroom') return level
        }
        return null
    }

    // 统计玩家周围 radius 个区块内 4 个固定灯位上的正常灯/熄灭灯数量。
    // 灯相对房间 y=5，玩家站地基上时脚底 = 地基 + 1；地板实际世界高度受地形高度计算影响，
    // 因此扫脚底 -2..+8 的全部层，并把命中的层写进结果，避免只押一个世界高度。
    function lampStats(radius) {
        let level = backroomLevel()
        if (level == null) throw new Error('backroom level missing')
        let player = Minecraft.getInstance().player
        if (player == null) throw new Error('client player missing')
        let centerX = Math.floor(Number(player.getX())) >> 4
        let centerZ = Math.floor(Number(player.getZ())) >> 4
        let feetY = Math.floor(Number(player.getY()))
        let layers = []
        for (let offset = -2; offset <= 8; offset++) layers.push(feetY + offset)
        let forgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
        let on = 0
        let off = 0
        let hitLayers = {}
        for (let dx = -radius; dx <= radius; dx++) {
            for (let dz = -radius; dz <= radius; dz++) {
                for (let layer = 0; layer < layers.length; layer++) {
                    for (let index = 0; index < EVENT_LAMP_POINTS.length; index++) {
                        let point = EVENT_LAMP_POINTS[index]
                        let pos = new BlockPos((centerX + dx) * 16 + point[0], layers[layer],
                            (centerZ + dz) * 16 + point[1])
                        if (!level.hasChunkAt(pos)) continue
                        let key = forgeRegistries.BLOCKS.getKey(level.getBlockState(pos).getBlock())
                        let id = key == null ? '' : String(key)
                        if (id === EVENT_LAMP_ON) {
                            on++
                            hitLayers[layers[layer]] = true
                        } else if (id === EVENT_LAMP_OFF) {
                            off++
                            hitLayers[layers[layer]] = true
                        }
                    }
                }
            }
        }
        return { on: on, off: off, feetY: feetY, lampLayers: Object.keys(hitLayers).join(',') }
    }

    // 事件判定间隔 3 分钟，首次判定同样延迟 3 分钟，这里按 2 秒一次轮询。
    function waitForOutage(attempts) {
        return page.waitForTimeout(2000).then(function () {
            let stats = lampStats(4)
            if (stats.off > 0) return stats
            if (attempts <= 0) return stats
            return waitForOutage(attempts - 1)
        })
    }

    function waitForRestore(attempts) {
        return page.waitForTimeout(2000).then(function () {
            let stats = lampStats(4)
            if (stats.off === 0) return stats
            if (attempts <= 0) return stats
            return waitForRestore(attempts - 1)
        })
    }

    function runScenario() {
        let before = null
        let during = null
        let after = null
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            return page.status().world().then(function (world) {
                if (String(world.get('dimension')) === 'minecraft:overworld') {
                    return page.chat().command('tp @s ~ 100 ~')
                }
                return null
            })
        }).then(function () {
            stage = 'prepare-entry'
            // 上次会话可能把玩家留在后室里，先强制回主世界，否则入场道具不会再触发。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            stage = 'enter-backroom'
            return useEntryUntilBackroom(4)
        }).then(function (world) {
            ensureTestUnpaused('after-backroom')
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(1000)
        }).then(function () {
            // 事件只对有效本局的非创造玩家推进，进维度后必须回到生存。
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('attribute @s minecraft:generic.knockback_resistance base set 1')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:resistance 9999 4')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:regeneration 9999 4')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            stage = 'lamp-before'
            before = lampStats(4)
            record('lamp-before', JSON.stringify(before))
            assertProbe(before.on > 0 && before.off === 0, '初始状态异常: ' + JSON.stringify(before))
        }).then(function () {
            stage = 'wait-outage'
            return waitForOutage(115)
        }).then(function (stats) {
            during = stats
            record('lamp-during', JSON.stringify(during))
            assertProbe(during.off > 0, '停电没有生效: ' + JSON.stringify(during))
            return page.screenshot().capture(screenshotPath('backroom-event-outage'))
        }).then(function () {
            record('screenshot:outage', screenshotPath('backroom-event-outage'))
            stage = 'wait-restore'
            return waitForRestore(75)
        }).then(function (stats) {
            after = stats
            record('lamp-after', JSON.stringify(after))
            assertProbe(after.off === 0, '停电结束后仍有灯未恢复: ' + JSON.stringify(after))
            return page.screenshot().capture(screenshotPath('backroom-event-restored'))
        }).then(function () {
            record('screenshot:restored', screenshotPath('backroom-event-restored'))
            PlaywrightTest.finish('PASS', 'power outage event blacked out backroom lamps and restored them: ' +
                JSON.stringify({ before: before, during: during, after: after }))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('event-probe-started', 'PASS', 'isolated Playwright TestClient')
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
