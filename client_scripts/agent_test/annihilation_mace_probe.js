/*
 * Annihilation mace item model, emissive-layer and charge-use probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-annihilation-mace-*.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-annihilation-mace-') !== 0) {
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
        page.screenshot().capture('test-results/annihilation-mace-failure-' + probeRunId + '.png').then(function () {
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
        assertProbe(String(stack.getId()) === 'rainbow:annihilation_mace', 'main hand item is ' + String(stack.getId()))
        let itemName = String(stack.getHoverName().getString())
        assertProbe(itemName === '歼灭重锤', 'display name is ' + itemName)
        assertProbe(stack.getItem() instanceof AnnihilationMaceItem, 'item class is not MTI MaceItem: ' + String(stack.getItem().getClass().getName()))
        assertProbe(Number(stack.getItem().getUseDuration(stack)) === 72000, 'use duration is not 72000 ticks')
        record('mace-in-hand', JSON.stringify({
            itemId: String(stack.getId()),
            displayName: itemName,
            selectedSlot: Number(player.getInventory().selected),
            itemClass: String(stack.getItem().getClass().getName()),
            useDurationTicks: Number(stack.getItem().getUseDuration(stack))
        }))
    }

    function openInventoryForIcon() {
        stage = 'open-inventory'
        page.input().press('E')
        return page.gui().waitFor('InventoryScreen', 15000).then(function () {
            return page.waitForTimeout(600)
        })
    }

    function verifyRightClickCharge() {
        stage = 'right-click-charge'
        return page.input().down('right_click').then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            let player = Minecraft.getInstance().player
            if (player == null) throw new Error('client player is null during charge check')
            let usingItem = player.getUseItem()
            let remainingTicks = Number(player.getUseItemRemainingTicks())
            assertProbe(player.isUsingItem(), 'player did not enter item use state after right click')
            assertProbe(String(usingItem.getId()) === 'rainbow:annihilation_mace', 'charging item is ' + String(usingItem.getId()))
            assertProbe(remainingTicks > 0 && remainingTicks <= 72000, 'remaining charge ticks out of range: ' + remainingTicks)
            record('right-click-charge', JSON.stringify({
                itemId: String(usingItem.getId()),
                isUsingItem: Boolean(player.isUsingItem()),
                remainingTicks: remainingTicks,
                maxChargeTicks: 72000
            }))
            return page.input().up('right_click')
        }).then(function () {
            return page.waitForTimeout(250)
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
                'item replace entity @s hotbar.0 with rainbow:annihilation_mace',
                'item replace entity @s weapon.mainhand with rainbow:annihilation_mace',
                'gamemode survival @s'
            ])
        }).then(function () {
            ensureHammerSelected()
            return page.waitForTimeout(1200)
        }).then(function () {
            verifyHammerInHand()
            return screenshot('annihilation-mace-dark-hand')
        }).then(function () {
            return verifyRightClickCharge()
        }).then(function () {
            return openInventoryForIcon()
        }).then(function () {
            return screenshot('annihilation-mace-inventory-icon')
        }).then(function () {
            return closeInventory()
        }).then(function () {
            record('finished', 'dark-room hand view and inventory icon captured')
            PlaywrightTest.finish('PASS', 'Annihilation mace model and 72000-tick charge duration verified in TestClient')
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
