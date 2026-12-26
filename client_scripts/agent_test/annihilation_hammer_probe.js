/*
 * Annihilation hammer item model and emissive-layer probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-heavyhammer-*.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-heavyhammer-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-HAMMER] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshot(name) {
        return page.waitForTimeout(150).then(function () {
            return page.screenshot().capture('test-results/' + name + '-' + probeRunId + '.png')
        }).then(function () {
            record('screenshot:' + name, 'test-results/' + name + '-' + probeRunId + '.png')
        })
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-HAMMER] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture('test-results/annihilation-hammer-failure-' + probeRunId + '.png').then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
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
            return page.waitForTimeout(2500)
        })
    }

    function runCommands(commands, index) {
        index = index || 0
        if (index >= commands.length) {
            return page.waitForTimeout(100)
        }
        let command = commands[index]
        stage = 'cmd:' + command
        return page.chat().command(command).then(function () {
            return page.waitForTimeout(120)
        }).then(function () {
            return runCommands(commands, index + 1)
        })
    }

    function ensureHammerSelected() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        if (player == null) throw new Error('client player is null')
        player.getInventory().selected = 0
        mc.options.pauseOnLostFocus = false
        if (mc.screen != null && String(mc.screen.getClass().getName()).indexOf('PauseScreen') >= 0) {
            mc.setScreen(null)
        }
    }

    function verifyHammerInHand() {
        let mc = Minecraft.getInstance()
        let player = mc.player
        if (player == null) throw new Error('client player is null')
        let stack = player.getMainHandItem()
        assertProbe(String(stack.getId()) === 'rainbow:heavy_axe', 'main hand item is ' + String(stack.getId()))
        let itemName = String(stack.getHoverName().getString())
        assertProbe(itemName === '歼灭重锤', 'display name is ' + itemName)
        record('hammer-in-hand', JSON.stringify({
            itemId: String(stack.getId()),
            displayName: itemName,
            selectedSlot: Number(player.getInventory().selected)
        }))
    }

    function openInventoryForIcon() {
        stage = 'open-inventory'
        page.input().press('E')
        return page.gui().waitFor('InventoryScreen', 15000).then(function () {
            return page.waitForTimeout(600)
        })
    }

    function closeInventory() {
        stage = 'close-inventory'
        page.input().press('E')
        return page.waitForTimeout(500)
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('script-started', 'PASS', 'annihilation hammer probe')
            return enterWorld(String(PlaywrightTest.worldName()))
        }).then(function () {
            return runCommands([
                'gamemode creative @s',
                'effect give @s minecraft:resistance 120 4 true',
                'execute at @s run fill ~-4 ~-1 ~-4 ~4 ~6 ~4 minecraft:black_concrete',
                'execute at @s run fill ~-3 ~ ~-3 ~3 ~5 ~3 minecraft:air',
                'clear @s',
                'item replace entity @s hotbar.0 with rainbow:heavy_axe',
                'item replace entity @s weapon.mainhand with rainbow:heavy_axe',
                'gamemode survival @s'
            ])
        }).then(function () {
            ensureHammerSelected()
            return page.waitForTimeout(1200)
        }).then(function () {
            verifyHammerInHand()
            return screenshot('annihilation-hammer-dark-hand')
        }).then(function () {
            return openInventoryForIcon()
        }).then(function () {
            return screenshot('annihilation-hammer-inventory-icon')
        }).then(function () {
            return closeInventory()
        }).then(function () {
            record('finished', 'dark-room hand view and inventory icon captured')
            PlaywrightTest.finish('PASS', 'Annihilation hammer model rendered in TestClient')
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
