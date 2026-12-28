/*
 * Backroom "mental pollution" event live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-mental-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：进入后室后强制事件生效 → 客户端出现 Dyeing 噪点屏幕覆盖层（type=noise、noise.png）→
 * 事件按 600 tick 到期后覆盖层被移除；结束后把玩家送回主世界。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const mentalProbeRunId = String(PlaywrightTest.runId())
    if (mentalProbeRunId.indexOf('pwsp-backroom-mental-') !== 0) {
        return
    }

    const MENTAL_EVENT_ID = 'mental_pollution'
    const MENTAL_STATE_KEY = 'rainbow_backroom_events'
    const MENTAL_OVERLAY_ID = 'backroom_mental_pollution'
    const MENTAL_TEXTURE = 'rainbow:textures/uv/noise.png'
    const MENTAL_EVENT_DURATION_TICKS = 600

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-MENTAL] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + mentalProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MENTAL] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-mental-failure')).then(function () {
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
            console.error('[PW-MENTAL] unpause error at ' + tag + ': ' + String(error))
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
        if (!data.contains(MENTAL_STATE_KEY)) data.put(MENTAL_STATE_KEY, new BackroomCompoundTagClient())
        return data.getCompound(MENTAL_STATE_KEY)
    }

    function activeEventId(serverLevel) {
        return String(eventState(serverLevel).getString('ActiveId'))
    }

    // 通过事件框架的维度持久状态强制生效，到期由框架调用 stop 并清空 ActiveId。
    function forceMentalEvent(serverLevel) {
        let state = eventState(serverLevel)
        let now = Number(serverLevel.getTime())
        state.putString('ActiveId', MENTAL_EVENT_ID)
        state.putLong('ActiveStartTick', now)
        state.putLong('ActiveEndTick', now + MENTAL_EVENT_DURATION_TICKS)
        state.put('State', new BackroomCompoundTagClient())
        return now
    }

    // 读取客户端 Dyeing 屏幕覆盖层状态；不存在返回 null。
    function clientOverlayInfo() {
        try {
            let player = Minecraft.getInstance().player
            if (player == null) return null
            let overlays = BackroomDyeingScreenOverlayClient.getAll(BackroomUUIDClient.fromString(String(player.uuid)))
            if (overlays == null || !overlays.containsKey(MENTAL_OVERLAY_ID)) return null
            let data = overlays.get(MENTAL_OVERLAY_ID)
            let info = { id: MENTAL_OVERLAY_ID }
            try { info.texture = String(data.texture()) } catch (error) { info.texture = 'err:' + error }
            try {
                let noise = data.noise()
                info.noiseEnabled = noise.enabled()
                info.jitterU = Number(noise.jitterU())
                info.alphaMin = Number(noise.alphaMin())
                info.alphaMax = Number(noise.alphaMax())
                info.periodFrames = Number(noise.periodFrames())
            } catch (error) { info.noiseError = String(error) }
            return info
        } catch (error) {
            console.error('[PW-MENTAL] overlay query error: ' + String(error))
            return null
        }
    }

    function waitOverlayPresent(attempts) {
        return page.waitForTimeout(500).then(function () {
            let info = clientOverlayInfo()
            if (info != null) return info
            if (attempts <= 0) return null
            return waitOverlayPresent(attempts - 1)
        })
    }

    function waitOverlayGone(attempts) {
        return page.waitForTimeout(500).then(function () {
            if (clientOverlayInfo() == null) return true
            if (attempts <= 0) return false
            return waitOverlayGone(attempts - 1)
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
            return page.waitForTimeout(1500)
        }).then(function () {
            stage = 'prepare-player'
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            stage = 'baseline-overlay'
            summary.beforeOverlay = clientOverlayInfo()
            record('baseline-overlay', JSON.stringify(summary.beforeOverlay))
            assertProbe(summary.beforeOverlay == null, '事件开始前不应存在噪点覆盖层: ' + JSON.stringify(summary.beforeOverlay))
            return page.screenshot().capture(screenshotPath('backroom-mental-before'))
        }).then(function () {
            record('screenshot:before', screenshotPath('backroom-mental-before'))
            stage = 'activate-event'
            let serverLevel = backroomServerLevel()
            assertProbe(serverLevel != null, '找不到后室服务端维度')
            summary.eventStartTick = forceMentalEvent(serverLevel)
            summary.eventActiveId = activeEventId(serverLevel)
            record('event-activated', JSON.stringify({ activeId: summary.eventActiveId, startTick: summary.eventStartTick }))
            assertProbe(summary.eventActiveId === MENTAL_EVENT_ID, '事件未生效: ' + summary.eventActiveId)
            return waitOverlayPresent(20)
        }).then(function (info) {
            summary.overlay = info
            record('overlay-present', JSON.stringify(info))
            assertProbe(info != null, '事件生效后客户端未出现噪点覆盖层')
            assertProbe(info.texture === MENTAL_TEXTURE, '覆盖层贴图异常: ' + info.texture)
            assertProbe(info.noiseEnabled === true, '覆盖层未启用噪点: ' + JSON.stringify(info))
            assertProbe(info.jitterU === 1.0 && info.alphaMin === 0.75 && info.alphaMax === 1.0,
                '噪点参数异常: ' + JSON.stringify(info))
            assertProbe(info.periodFrames === 12, '噪点重掷间隔异常（应为 12 帧，避免高频闪烁）: ' + JSON.stringify(info))
            return page.waitForTimeout(600)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('backroom-mental-noise'))
        }).then(function () {
            record('screenshot:noise', screenshotPath('backroom-mental-noise'))
            stage = 'wait-event-end'
            return waitEventEnd(backroomServerLevel(), 40)
        }).then(function (elapsedSeconds) {
            summary.eventDurationSeconds = elapsedSeconds
            record('event-ended', JSON.stringify({ activeId: activeEventId(backroomServerLevel()),
                elapsedSeconds: elapsedSeconds }))
            assertProbe(activeEventId(backroomServerLevel()) === '', '事件到期后 ActiveId 未清空')
            assertProbe(elapsedSeconds >= 24 && elapsedSeconds <= 50, '事件时长偏离 30 秒: ' + elapsedSeconds + 's')
            return waitOverlayGone(20)
        }).then(function (gone) {
            summary.afterOverlay = clientOverlayInfo()
            record('overlay-removed', JSON.stringify({ gone: gone, after: summary.afterOverlay }))
            assertProbe(gone === true, '事件结束后噪点覆盖层未移除: ' + JSON.stringify(summary.afterOverlay))
            return page.screenshot().capture(screenshotPath('backroom-mental-after'))
        }).then(function () {
            record('screenshot:after', screenshotPath('backroom-mental-after'))
            stage = 'leave-backroom'
            // 结束前把玩家送回主世界：上次会话停在维度内会导致下一次实机入场区块准备失败（见 Pitfalls）。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'mental pollution event verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('mental-probe-started', 'PASS', 'isolated Playwright TestClient')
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
