/*
 * Backroom hunter spawn alarm volume live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-alarm-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：进入后室等首只追猎者生成（开局 60 秒）时，客户端捕获 rainbow:voice.warning 音效，
 * 其音量应为 0.35（原 1.0）；结束后把玩家送回主世界。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const alarmProbeRunId = String(PlaywrightTest.runId())
    if (alarmProbeRunId.indexOf('pwsp-backroom-alarm-') !== 0) {
        return
    }

    const ALARM_SOUND_ID = 'rainbow:voice.warning'
    const ALARM_EXPECT_VOLUME = 0.35

    let page = null
    let stage = 'startup'
    let capturedSounds = []
    let soundListenerOk = false

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-ALARM] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + alarmProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-ALARM] FAILED ' + detail)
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
            return page.screenshot().capture(screenshotPath('backroom-alarm-failure'))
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
            console.error('[PW-ALARM] unpause error at ' + tag + ': ' + String(error))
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
                    capturedSounds.push({
                        id: String(instance.getLocation()),
                        volume: Number(instance.getVolume()),
                        pitch: Number(instance.getPitch())
                    })
                } catch (recordError) {
                    console.error('[PW-ALARM] sound record error: ' + String(recordError))
                }
            })
            soundListenerOk = true
        } catch (error) {
            soundListenerOk = false
            console.error('[PW-ALARM] sound listener unavailable: ' + String(error))
        }
    }

    function findAlarm() {
        for (let sound of capturedSounds) {
            if (sound.id === ALARM_SOUND_ID) return sound
        }
        return null
    }

    function waitAlarm(attempts) {
        return page.waitForTimeout(2000).then(function () {
            let found = findAlarm()
            if (found != null) return found
            if (attempts <= 0) return null
            return waitAlarm(attempts - 1)
        })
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
            // 追猎者只对有效本局的非创造玩家生成；同时清掉上一场可能残留的效果。
            return page.chat().command('effect clear @s')
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            installSoundListener()
            record('sound-listener', JSON.stringify({ soundListenerOk: soundListenerOk }))
            assertProbe(soundListenerOk, '客户端音效监听不可用')
            stage = 'wait-hunter-alarm'
            // 首只追猎者在开局 60 秒后生成；最多等 50 次 × 2 秒 = 100 秒。
            return waitAlarm(50)
        }).then(function (alarm) {
            summary.alarm = alarm
            record('hunter-alarm', JSON.stringify(alarm))
            assertProbe(alarm != null, '100 秒内未捕获到 ' + ALARM_SOUND_ID + ' 音效')
            assertProbe(Math.abs(alarm.volume - ALARM_EXPECT_VOLUME) < 0.02,
                '警告音效音量应为 ' + ALARM_EXPECT_VOLUME + '，实际 ' + alarm.volume)
            assertProbe(Math.abs(alarm.pitch - 1.0) < 0.02, '警告音效音高应为 1.0，实际 ' + alarm.pitch)
            return page.screenshot().capture(screenshotPath('backroom-hunter-alarm'))
        }).then(function () {
            record('screenshot', screenshotPath('backroom-hunter-alarm'))
            stage = 'leave-backroom'
            // 结束前把玩家送回主世界：上次会话停在维度内会导致下一次实机入场区块准备失败（见 Pitfalls）。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'hunter alarm volume verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('alarm-probe-started', 'PASS', 'isolated Playwright TestClient')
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
