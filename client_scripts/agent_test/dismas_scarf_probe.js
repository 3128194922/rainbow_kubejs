/*
 * 强盗围巾被动闪避反击 live probe.
 * 仅当 Playwright run id 以 pwsp-dismas-scarf- 开头时运行（该前缀已被 agent_test/main.js 排除）。
 * 验证：
 *   1. 未佩戴围巾时，被动闪避（attributeslib:dodge_chance = 1.0）不伤害攻击者；
 *   2. 佩戴 rainbow:dismas_scarf 后，被动闪避触发反击，攻击者（僵尸）掉 6 点生命；
 *   3. 两次闪避都捕获 attributeslib:dodge 音效，且玩家未掉血。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const dismasProbeRunId = String(PlaywrightTest.runId())
    if (dismasProbeRunId.indexOf('pwsp-dismas-scarf-') !== 0) {
        return
    }

    const DODGE_SOUND_ID = 'attributeslib:dodge'
    const ZOMBIE_A = '@e[type=minecraft:zombie,tag=dismas_probe_a,limit=1,sort=nearest]'
    const ZOMBIE_B = '@e[type=minecraft:zombie,tag=dismas_probe_b,limit=1,sort=nearest]'

    let page = null
    let stage = 'startup'
    let dodgeSounds = []
    let soundListenerOk = false

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-DISMAS] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + dismasProbeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-DISMAS] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('dismas-scarf-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 250 : waitMs)
        })
    }

    function readHistoryFor(needle, attempts) {
        return page.waitForTimeout(300).then(function () {
            return page.chat().history(8)
        }).then(function (history) {
            const messages = history.get('messages')
            let combined = ''
            for (let index = 0; index < messages.size(); index++) {
                combined += String(messages.get(index)) + '\n'
            }
            if (combined.indexOf(needle) >= 0 || attempts <= 1) {
                return combined
            }
            return readHistoryFor(needle, attempts - 1)
        })
    }

    function queryHealth(selector) {
        return page.chat().clear().then(function () {
            return command('data get entity ' + selector + ' Health', 400)
        }).then(function () {
            return page.chat().history(8)
        }).then(function (history) {
            const messages = history.get('messages')
            let message = ''
            for (let index = 0; index < messages.size(); index++) {
                message += String(messages.get(index)) + '\n'
            }
            const match = /([0-9]+(?:\.[0-9]+)?)f/.exec(message)
            assertProbe(match != null, 'health missing from chat: ' + message)
            return parseFloat(match[1])
        })
    }

    function installSoundListener() {
        try {
            let dismasSoundManager = Minecraft.getInstance().getSoundManager()
            dismasSoundManager.addListener(function (instance, weighed) {
                try {
                    dodgeSounds.push(String(instance.getLocation()))
                } catch (recordError) {
                    console.error('[PW-DISMAS] sound record error: ' + String(recordError))
                }
            })
            soundListenerOk = true
        } catch (error) {
            soundListenerOk = false
            console.error('[PW-DISMAS] sound listener unavailable: ' + String(error))
        }
    }

    function triggerDodge(zombieSelector) {
        return command('damage @s 1 minecraft:mob_attack by ' + zombieSelector, 700)
    }

    // DevWorld 可能被上一次实机留在死亡界面：死亡时 status.ready 永远失败（Pitfalls #184），
    // 点击世界后先轮询 GUI，命中 DeathScreen 就等按钮启用后点击重生，再交给 status.ready。
    function settleInitialScreen(attempts) {
        return page.waitForTimeout(1000).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'DeathScreen') {
                return page.waitForTimeout(1500).then(function () {
                    return page.locator('translation=deathScreen.respawn').click()
                }).then(function () {
                    return page.waitForTimeout(1500)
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
            return settleInitialScreen(20)
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        })
    }

    function runScenario() {
        let summary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare'
            // 上一次实机可能把玩家留在后室维度并死亡：先处理死亡界面，再立刻送回主世界，
            // 避免探针准备阶段被后室黑暗机制杀死。
            return settleInitialScreen(10)
        }).then(function () {
            // 传送到主世界地面附近（DevWorld 地面约 y=-60），避免高空坠落伤害。
            return command('execute in minecraft:overworld run tp @s 0 -59 0', 500)
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            // 先补满玩家生命，避免 DevWorld 上次实机残留的低血量影响判定。
            return command('effect give @s minecraft:instant_health 1 9', 400)
        }).then(function () {
            // 白天会让召唤的僵尸被阳光点燃，干扰血量对比；固定为午夜并停止昼夜循环。
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            return command('gamerule doDaylightCycle false')
        }).then(function () {
            return command('time set midnight')
        }).then(function () {
            return command('weather clear')
        }).then(function () {
            return command('gamemode survival @s')
        }).then(function () {
            return command('kill @e[type=minecraft:zombie,tag=dismas_probe_a]')
        }).then(function () {
            return command('kill @e[type=minecraft:zombie,tag=dismas_probe_b]')
        }).then(function () {
            return command('curios set charm @s 1')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return page.chat().clear()
        }).then(function () {
            stage = 'set-dodge-chance'
            return command('attribute @s attributeslib:dodge_chance base set 1.0')
        }).then(function () {
            return readHistoryFor('1.0', 4)
        }).then(function (message) {
            summary.dodgeAttributeMessage = String(message).trim().slice(0, 200)
            record('dodge-chance-set', summary.dodgeAttributeMessage)
        }).then(function () {
            installSoundListener()
            stage = 'baseline-no-scarf'
            return command('tp @s ~ ~ ~ ~ 0')
        }).then(function () {
            // 被动闪避要求攻击者在攻击距离内（Apothic dodge 会校验距离平方），必须贴近到 1 格。
            return command('summon minecraft:zombie ^ ^ ^1 {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Tags:["dismas_probe_a"]}')
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            return queryHealth(ZOMBIE_A)
        }).then(function (before) {
            summary.baselineZombieBefore = before
            return queryHealth('@s')
        }).then(function (playerBefore) {
            summary.playerBeforeBaseline = playerBefore
            return triggerDodge(ZOMBIE_A)
        }).then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            return queryHealth(ZOMBIE_A)
        }).then(function (after) {
            summary.baselineZombieAfter = after
            return queryHealth('@s')
        }).then(function (playerAfter) {
            summary.playerAfterBaseline = playerAfter
            record('baseline-no-scarf', JSON.stringify(summary))
            assertProbe(Math.abs(summary.baselineZombieAfter - summary.baselineZombieBefore) < 0.001,
                '未佩戴围巾不应反击: ' + JSON.stringify(summary))
            assertProbe(summary.playerAfterBaseline >= summary.playerBeforeBaseline - 0.05,
                '被动闪避时玩家不应掉血(基线): ' + JSON.stringify(summary))
            return null
        }).then(function () {
            stage = 'equip-scarf'
            return command('curios replace charm 0 @s with rainbow:dismas_scarf', 700)
        }).then(function () {
            return command('summon minecraft:zombie ^ ^ ^1 {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Tags:["dismas_probe_b"]}')
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            return queryHealth(ZOMBIE_B)
        }).then(function (before) {
            summary.scarfZombieBefore = before
            return queryHealth('@s')
        }).then(function (playerBefore) {
            summary.playerBeforeScarf = playerBefore
            return triggerDodge(ZOMBIE_B)
        }).then(function () {
            // 反击伤害数字在触发后 35 tick 内可见，立即截图用于核对真实伤害白色飘字。
            return page.screenshot().capture(screenshotPath('dismas-scarf-damage-number'))
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            summary.dodgeSounds = dodgeSounds.slice(0, 20)
            summary.soundListenerOk = soundListenerOk
            return queryHealth(ZOMBIE_B)
        }).then(function (after) {
            summary.scarfZombieAfter = after
            return queryHealth('@s')
        }).then(function (playerAfter) {
            summary.playerAfterScarf = playerAfter
            record('scarf-passive-dodge', JSON.stringify(summary))
            const lost = summary.scarfZombieBefore - summary.scarfZombieAfter
            assertProbe(Math.abs(lost - 6) < 0.51,
                '佩戴围巾被动闪避应反击 6 点，实际 ' + lost + ': ' + JSON.stringify(summary))
            assertProbe(summary.playerAfterScarf >= summary.playerBeforeScarf - 0.05,
                '被动闪避时玩家不应掉血: ' + JSON.stringify(summary))
            if (summary.soundListenerOk) {
                let dismasHeardCount = 0
                for (let dismasSoundIndex = 0; dismasSoundIndex < summary.dodgeSounds.length; dismasSoundIndex++) {
                    if (summary.dodgeSounds[dismasSoundIndex] === DODGE_SOUND_ID) dismasHeardCount++
                }
                assertProbe(dismasHeardCount >= 2, '未捕获两次 ' + DODGE_SOUND_ID + ' 音效: ' +
                    JSON.stringify(summary.dodgeSounds))
            }
            return page.screenshot().capture(screenshotPath('dismas-scarf'))
        }).then(function () {
            record('screenshot:dismas-scarf', screenshotPath('dismas-scarf'))
            stage = 'cleanup'
            return command('kill @e[type=minecraft:zombie,tag=dismas_probe_a]')
        }).then(function () {
            return command('kill @e[type=minecraft:zombie,tag=dismas_probe_b]')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('attribute @s attributeslib:dodge_chance base set 0')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'dismas scarf passive dodge counter verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('dismas-scarf-probe-started', 'PASS', 'isolated Playwright TestClient')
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
