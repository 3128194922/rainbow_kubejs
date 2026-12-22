/*
 * Family photo in-place extraction scenario for the isolated Playwright TestClient.
 * Only runs when the Playwright run id starts with pwsp-family-.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    let runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-family-') !== 0) {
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
        console.info('[PW-FAMILY] ' + name + ' PASS ' + String(detail || ''))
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
        console.error('[PW-FAMILY] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('family-photo-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function waitForDimension(expected, attempts) {
        return page.status().world().then(function (world) {
            let dimension = String(world.get('dimension'))
            if (dimension === expected) return world
            if (attempts <= 0) throw new Error('dimension=' + dimension + ', expected=' + expected)
            return page.waitForTimeout(500).then(function () {
                return waitForDimension(expected, attempts - 1)
            })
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
        return enterWorld(worldName).then(function () {
            stage = 'prepare-inventory'
            return page.chat().command('clear @s')
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:family_photo 1')
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            stage = 'use-entry'
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.inventory().use()
        }).then(function () {
            return waitForDimension('backroomroguelike:backroom', 80)
        }).then(function (world) {
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(2500)
        }).then(function () {
            return screenshot('family-photo-backroom')
        }).then(function () {
            stage = 'use-family-photo'
            return page.inventory().selectHotbar(1)
        }).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(80)
        }).then(function () {
            return screenshot('family-photo-use')
        }).then(function () {
            return waitForDimension('minecraft:overworld', 80)
        }).then(function (world) {
            record('returned-overworld', String(world.get('dimension')))
            return page.waitForTimeout(1500)
        }).then(function () {
            return page.inventory().held()
        }).then(function (held) {
            let item = String(held.get('item'))
            record('family-photo-consumed', item)
            if (item === 'backroomroguelike:family_photo') {
                throw new Error('family photo was not consumed')
            }
            return page.waitForTimeout(1000)
        }).then(function () {
            return screenshot('family-photo-after')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Family photo in-place extraction verified')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('family-script-started', 'PASS', 'family photo scenario driver')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
