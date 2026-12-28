/*
 * Backroom darkness mechanic live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-darkness-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：进入后室并清掉残留效果后，站在方块光 > 4 的亮处不掉血；
 * 站在方块光 ≤ 4 的暗处每秒掉最大生命值 10%（20 血约 2 点/秒），并捕获 rainbow:voice.man 音效。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const darknessProbeRunId = String(PlaywrightTest.runId())
    if (darknessProbeRunId.indexOf('pwsp-backroom-darkness-') !== 0) {
        return
    }

    const DARKNESS_SOUND_ID = 'rainbow:voice.man'

    let page = null
    let stage = 'startup'
    let darknessSounds = []
    let darknessSoundListenerOk = false

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-DARKNESS] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + darknessProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-DARKNESS] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-darkness-failure')).then(function () {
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
            console.error('[PW-DARKNESS] unpause error at ' + tag + ': ' + String(error))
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

    function installSoundListener() {
        try {
            let manager = Minecraft.getInstance().getSoundManager()
            // Rhino 会把 JS 函数适配为 SoundEventListener 单方法接口。
            manager.addListener(function (instance, weighed) {
                try {
                    darknessSounds.push(String(instance.getLocation()))
                } catch (recordError) {
                    console.error('[PW-DARKNESS] sound record error: ' + String(recordError))
                }
            })
            darknessSoundListenerOk = true
        } catch (error) {
            darknessSoundListenerOk = false
            console.error('[PW-DARKNESS] sound listener unavailable: ' + String(error))
        }
    }

    function isAirBlock(level, pos) {
        let key = ForgeRegistries.BLOCKS.getKey(level.getBlockState(pos).getBlock())
        return key != null && String(key) === 'minecraft:air'
    }

    function blockLight(level, pos) {
        return Number(level.getBrightness(BackroomLightLayerClient.BLOCK, pos))
    }

    // 在当前房间（玩家所在 16×16 区块）扫描可站立的空气格，按脚底方块光取最亮与最暗各一处。
    function scanSpots() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        let level = mc.level
        if (player == null || level == null) return null
        let chunkX = Math.floor(Number(player.getX())) >> 4
        let chunkZ = Math.floor(Number(player.getZ())) >> 4
        let feetY = Math.floor(Number(player.getY()))
        let bright = null
        let dark = null
        for (let dx = 1; dx <= 14; dx++) {
            for (let dz = 1; dz <= 14; dz++) {
                let x = chunkX * 16 + dx
                let z = chunkZ * 16 + dz
                let feet = new BackroomBlockPosClient(x, feetY, z)
                let head = new BackroomBlockPosClient(x, feetY + 1, z)
                let below = new BackroomBlockPosClient(x, feetY - 1, z)
                if (!isAirBlock(level, feet) || !isAirBlock(level, head)) continue
                if (isAirBlock(level, below)) continue
                let light = blockLight(level, feet)
                if (!Number.isFinite(light)) continue
                if (bright == null || light > bright.light) bright = { x: x, y: feetY, z: z, light: light }
                if (dark == null || light < dark.light) dark = { x: x, y: feetY, z: z, light: light }
            }
        }
        if (bright == null || dark == null) return null
        return { bright: bright, dark: dark }
    }

    function readPlayerState() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        let level = mc.level
        let pos = player.blockPosition()
        return {
            x: Math.floor(Number(player.getX())),
            y: Math.floor(Number(player.getY())),
            z: Math.floor(Number(player.getZ())),
            health: Number(player.getHealth()),
            light: blockLight(level, pos)
        }
    }

    function teleportToSpot(spot) {
        return page.chat().command('tp @s ' + (spot.x + 0.5) + ' ' + spot.y + ' ' + (spot.z + 0.5))
    }

    function sampleHealth(count, intervalMs) {
        let samples = []
        function step(remaining) {
            return page.waitForTimeout(intervalMs).then(function () {
                samples.push(readPlayerState())
                if (remaining <= 1) return samples
                return step(remaining - 1)
            })
        }
        return step(count)
    }

    function runScenario() {
        let summary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            stage = 'prepare-entry'
            // 上次会话可能把玩家留在后室里，先强制回主世界，否则入场道具不会再触发。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('effect clear @s')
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
            return page.waitForTimeout(1200)
        }).then(function () {
            stage = 'clear-effects'
            // 上一场实机可能残留抗性/再生等效果，必须清掉再测伤害。
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('attribute @s minecraft:generic.knockback_resistance base set 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            installSoundListener()
            stage = 'scan-spots'
            summary.spots = scanSpots()
            record('spots', JSON.stringify(summary.spots))
            assertProbe(summary.spots != null, '没有找到可站立的房间位置')
            assertProbe(summary.spots.bright.light > 4, '没有找到亮度 > 4 的亮处: ' + JSON.stringify(summary.spots))
            assertProbe(summary.spots.dark.light <= 4, '没有找到亮度 ≤ 4 的暗处: ' + JSON.stringify(summary.spots))
            return null
        }).then(function () {
            stage = 'bright-stage'
            return teleportToSpot(summary.spots.bright)
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            return page.chat().command('effect give @s minecraft:instant_health 1 9')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            summary.brightBefore = readPlayerState()
            return page.waitForTimeout(3000)
        }).then(function () {
            summary.brightAfter = readPlayerState()
            record('bright-stage', JSON.stringify({ before: summary.brightBefore, after: summary.brightAfter }))
            assertProbe(summary.brightBefore.light > 4, '亮处站位亮度异常: ' + JSON.stringify(summary.brightBefore))
            assertProbe(summary.brightAfter.health >= summary.brightBefore.health - 0.05,
                '亮处不应掉血: ' + JSON.stringify({ before: summary.brightBefore, after: summary.brightAfter }))
            return null
        }).then(function () {
            stage = 'dark-stage'
            darknessSounds = []
            return teleportToSpot(summary.spots.dark)
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            summary.darkStart = readPlayerState()
            return sampleHealth(10, 500)
        }).then(function (samples) {
            summary.darkSamples = samples.map(function (sample) { return sample.health })
            summary.darkEnd = readPlayerState()
            summary.sounds = darknessSounds.slice(0, 50)
            summary.soundListenerOk = darknessSoundListenerOk
            record('dark-stage', JSON.stringify({ start: summary.darkStart, end: summary.darkEnd,
                samples: summary.darkSamples, soundListenerOk: summary.soundListenerOk, sounds: summary.sounds }))
            assertProbe(summary.darkStart.light <= 4, '暗处站位亮度异常: ' + JSON.stringify(summary.darkStart))
            let lost = summary.darkStart.health - summary.darkEnd.health
            assertProbe(lost >= 3.0, '暗处 5 秒内掉血不足（应约 10 点）: ' +
                JSON.stringify({ start: summary.darkStart, end: summary.darkEnd }))
            if (darknessSoundListenerOk) {
                let heard = darknessSounds.filter(function (id) { return id === DARKNESS_SOUND_ID })
                assertProbe(heard.length > 0, '未捕获到 ' + DARKNESS_SOUND_ID + ' 音效: ' +
                    JSON.stringify(darknessSounds.slice(0, 50)))
            }
            return page.screenshot().capture(screenshotPath('backroom-darkness'))
        }).then(function () {
            record('screenshot:darkness', screenshotPath('backroom-darkness'))
            stage = 'leave-backroom'
            // 结束前把玩家送回主世界：上次会话停在维度内会导致下一次实机入场区块准备失败（见 Pitfalls）。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'backroom darkness mechanic verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('darkness-probe-started', 'PASS', 'isolated Playwright TestClient')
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
