/*
 * Backroom darkness mechanic live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-darkness-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证（阈值 2 + 必须先有熄灯事件）：
 *   1) 拆掉房间 4 盏灯使方块光降到 ≤ 2，但未触发熄灯事件 → 站 3 秒不掉血；
 *   2) 强制熄灯事件（ActiveId=power_outage）生效 → 站 5 秒每秒掉 10% 最大生命值并播放 rainbow:voice.man；
 *   3) 装回 4 盏灯（方块光回到 3 > 2）且事件仍生效 → 站 3 秒不掉血；
 *   4) 收尾恢复灯、清空事件并把玩家送回主世界。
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
    const DARKNESS_STATE_KEY = 'rainbow_backroom_events'
    const DARKNESS_OUTAGE_ID = 'power_outage'
    const LAMP_ID = 'rainbow:bedrock_sea_lantern'
    const LAMP_Y_OFFSET = 4
    const LAMP_POINTS = [[3, 3], [3, 11], [11, 3], [11, 11]]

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
        // 失败时也尽量把玩家送回主世界，避免下次实机开场停在后室导致入场失败（Pitfalls 196）。
        page.chat().command('execute in minecraft:overworld run tp @s 0 100 0').catchError(function () {
            return null
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('backroom-darkness-failure'))
        }).then(function () {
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

    // 在当前房间（玩家所在 16×16 区块）找一块可站立位置（脚/头是空气、脚下有支撑），
    // 取正常供电时方块光最低的一格（房间中部约 3），用于验证阈值 2 的边界。
    function scanStandSpot() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        let level = mc.level
        if (player == null || level == null) return null
        let chunkX = Math.floor(Number(player.getX())) >> 4
        let chunkZ = Math.floor(Number(player.getZ())) >> 4
        let feetY = Math.floor(Number(player.getY()))
        let best = null
        for (let dx = 4; dx <= 12; dx++) {
            for (let dz = 4; dz <= 12; dz++) {
                let x = chunkX * 16 + dx
                let z = chunkZ * 16 + dz
                let feet = new BackroomBlockPosClient(x, feetY, z)
                let head = new BackroomBlockPosClient(x, feetY + 1, z)
                let below = new BackroomBlockPosClient(x, feetY - 1, z)
                if (!isAirBlock(level, feet) || !isAirBlock(level, head)) continue
                if (isAirBlock(level, below)) continue
                let light = blockLight(level, feet)
                if (best == null || light < best.light) {
                    best = { x: x, y: feetY, z: z, chunkX: chunkX, chunkZ: chunkZ, light: light }
                }
            }
        }
        return best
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

    function backroomServerLevel() {
        let server = Minecraft.getInstance().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        for (let level of server.getAllLevels()) {
            if (String(level.dimension) === 'backroomroguelike:backroom') return level
        }
        return null
    }

    function eventState(serverLevel) {
        let data = serverLevel.persistentData
        if (!data.contains(DARKNESS_STATE_KEY)) data.put(DARKNESS_STATE_KEY, new BackroomCompoundTagClient())
        return data.getCompound(DARKNESS_STATE_KEY)
    }

    function setOutageEvent(serverLevel, active) {
        let state = eventState(serverLevel)
        if (!active) {
            state.putString('ActiveId', '')
            state.putLong('ActiveStartTick', 0)
            state.putLong('ActiveEndTick', 0)
            state.remove('State')
            return
        }
        let now = Number(serverLevel.getTime())
        state.putString('ActiveId', DARKNESS_OUTAGE_ID)
        state.putLong('ActiveStartTick', now)
        state.putLong('ActiveEndTick', now + 600)
        state.put('State', new BackroomCompoundTagClient())
    }

    function setLamps(spot, id) {
        let lampY = spot.y + LAMP_Y_OFFSET
        let chain = null
        for (let point of LAMP_POINTS) {
            let x = spot.chunkX * 16 + point[0]
            let z = spot.chunkZ * 16 + point[1]
            let command = 'setblock ' + x + ' ' + lampY + ' ' + z + ' ' + id
            chain = chain == null
                ? page.chat().command(command)
                : chain.then(function () { return page.chat().command(command) })
        }
        return chain
    }

    function lampIds(spot) {
        let level = Minecraft.getInstance().level
        let lampY = spot.y + LAMP_Y_OFFSET
        let ids = []
        for (let point of LAMP_POINTS) {
            let pos = new BackroomBlockPosClient(spot.chunkX * 16 + point[0], lampY, spot.chunkZ * 16 + point[1])
            let key = ForgeRegistries.BLOCKS.getKey(level.getBlockState(pos).getBlock())
            ids.push(key == null ? '' : String(key))
        }
        return ids
    }

    function healFull() {
        return page.chat().command('effect give @s minecraft:instant_health 1 9')
    }

    function runScenario() {
        let summary = {}
        let spot = null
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
            return page.waitForTimeout(1500)
        }).then(function () {
            stage = 'prepare-player'
            // 上一场实机可能残留抗性/再生等效果，必须清掉再测伤害。
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('attribute @s minecraft:generic.knockback_resistance base set 0')
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            installSoundListener()
            stage = 'scan-spot'
            spot = scanStandSpot()
            record('spot', JSON.stringify(spot))
            assertProbe(spot != null, '没有找到可站立的房间位置')
            summary.spot = spot
            summary.lampIds = lampIds(spot)
            record('lamps-before', JSON.stringify(summary.lampIds))
            return teleportToSpot(spot)
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            summary.litState = readPlayerState()
            record('lit-state', JSON.stringify(summary.litState))
            stage = 'stage1-lamps-off-no-event'
            // 拆掉房间 4 盏灯，让脚底方块光降到 ≤ 2（正常应变成 0）。
            return setLamps(spot, 'minecraft:air')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            return healFull()
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            summary.darkBefore = readPlayerState()
            record('dark-state', JSON.stringify(summary.darkBefore))
            assertProbe(summary.darkBefore.light <= 2, '拆灯后亮度应 ≤ 2: ' + JSON.stringify(summary.darkBefore))
            return page.waitForTimeout(3000)
        }).then(function () {
            summary.darkAfterNoEvent = readPlayerState()
            record('stage1-no-event', JSON.stringify({ before: summary.darkBefore, after: summary.darkAfterNoEvent }))
            assertProbe(summary.darkAfterNoEvent.health >= summary.darkBefore.health - 0.05,
                '未触发熄灯事件时不应掉血: ' + JSON.stringify({ before: summary.darkBefore, after: summary.darkAfterNoEvent }))
            return null
        }).then(function () {
            stage = 'stage2-outage-dark'
            let serverLevel = backroomServerLevel()
            assertProbe(serverLevel != null, '找不到后室服务端维度')
            setOutageEvent(serverLevel, true)
            darknessSounds = []
            return page.waitForTimeout(800)
        }).then(function () {
            summary.outageStart = readPlayerState()
            return sampleHealth(10, 500)
        }).then(function (samples) {
            summary.outageSamples = samples.map(function (sample) { return sample.health })
            summary.outageEnd = readPlayerState()
            summary.sounds = darknessSounds.slice(0, 50)
            summary.soundListenerOk = darknessSoundListenerOk
            record('stage2-outage-dark', JSON.stringify({ start: summary.outageStart, end: summary.outageEnd,
                samples: summary.outageSamples, soundListenerOk: summary.soundListenerOk, sounds: summary.sounds }))
            assertProbe(summary.outageStart.light <= 2, '熄灯阶段亮度异常: ' + JSON.stringify(summary.outageStart))
            let lost = summary.outageStart.health - summary.outageEnd.health
            assertProbe(lost >= 3.0, '熄灯事件生效时暗处 5 秒内掉血不足（应约 10 点）: ' +
                JSON.stringify({ start: summary.outageStart, end: summary.outageEnd }))
            if (darknessSoundListenerOk) {
                let heard = darknessSounds.filter(function (id) { return id === DARKNESS_SOUND_ID })
                assertProbe(heard.length > 0, '未捕获到 ' + DARKNESS_SOUND_ID + ' 音效: ' +
                    JSON.stringify(darknessSounds.slice(0, 50)))
            }
            return page.screenshot().capture(screenshotPath('backroom-darkness-outage'))
        }).then(function () {
            record('screenshot:outage', screenshotPath('backroom-darkness-outage'))
            stage = 'stage3-lamps-back-threshold'
            // 装回 4 盏灯：脚底方块光回到约 3（> 2），即使熄灯事件仍生效也不应掉血。
            return setLamps(spot, LAMP_ID)
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            return healFull()
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            summary.thresholdBefore = readPlayerState()
            record('threshold-state', JSON.stringify(summary.thresholdBefore))
            assertProbe(summary.thresholdBefore.light > 2, '装回灯后亮度应 > 2: ' + JSON.stringify(summary.thresholdBefore))
            return page.waitForTimeout(3000)
        }).then(function () {
            summary.thresholdAfter = readPlayerState()
            record('stage3-threshold', JSON.stringify({ before: summary.thresholdBefore, after: summary.thresholdAfter }))
            assertProbe(summary.thresholdAfter.health >= summary.thresholdBefore.health - 0.05,
                '亮度 3 且阈值 2 时不应掉血: ' + JSON.stringify({ before: summary.thresholdBefore, after: summary.thresholdAfter }))
            return null
        }).then(function () {
            stage = 'cleanup'
            setOutageEvent(backroomServerLevel(), false)
            summary.lampIdsAfter = lampIds(spot)
            record('lamps-after', JSON.stringify(summary.lampIdsAfter))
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
