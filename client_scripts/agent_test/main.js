/*
 * Agent-only Playwright smoke driver.
 * PlaywrightTest is exposed only when TestClient is started with -PlaywrightRunId.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    let page = null
    let stage = 'startup'
    let started = false
    let testRunId = String(PlaywrightTest.runId())

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + testRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-AGENT] ' + name + ' PASS ' + String(detail || ''))
    }

    function screenshot(name) {
        return page.waitForTimeout(150).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-AGENT] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('playwright-agent-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function fillTextbox(translationKey, value) {
        return page.locator('translation=' + translationKey).snapshot().then(function (result) {
            let matches = result.get('matches')
            let textbox = null
            for (let i = 0; i < matches.size(); i++) {
                let node = matches.get(i)
                if (String(node.get('role')) === 'textbox') {
                    if (textbox !== null) {
                        throw new Error('Multiple textboxes matched ' + translationKey)
                    }
                    textbox = node
                }
            }
            if (textbox === null) {
                throw new Error('No textbox matched ' + translationKey)
            }
            return page.locator('widget=' + String(textbox.get('id'))).fill(value)
        })
    }

    function enterAgentServer() {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            record('title-ready', 'TitleScreen is interactive')
            return screenshot('playwright-agent-title')
        }).then(function () {
            stage = 'open-multiplayer'
            return page.locator('translation=menu.multiplayer').click()
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'SafetyScreen') {
                stage = 'accept-multiplayer-warning'
                return page.locator('translation=gui.proceed').click()
            }
        }).then(function () {
            return page.gui().waitFor('JoinMultiplayerScreen', 30000)
        }).then(function () {
            return page.waitForTimeout(1000)
        }).then(function () {
            record('multiplayer-list-ready', 'JoinMultiplayerScreen opened through the title button')
            return screenshot('playwright-agent-server-list')
        }).then(function () {
            stage = 'open-direct-connect'
            return page.locator('translation=selectServer.direct').click()
        }).then(function () {
            record('direct-connect-ready', 'DirectJoinServerScreen opened')
        }).then(function () {
            stage = 'fill-direct-address'
            return fillTextbox('addServer.enterIp', '127.0.0.1:25565')
        }).then(function () {
            record('direct-address-filled', '127.0.0.1:25565')
        }).then(function () {
            stage = 'join-agent-server'
            return page.locator('translation=selectServer.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2000)
        }).then(function () {
            return page.status().all()
        }).then(function (status) {
            let world = status.get('world')
            record('joined-agent-server', 'dimension=' + String(world.get('dimension')) +
                ', integratedServer=' + String(world.get('integratedServer')))
            return page.screenshot().capture(screenshotPath('playwright-agent-joined'))
        }).then(function () {
            record('screenshot:playwright-agent-joined', screenshotPath('playwright-agent-joined'))
            return page.waitForTimeout(8000)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Connected to Minecraft Server through Playwright GUI actions')
        })
    }

    function enterSingleplayerWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            record('title-ready', 'TitleScreen is interactive')
            return screenshot('playwright-agent-title')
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
            return page.waitForTimeout(2000)
        }).then(function () {
            return page.status().all()
        }).then(function (status) {
            let world = status.get('world')
            record('joined-agent-world', 'world=' + String(world.get('levelName')) +
                ', dimension=' + String(world.get('dimension')))
            return page.screenshot().capture(screenshotPath('playwright-agent-joined'))
        }).then(function () {
            record('screenshot:playwright-agent-joined', screenshotPath('playwright-agent-joined'))
            return page.waitForTimeout(3000)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Loaded world through Playwright GUI actions')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            if (started) {
                return
            }
            started = true
            page = Playwright.client().page()
            PlaywrightTest.record('script-started', 'PASS', 'playwright-agent smoke driver')
            let runId = String(PlaywrightTest.runId())
            if (runId.indexOf('pwsp-soulflame-') === 0) return
            if (runId.indexOf('pw-voidquiver-') === 0) return
            if (runId.indexOf('pwsp-family-') === 0) return
            if (runId.indexOf('pwsp-heal-') === 0) return
            if (runId.indexOf('pwsp-backroom-') === 0) return
            if (runId.indexOf('pwsp-recovery-') === 0) return
            if (runId.indexOf('pwsp-vperf-') === 0) return
            if (runId.indexOf('pwsp-optperf-') === 0) return
            if (runId.indexOf('pwsp-shadowperf-') === 0) return
            if (runId.indexOf('pwsp-swayperf-') === 0) return
            if (runId.indexOf('pwsp-effperf-') === 0) return
            if (runId.indexOf('pwsp-efffunc-') === 0) return
            if (runId.indexOf('pwsp-srvperf-') === 0) return
            if (runId.indexOf('pwsp-enderfire-') === 0) return
            if (runId.indexOf('pwsp-cliperf-') === 0) return
            if (runId.indexOf('pwsp-dismas-scarf-') === 0) return
            if (runId.indexOf('pwsp-blood-demon-heart-') === 0) return
            if (runId.indexOf('pwsp-blood-demon-sword-') === 0) return
            if (runId.indexOf('pwsp-miniworld-return-') === 0) return
            if (runId.indexOf('pwsp-skull-debt-') === 0) return
            if (runId.indexOf('pwsp-forehead-guard-') === 0) return
            if (runId.indexOf('pwsp-last-light-') === 0) return
            if (runId.indexOf('pwsp-wine-gourd-') === 0) return
            if (runId.indexOf('pwsp-bounty-') === 0) return
            if (runId.indexOf('pwsp-docker-') === 0) return
            if (runId.indexOf('pwsp-ma-port-') === 0) return
            if (runId.indexOf('pwsp-ma-ghost-') === 0) return
            if (runId.indexOf('pwsp-ma-sound-') === 0) return
            if (runId.indexOf('pwsp-fs-') === 0) return
            if (runId.indexOf('pw-ma-ghost-server-') === 0) return
            if (runId.indexOf('pwsp-copper-golem-') === 0) return
            if (runId.indexOf('pwsp-heavy-spin-') === 0) return
            if (runId.indexOf('pwsp-netlava-') === 0) return
            if (runId.indexOf('pwsp-slime-') === 0) return
            if (runId.indexOf('pwsp-') === 0) {
                enterSingleplayerWorld(String(PlaywrightTest.worldName())).catchError(fail)
            } else {
                enterAgentServer().catchError(fail)
            }
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
