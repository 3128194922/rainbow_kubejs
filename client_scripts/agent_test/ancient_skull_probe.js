/*
 * 古圣头骨债务结算 live probe（临时验证用）。
 * 仅当 Playwright run id 以 pwsp-skull-debt- 开头时运行（该前缀已被 agent_test/main.js 排除）。
 * 验证：受击不扣血、伤害转为债务、每 20 tick 结算一次、每次结算剩余债务的 10%。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-skull-debt-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-SKULL] ' + name + ' PASS ' + String(detail || ''))
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-SKULL] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ancient-skull-failure')).then(function () {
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

    function waitForDone(attempts) {
        return page.chat().history(12).then(function (history) {
            const messages = history.get('messages')
            let combined = ''
            for (let index = 0; index < messages.size(); index++) {
                combined += String(messages.get(index)) + '\n'
            }
            if (combined.indexOf('SKULL_PROBE_DONE') >= 0 || attempts <= 1) {
                let pass = combined.indexOf('SKULL_PROBE_DONE PASS') >= 0
                record('probe-chat', combined)
                if (!pass) {
                    throw new Error('probe did not pass: ' + combined)
                }
                return true
            }
            return page.waitForTimeout(500).then(function () {
                return waitForDone(attempts - 1)
            })
        })
    }

    function waitForCheck(attempts) {
        return page.chat().history(12).then(function (history) {
            const messages = history.get('messages')
            let combined = ''
            for (let index = 0; index < messages.size(); index++) {
                combined += String(messages.get(index)) + '\n'
            }
            if (combined.indexOf('SKULL_PROBE_CHECK') >= 0 || attempts <= 1) {
                let pass = combined.indexOf('SKULL_PROBE_CHECK PASS') >= 0
                record('armor-check', combined)
                if (!pass) {
                    throw new Error('armor defense debt check failed: ' + combined)
                }
                return true
            }
            return page.waitForTimeout(300).then(function () {
                return waitForCheck(attempts - 1)
            })
        })
    }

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
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare'
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            return command('gamerule naturalRegeneration false')
        }).then(function () {
            return command('difficulty normal')
        }).then(function () {
            return command('gamemode survival @s')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('clear @s')
        }).then(function () {
            return command('curios clear @s', 400)
        }).then(function () {
            return command('curios set charm @s 2')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('curios replace charm 1 @s with minecraft:air')
        }).then(function () {
            stage = 'armor-and-protection'
            return command('item replace entity @s armor.head with minecraft:diamond_helmet{Enchantments:[{id:"minecraft:protection",lvl:4}]}')
        }).then(function () {
            return command('item replace entity @s armor.chest with minecraft:diamond_chestplate{Enchantments:[{id:"minecraft:protection",lvl:4}]}')
        }).then(function () {
            return command('item replace entity @s armor.legs with minecraft:diamond_leggings{Enchantments:[{id:"minecraft:protection",lvl:4}]}')
        }).then(function () {
            return command('item replace entity @s armor.feet with minecraft:diamond_boots{Enchantments:[{id:"minecraft:protection",lvl:4}]}')
        }).then(function () {
            stage = 'armor-baseline'
            return command('skull_debt_probe baseline', 500)
        }).then(function () {
            stage = 'armor-skull-check'
            return command('curios replace charm 0 @s with rainbow:ancient_skull', 600)
        }).then(function () {
            return page.chat().clear()
        }).then(function () {
            return command('skull_debt_probe check', 400)
        }).then(function () {
            return waitForCheck(12)
        }).then(function () {
            stage = 'wafer-baseline'
            return command('curios replace charm 0 @s with minecraft:air', 400)
        }).then(function () {
            return command('curios replace charm 0 @s with rainbow:the_wafer', 400)
        }).then(function () {
            return command('skull_debt_probe baseline', 500)
        }).then(function () {
            stage = 'wafer-skull-check'
            return command('curios replace charm 1 @s with rainbow:the_wafer', 400)
        }).then(function () {
            return command('curios replace charm 0 @s with rainbow:ancient_skull', 600)
        }).then(function () {
            return page.chat().clear()
        }).then(function () {
            return command('skull_debt_probe check', 400)
        }).then(function () {
            return waitForCheck(12)
        }).then(function () {
            stage = 'clear-armor-and-wafer'
            return command('curios replace charm 0 @s with minecraft:air', 400)
        }).then(function () {
            return command('curios replace charm 1 @s with minecraft:air', 400)
        }).then(function () {
            return command('item replace entity @s armor.head with minecraft:air')
        }).then(function () {
            return command('item replace entity @s armor.chest with minecraft:air')
        }).then(function () {
            return command('item replace entity @s armor.legs with minecraft:air')
        }).then(function () {
            return command('item replace entity @s armor.feet with minecraft:air')
        }).then(function () {
            stage = 'equip-skull'
            return command('curios replace charm 0 @s with rainbow:ancient_skull', 800)
        }).then(function () {
            stage = 'run-probe'
            return page.chat().clear()
        }).then(function () {
            return command('skull_debt_probe', 300)
        }).then(function () {
            return waitForDone(70)
        }).then(function () {
            return page.screenshot().capture(screenshotPath('ancient-skull'))
        }).then(function () {
            record('screenshot:ancient-skull', screenshotPath('ancient-skull'))
            stage = 'cleanup'
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('effect give @s minecraft:instant_health 1 9', 400)
        }).then(function () {
            return command('gamerule naturalRegeneration true')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'ancient skull debt probe verified')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('skull-debt-probe-started', 'PASS', 'isolated Playwright TestClient')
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
