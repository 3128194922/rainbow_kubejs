/*
 * Backroom "password failure" event live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-password-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：进入后室后放置一扇关闭的铁门；强制事件生效后右键铁门应上下两半一起打开并播放开门音效；
 * 等事件按 1 分钟（1200 tick）到期后，再次右键铁门不再响应。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const passwordProbeRunId = String(PlaywrightTest.runId())
    if (passwordProbeRunId.indexOf('pwsp-backroom-password-') !== 0) {
        return
    }

    const PASSWORD_EVENT_ID = 'password_failure'
    const PASSWORD_STATE_KEY = 'rainbow_backroom_events'
    const PASSWORD_EVENT_DURATION_TICKS = 1200
    const DOOR_ID = 'minecraft:iron_door'
    const SOUND_OPEN = 'minecraft:block.iron_door.open'

    let page = null
    let stage = 'startup'
    let playedSounds = []
    let soundListenerOk = false

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-PASSWORD] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + passwordProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-PASSWORD] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-password-failure')).then(function () {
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
            console.error('[PW-PASSWORD] unpause error at ' + tag + ': ' + String(error))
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
                    playedSounds.push(String(instance.getLocation()))
                } catch (recordError) {
                    console.error('[PW-PASSWORD] sound record error: ' + String(recordError))
                }
            })
            soundListenerOk = true
        } catch (error) {
            soundListenerOk = false
            console.error('[PW-PASSWORD] sound listener unavailable: ' + String(error))
        }
    }

    function isAirBlock(level, pos) {
        let key = ForgeRegistries.BLOCKS.getKey(level.getBlockState(pos).getBlock())
        return key != null && String(key) === 'minecraft:air'
    }

    function isSolidBlock(level, pos) {
        return !isAirBlock(level, pos)
    }

    function isDoorOpen(level, pos) {
        let state = level.getBlockState(pos)
        let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
        if (key == null || String(key) !== DOOR_ID) return null
        return String(state.getValue(BackroomBlockStatePropertiesClient.OPEN)) === 'true'
    }

    // 在当前房间（玩家所在 16×16 区块）找一块可放门的位置：门位与门上方是空气、下方有实心方块，
    // 门南侧两格（玩家站位）也是空气且脚下有支撑。
    function scanDoorSpot() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        let level = mc.level
        if (player == null || level == null) return null
        let chunkX = Math.floor(Number(player.getX())) >> 4
        let chunkZ = Math.floor(Number(player.getZ())) >> 4
        let feetY = Math.floor(Number(player.getY()))
        for (let dx = 1; dx <= 14; dx++) {
            for (let dz = 1; dz <= 13; dz++) {
                let x = chunkX * 16 + dx
                let z = chunkZ * 16 + dz
                let lower = new BackroomBlockPosClient(x, feetY, z)
                let upper = new BackroomBlockPosClient(x, feetY + 1, z)
                let below = new BackroomBlockPosClient(x, feetY - 1, z)
                let mid = new BackroomBlockPosClient(x, feetY, z + 1)
                let midHead = new BackroomBlockPosClient(x, feetY + 1, z + 1)
                let stand = new BackroomBlockPosClient(x, feetY, z + 2)
                let standHead = new BackroomBlockPosClient(x, feetY + 1, z + 2)
                let standBelow = new BackroomBlockPosClient(x, feetY - 1, z + 2)
                if (!isAirBlock(level, lower) || !isAirBlock(level, upper)) continue
                if (!isSolidBlock(level, below)) continue
                if (!isAirBlock(level, mid) || !isAirBlock(level, midHead)) continue
                if (!isAirBlock(level, stand) || !isAirBlock(level, standHead)) continue
                if (!isSolidBlock(level, standBelow)) continue
                return { x: x, y: feetY, z: z }
            }
        }
        return null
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
        if (!data.contains(PASSWORD_STATE_KEY)) data.put(PASSWORD_STATE_KEY, new BackroomCompoundTagClient())
        return data.getCompound(PASSWORD_STATE_KEY)
    }

    function activeEventId(serverLevel) {
        return String(eventState(serverLevel).getString('ActiveId'))
    }

    // 通过事件框架的维度持久状态强制生效：写入与 backroomEventStart 相同的键，
    // 到期由框架自己调用 stop 并清空 ActiveId，因此也能验证 1 分钟时长。
    function forcePasswordEvent(serverLevel) {
        let state = eventState(serverLevel)
        let now = Number(serverLevel.getTime())
        state.putString('ActiveId', PASSWORD_EVENT_ID)
        state.putLong('ActiveStartTick', now)
        state.putLong('ActiveEndTick', now + PASSWORD_EVENT_DURATION_TICKS)
        state.put('State', new BackroomCompoundTagClient())
        return now
    }

    function runScenario() {
        let summary = {}
        let doorSpot = null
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
            return page.chat().command('gamemode adventure @s')
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            stage = 'scan-door-spot'
            doorSpot = scanDoorSpot()
            record('door-spot', JSON.stringify(doorSpot))
            assertProbe(doorSpot != null, '没有找到可放置铁门的位置')
            summary.doorSpot = doorSpot
            return page.chat().command('setblock ' + doorSpot.x + ' ' + doorSpot.y + ' ' + doorSpot.z +
                ' minecraft:iron_door[facing=north,half=lower,hinge=left,open=false,powered=false]')
        }).then(function () {
            return page.chat().command('setblock ' + doorSpot.x + ' ' + (doorSpot.y + 1) + ' ' + doorSpot.z +
                ' minecraft:iron_door[facing=north,half=upper,hinge=left,open=false,powered=false]')
        }).then(function () {
            return page.chat().command('tp @s ' + (doorSpot.x + 0.5) + ' ' + doorSpot.y + ' ' + (doorSpot.z + 2.5) + ' 180 0')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            stage = 'check-door-placed'
            let level = Minecraft.getInstance().level
            let lowerPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y, doorSpot.z)
            let upperPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y + 1, doorSpot.z)
            let lowerOpen = isDoorOpen(level, lowerPos)
            let upperOpen = isDoorOpen(level, upperPos)
            record('door-placed', JSON.stringify({ lower: lowerOpen, upper: upperOpen }))
            assertProbe(lowerOpen === false && upperOpen === false,
                '铁门放置异常: lower=' + lowerOpen + ', upper=' + upperOpen)
            return null
        }).then(function () {
            stage = 'activate-event'
            let serverLevel = backroomServerLevel()
            assertProbe(serverLevel != null, '找不到后室服务端维度')
            summary.eventStartTick = forcePasswordEvent(serverLevel)
            summary.eventActiveId = activeEventId(serverLevel)
            record('event-activated', JSON.stringify({ activeId: summary.eventActiveId, startTick: summary.eventStartTick }))
            assertProbe(summary.eventActiveId === PASSWORD_EVENT_ID, '事件未生效: ' + summary.eventActiveId)
            installSoundListener()
            playedSounds = []
            return page.waitForTimeout(400)
        }).then(function () {
            stage = 'click-door-open'
            return page.block().interact({ x: doorSpot.x, y: doorSpot.y, z: doorSpot.z }, 'south')
        }).then(function () {
            return page.waitForTimeout(900)
        }).then(function () {
            let level = Minecraft.getInstance().level
            let lowerPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y, doorSpot.z)
            let upperPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y + 1, doorSpot.z)
            summary.afterOpenClick = { lower: isDoorOpen(level, lowerPos), upper: isDoorOpen(level, upperPos) }
            summary.openSounds = playedSounds.filter(function (id) { return id === SOUND_OPEN }).length
            summary.soundListenerOk = soundListenerOk
            record('door-open', JSON.stringify({ states: summary.afterOpenClick, openSounds: summary.openSounds,
                soundListenerOk: summary.soundListenerOk }))
            assertProbe(summary.afterOpenClick.lower === true && summary.afterOpenClick.upper === true,
                '事件期间右键铁门未打开: ' + JSON.stringify(summary.afterOpenClick))
            if (soundListenerOk) {
                assertProbe(summary.openSounds > 0, '未捕获到铁门打开音效')
            }
            return page.screenshot().capture(screenshotPath('backroom-password-door-open'))
        }).then(function () {
            record('screenshot:door-open', screenshotPath('backroom-password-door-open'))
            stage = 'wait-event-end'
            return waitEventEnd(backroomServerLevel(), 45)
        }).then(function (elapsedSeconds) {
            summary.eventDurationSeconds = elapsedSeconds
            record('event-ended', JSON.stringify({ activeId: activeEventId(backroomServerLevel()), elapsedSeconds: elapsedSeconds }))
            assertProbe(activeEventId(backroomServerLevel()) === '', '事件到期后 ActiveId 未清空')
            assertProbe(elapsedSeconds >= 45 && elapsedSeconds <= 80, '事件时长偏离 1 分钟: ' + elapsedSeconds + 's')
            playedSounds = []
            return page.block().interact({ x: doorSpot.x, y: doorSpot.y, z: doorSpot.z }, 'south')
        }).then(function () {
            return page.waitForTimeout(900)
        }).then(function () {
            let level = Minecraft.getInstance().level
            let lowerPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y, doorSpot.z)
            let upperPos = new BackroomBlockPosClient(doorSpot.x, doorSpot.y + 1, doorSpot.z)
            summary.afterEventClick = { lower: isDoorOpen(level, lowerPos), upper: isDoorOpen(level, upperPos) }
            record('door-after-event', JSON.stringify(summary.afterEventClick))
            assertProbe(summary.afterEventClick.lower === true && summary.afterEventClick.upper === true,
                '事件结束后右键铁门不应改变状态: ' + JSON.stringify(summary.afterEventClick))
            return null
        }).then(function () {
            stage = 'cleanup'
            return page.chat().command('setblock ' + doorSpot.x + ' ' + doorSpot.y + ' ' + doorSpot.z + ' minecraft:air')
        }).then(function () {
            return page.chat().command('setblock ' + doorSpot.x + ' ' + (doorSpot.y + 1) + ' ' + doorSpot.z + ' minecraft:air')
        }).then(function () {
            // 结束前把玩家送回主世界：上次会话停在维度内会导致下一次实机入场区块准备失败（见 Pitfalls）。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'password failure event verified: ' + JSON.stringify(summary))
        })
    }

    function waitEventEnd(serverLevel, attempts) {
        let startedAt = Date.now()
        function step(remaining) {
            return page.waitForTimeout(2000).then(function () {
                if (activeEventId(serverLevel) === '') return Math.round((Date.now() - startedAt) / 1000)
                if (remaining <= 0) return Math.round((Date.now() - startedAt) / 1000)
                return step(remaining - 1)
            })
        }
        return step(attempts)
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('password-probe-started', 'PASS', 'isolated Playwright TestClient')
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
