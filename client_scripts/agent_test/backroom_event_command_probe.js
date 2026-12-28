/*
 * Backroom event command live probe (/backroomevent).
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-cmd-*.
 * 该前缀同时被 agent_test/main.js 与 backroom_patrol_probe.js 排除，由本探针独占 GUI 操作。
 * 验证：list / start <id> / 重复 start 拒绝 / stop / random，并核对维度状态 ActiveId 与聊天反馈；
 * 结束后把玩家送回主世界。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const cmdProbeRunId = String(PlaywrightTest.runId())
    if (cmdProbeRunId.indexOf('pwsp-backroom-cmd-') !== 0) {
        return
    }

    const CMD_STATE_KEY = 'rainbow_backroom_events'
    const CMD_OVERLAY_ID = 'backroom_mental_pollution'
    const CMD_EVENT_IDS = ['power_outage', 'password_failure', 'mental_pollution']

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-CMD] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + cmdProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-CMD] FAILED ' + detail)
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
            return page.screenshot().capture(screenshotPath('backroom-cmd-failure'))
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
            console.error('[PW-CMD] unpause error at ' + tag + ': ' + String(error))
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
        if (!data.contains(CMD_STATE_KEY)) data.put(CMD_STATE_KEY, new BackroomCompoundTagClient())
        return data.getCompound(CMD_STATE_KEY)
    }

    function activeEventId(serverLevel) {
        return String(eventState(serverLevel).getString('ActiveId'))
    }

    function activeDuration(serverLevel) {
        let state = eventState(serverLevel)
        return Number(state.getLong('ActiveEndTick')) - Number(state.getLong('ActiveStartTick'))
    }

    // chat.last() 返回 Java Map { message: String }；不能对 Java Map 用 JSON.stringify（Rhino 会序列化成方法列表）。
    function lastChatText() {
        return page.chat().last().then(function (result) {
            try {
                let message = result == null ? null : result.get('message')
                return message == null ? '' : String(message)
            } catch (error) {
                return 'chat-error:' + String(error)
            }
        }).catchError(function (error) {
            return 'chat-error:' + String(error)
        })
    }

    // chat.history(n) 返回 Java Map { messages: List<ChatMessage> }，逐条取 text() 拼成文本。
    function chatHistoryText(count) {
        return page.chat().history(count).then(function (result) {
            try {
                let messages = result == null ? null : result.get('messages')
                if (messages == null) return ''
                let size = Number(messages.size())
                let lines = []
                for (let index = 0; index < size; index++) {
                    let entry = messages.get(index)
                    try {
                        lines.push(String(entry.text()))
                    } catch (textError) {
                        lines.push(String(entry))
                    }
                }
                return lines.join('\n')
            } catch (error) {
                return 'chat-error:' + String(error)
            }
        }).catchError(function (error) {
            return 'chat-error:' + String(error)
        })
    }

    function clientOverlayPresent() {
        try {
            let player = Minecraft.getInstance().player
            if (player == null) return false
            let overlays = BackroomDyeingScreenOverlayClient.getAll(BackroomUUIDClient.fromString(String(player.uuid)))
            return overlays != null && overlays.containsKey(CMD_OVERLAY_ID)
        } catch (error) {
            console.error('[PW-CMD] overlay query error: ' + String(error))
            return false
        }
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
            stage = 'cmd-list'
            return page.chat().command('backroomevent list')
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            return chatHistoryText(12)
        }).then(function (text) {
            summary.listReply = text
            record('cmd-list', text)
            assertProbe(text.indexOf('power_outage') >= 0 && text.indexOf('mental_pollution') >= 0,
                'list 输出缺少事件 id: ' + text)
            stage = 'cmd-start'
            return page.chat().command('backroomevent start password_failure')
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            let serverLevel = backroomServerLevel()
            summary.startActiveId = activeEventId(serverLevel)
            summary.startDuration = activeDuration(serverLevel)
            record('cmd-start', JSON.stringify({ activeId: summary.startActiveId, duration: summary.startDuration }))
            assertProbe(summary.startActiveId === 'password_failure', 'start 未生效: ' + summary.startActiveId)
            assertProbe(summary.startDuration === 1200, '事件时长异常: ' + summary.startDuration)
            return lastChatText()
        }).then(function (text) {
            summary.startReply = text
            assertProbe(text.indexOf('已触发后室事件') >= 0, 'start 反馈异常: ' + text)
            stage = 'cmd-start-busy'
            return page.chat().command('backroomevent start mental_pollution')
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            summary.busyActiveId = activeEventId(backroomServerLevel())
            record('cmd-start-busy', JSON.stringify({ activeId: summary.busyActiveId }))
            assertProbe(summary.busyActiveId === 'password_failure', '进行中时应拒绝再次触发: ' + summary.busyActiveId)
            return lastChatText()
        }).then(function (text) {
            summary.busyReply = text
            assertProbe(text.indexOf('当前已有事件进行中') >= 0, 'busy 反馈异常: ' + text)
            stage = 'cmd-stop'
            return page.chat().command('backroomevent stop')
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            summary.stopActiveId = activeEventId(backroomServerLevel())
            record('cmd-stop', JSON.stringify({ activeId: summary.stopActiveId }))
            assertProbe(summary.stopActiveId === '', 'stop 未结束事件: ' + summary.stopActiveId)
            return lastChatText()
        }).then(function (text) {
            summary.stopReply = text
            assertProbe(text.indexOf('已结束后室事件') >= 0, 'stop 反馈异常: ' + text)
            stage = 'cmd-random'
            return page.chat().command('backroomevent random')
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            summary.randomActiveId = activeEventId(backroomServerLevel())
            record('cmd-random', JSON.stringify({ activeId: summary.randomActiveId }))
            assertProbe(CMD_EVENT_IDS.indexOf(summary.randomActiveId) >= 0,
                'random 未触发有效事件: ' + summary.randomActiveId)
            assertProbe(summary.randomActiveId !== 'password_failure',
                'random 不应选中冷却中的事件: ' + summary.randomActiveId)
            return lastChatText()
        }).then(function (text) {
            summary.randomReply = text
            assertProbe(text.indexOf('已随机触发后室事件') >= 0, 'random 反馈异常: ' + text)
            stage = 'cmd-stop-random'
            return page.chat().command('backroomevent stop')
        }).then(function () {
            return page.waitForTimeout(900)
        }).then(function () {
            summary.finalActiveId = activeEventId(backroomServerLevel())
            summary.overlayAfterStop = clientOverlayPresent()
            record('cmd-stop-random', JSON.stringify({ activeId: summary.finalActiveId,
                overlayAfterStop: summary.overlayAfterStop }))
            assertProbe(summary.finalActiveId === '', 'stop 后仍有事件: ' + summary.finalActiveId)
            assertProbe(summary.overlayAfterStop === false, 'stop 后仍残留精神污染覆盖层')
            return page.screenshot().capture(screenshotPath('backroom-cmd'))
        }).then(function () {
            record('screenshot', screenshotPath('backroom-cmd'))
            stage = 'leave-backroom'
            // 结束前把玩家送回主世界：上次会话停在维度内会导致下一次实机入场区块准备失败（见 Pitfalls）。
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'backroom event command verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('cmd-probe-started', 'PASS', 'isolated Playwright TestClient')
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
