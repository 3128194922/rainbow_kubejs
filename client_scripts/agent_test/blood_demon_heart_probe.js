/*
 * 血魔心脏 live probe.
 * 仅当 Playwright run id 以 pwsp-blood-demon-heart- 开头时运行（该前缀已被 agent_test/main.js 排除）。
 * 验证：
 *   1. 未佩戴血魔心脏时，玩家连续两次接受治疗不会伤害附近骷髅；
 *   2. 佩戴 rainbow:blood_demon_heart 后，玩家连续两次治疗（间隔小于 1 秒），
 *      附近骷髅（0 护甲）损失与玩家实际恢复总量相等的生命，验证每次治疗都会独立触发 AOE。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-blood-demon-heart-') !== 0) {
        return
    }

    const SKELETON_A = '@e[type=minecraft:skeleton,tag=blood_heart_probe_a,limit=1,sort=nearest]'
    const SKELETON_B = '@e[type=minecraft:skeleton,tag=blood_heart_probe_b,limit=1,sort=nearest]'

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-BLOOD-HEART] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-BLOOD-HEART] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('blood-demon-heart-failure')).then(function () {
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

    // 连续两次瞬间治疗 I（每次 4 点），两次间隔小于 1 秒；返回 Promise。
    function healTwice() {
        return command('effect give @s minecraft:instant_health 1 0', 300).then(function () {
            return command('effect give @s minecraft:instant_health 1 0', 600)
        })
    }

    function runScenario() {
        let summary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare'
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            return command('gamerule doDaylightCycle false')
        }).then(function () {
            return command('gamerule naturalRegeneration false')
        }).then(function () {
            return command('time set midnight')
        }).then(function () {
            return command('weather clear')
        }).then(function () {
            return command('gamemode survival @s')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('curios set charm @s 1')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('kill @e[type=minecraft:skeleton,tag=blood_heart_probe_a]')
        }).then(function () {
            return command('kill @e[type=minecraft:skeleton,tag=blood_heart_probe_b]')
        }).then(function () {
            stage = 'baseline-no-heart'
            return command('effect give @s minecraft:instant_health 1 9', 500)
        }).then(function () {
            return command('damage @s 10 minecraft:magic', 400)
        }).then(function () {
            return command('summon minecraft:skeleton ^ ^ ^1 {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Tags:["blood_heart_probe_a"]}', 600)
        }).then(function () {
            return queryHealth('@s')
        }).then(function (before) {
            summary.baselinePlayerBefore = before
            return queryHealth(SKELETON_A)
        }).then(function (targetBefore) {
            summary.baselineTargetBefore = targetBefore
            return healTwice()
        }).then(function () {
            return queryHealth('@s')
        }).then(function (after) {
            summary.baselinePlayerAfter = after
            return queryHealth(SKELETON_A)
        }).then(function (targetAfter) {
            summary.baselineTargetAfter = targetAfter
            record('baseline-no-heart', JSON.stringify(summary))
            assertProbe(summary.baselinePlayerAfter - summary.baselinePlayerBefore > 0.01,
                '未佩戴心脏时玩家治疗应正常生效: ' + JSON.stringify(summary))
            assertProbe(Math.abs(summary.baselineTargetAfter - summary.baselineTargetBefore) < 0.001,
                '未佩戴心脏时不应造成 AOE 伤害: ' + JSON.stringify(summary))
            return null
        }).then(function () {
            stage = 'cleanup-baseline-skeleton'
            return command('kill @e[type=minecraft:skeleton,tag=blood_heart_probe_a]')
        }).then(function () {
            stage = 'equip-heart'
            return command('curios replace charm 0 @s with rainbow:blood_demon_heart', 700)
        }).then(function () {
            return command('effect give @s minecraft:instant_health 1 9', 500)
        }).then(function () {
            return command('damage @s 10 minecraft:magic', 400)
        }).then(function () {
            return command('summon minecraft:skeleton ^ ^ ^1 {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Tags:["blood_heart_probe_b"]}', 600)
        }).then(function () {
            return queryHealth('@s')
        }).then(function (before) {
            summary.heartPlayerBefore = before
            return queryHealth(SKELETON_B)
        }).then(function (targetBefore) {
            summary.heartTargetBefore = targetBefore
            return healTwice()
        }).then(function () {
            return queryHealth('@s')
        }).then(function (after) {
            summary.heartPlayerAfter = after
            return queryHealth(SKELETON_B)
        }).then(function (targetAfter) {
            summary.heartTargetAfter = targetAfter
            const healed = summary.heartPlayerAfter - summary.heartPlayerBefore
            const lost = summary.heartTargetBefore - summary.heartTargetAfter
            summary.healed = healed
            summary.targetLost = lost
            record('heart-heal-aoe', JSON.stringify(summary))
            assertProbe(healed > 0.01, '佩戴心脏时玩家治疗应正常生效: ' + JSON.stringify(summary))
            assertProbe(Math.abs(lost - healed) < 0.01,
                '目标应损失与玩家实际恢复总量相等的生命（两次治疗均独立触发 AOE）: ' + JSON.stringify(summary))
            return page.screenshot().capture(screenshotPath('blood-demon-heart'))
        }).then(function () {
            record('screenshot:blood-demon-heart', screenshotPath('blood-demon-heart'))
            stage = 'cleanup'
            return command('kill @e[type=minecraft:skeleton,tag=blood_heart_probe_a]')
        }).then(function () {
            return command('kill @e[type=minecraft:skeleton,tag=blood_heart_probe_b]')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('effect give @s minecraft:instant_health 1 9', 400)
        }).then(function () {
            return command('gamerule naturalRegeneration true')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'blood demon heart heal to AOE verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('blood-demon-heart-probe-started', 'PASS', 'isolated Playwright TestClient')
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
