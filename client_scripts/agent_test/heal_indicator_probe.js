/*
 * Healing indicator live probe for the isolated Playwright TestClient.
 * Only runs when the Playwright run id starts with pwsp-heal-.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    let runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-heal-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + runId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-HEAL] ' + name + ' PASS ' + String(detail || ''))
    }

    function screenshot(name) {
        return page.waitForTimeout(120).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-HEAL] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('heal-probe-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(commandText) {
        return page.chat().command(commandText).then(function () {
            return page.waitForTimeout(180)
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
            stage = 'load-agent-world'
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(3000)
        })
    }

    function runScenario() {
        let worldName = String(PlaywrightTest.worldName())
        let cowSelector = '@e[type=minecraft:cow,tag=heal_probe,limit=1,sort=nearest]'
        return enterWorld(worldName).then(function () {
            return command('gamerule sendCommandFeedback false')
        }).then(function () {
            return command('gamemode creative @s')
        }).then(function () {
            return command('kill @e[type=minecraft:cow,tag=heal_probe]')
        }).then(function () {
            return command('tp @s ~ ~ ~ ~ 0')
        }).then(function () {
            stage = 'summon-probe-cow'
            return command('summon minecraft:cow ^ ^0.32 ^3 {NoAI:1b,NoGravity:1b,PersistenceRequired:1b,Silent:1b,Tags:["heal_probe"]}')
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            return screenshot('heal-before')
        }).then(function () {
            stage = 'damage-probe-cow'
            return command('damage ' + cowSelector + ' 6 minecraft:generic')
        }).then(function () {
            return page.waitForTimeout(250)
        }).then(function () {
            return screenshot('heal-damage')
        }).then(function () {
            stage = 'heal-probe-cow'
            return command('effect give ' + cowSelector + ' minecraft:instant_health 1 0')
        }).then(function () {
            return page.waitForTimeout(250)
        }).then(function () {
            return screenshot('heal-restore')
        }).then(function () {
            // 实际恢复量小于 1.0（缺失 0.5 时瞬间治疗被截断）不应生成绿色治疗粒子
            return command('kill @e[type=minecraft:cow,tag=heal_probe]')
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            return command('summon minecraft:cow ^ ^0.32 ^3 {NoAI:1b,NoGravity:1b,PersistenceRequired:1b,Silent:1b,Tags:["heal_probe"]}')
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            stage = 'damage-probe-cow-small'
            return command('damage ' + cowSelector + ' 0.5 minecraft:generic')
        }).then(function () {
            return page.waitForTimeout(2600)
        }).then(function () {
            stage = 'heal-probe-cow-small'
            return command('effect give ' + cowSelector + ' minecraft:instant_health 1 0')
        }).then(function () {
            return page.waitForTimeout(250)
        }).then(function () {
            return screenshot('heal-small-ignored')
        }).then(function () {
            return command('kill @e[type=minecraft:cow,tag=heal_probe]')
        }).then(function () {
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Healing indicator scenario executed')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('heal-script-started', 'PASS', 'healing indicator scenario driver')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
