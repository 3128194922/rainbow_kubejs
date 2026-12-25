/*
 * Live recovery snapshot probe for the isolated Playwright TestClient.
 * Run id prefix: pwsp-recovery-*.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') return
    const runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-recovery-') !== 0) return

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        if (page == null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture('test-results/backroom-recovery-failure-' + runId + '.png')
            .then(function () { PlaywrightTest.finish('FAIL', detail) })
            .catchError(function (captureError) {
                PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
            })
    }

    function server() {
        let integrated = Minecraft.getInstance().getSingleplayerServer()
        if (integrated == null) throw new Error('integrated server is null')
        return integrated
    }

    function serverPlayer() {
        let player = server().getPlayerList().getPlayer(Minecraft.getInstance().player.uuid)
        if (player == null) throw new Error('server player is null')
        return player
    }

    function stacksToList(stacks) {
        let result = []
        for (let stack of stacks) {
            if (stack == null || stack.isEmpty()) continue
            result.push(String(stack.id) + 'x' + Number(stack.count))
        }
        result.sort()
        return result
    }

    function inventoryItems() {
        let inventory = serverPlayer().getInventory()
        let stacks = []
        for (let slot = 0; slot < inventory.getContainerSize(); slot++) stacks.push(inventory.getItem(slot))
        return stacksToList(stacks)
    }

    function recoveryItems() {
        let player = serverPlayer()
        return stacksToList(BackroomRecoveryDataClient.get(player.getLevel()).copy(player.uuid))
    }

    function waitForDimension(expected, attempts) {
        return page.status().world().then(function (world) {
            if (String(world.get('dimension')) === expected) return world
            if (attempts <= 0) throw new Error('dimension=' + String(world.get('dimension')) + ', expected=' + expected)
            return page.waitForTimeout(500).then(function () {
                return waitForDimension(expected, attempts - 1)
            })
        })
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            return page.locator('translation=menu.singleplayer').click()
        }).then(function () {
            return page.gui().waitFor('SelectWorldScreen', 30000)
        }).then(function () {
            return page.locator('world=' + worldName).waitForVisible(30000)
        }).then(function () {
            return page.locator('world=' + worldName).click()
        }).then(function () {
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'DeathScreen') {
                return page.locator('translation=deathScreen.respawn').click().then(function () {
                    return page.waitForTimeout(1000)
                })
            }
            return null
        })
    }

    function giveItems(commands) {
        let runCommands = function (index) {
            if (index >= commands.length) return null
            return page.chat().command(commands[index]).then(function () {
                return runCommands(index + 1)
            })
        }
        return page.chat().command('clear @s').then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return runCommands(0)
        })
    }

    function enterBackroom() {
        // DevWorld 的登录保护会把未登录玩家锁成观察者；先切创造再用通行证，进入后恢复生存。
        return page.chat().command('gamemode creative @s').then(function () {
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return page.waitForTimeout(1200)
        }).then(function () {
            let player = serverPlayer()
            BackroomRunDataClient.get(player.getLevel()).finish(player.uuid)
            return page.waitForTimeout(300)
        }).then(function () {
            let useEntry = function (attempts) {
                return page.inventory().selectHotbar(0).then(function () {
                    return page.inventory().use()
                }).then(function () {
                    return page.waitForTimeout(2500)
                }).then(function () {
                    return page.status().world()
                }).then(function (world) {
                    if (String(world.get('dimension')) === 'backroomroguelike:backroom') return world
                    if (attempts <= 0) return waitForDimension('backroomroguelike:backroom', 40)
                    return useEntry(attempts - 1)
                })
            }
            return useEntry(3)
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.waitForTimeout(500)
        })
    }

    function dieAndWaitOverworld() {
        return page.chat().command('kill @s').then(function () {
            return respawnAfterDeath()
        }).then(function () {
            return page.waitForTimeout(500)
        })
    }

    function respawnAfterDeath() {
        // DeathScreen 的“重生”按钮约 1 秒后才启用，过早 click 会被 Playwright 直接拒绝。
        return page.waitForTimeout(2200).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'DeathScreen') {
                return page.locator('translation=deathScreen.respawn').click()
            }
            return null
        }).then(function () {
            return waitForDimension('minecraft:overworld', 120)
        })
    }

    function runUnauthorizedExitCase(label, keepInventory, itemCommands, expected) {
        return page.chat().command('gamerule keepInventory ' + (keepInventory ? 'true' : 'false')).then(function () {
            return giveItems(itemCommands)
        }).then(function () {
            return enterBackroom()
        }).then(function () {
            stage = label + '-unauthorized-exit'
            return page.chat().command('execute in minecraft:overworld run tp @s 0 100 0')
        }).then(function () {
            return waitForDimension('minecraft:overworld', 40)
        }).then(function () {
            return page.waitForTimeout(1500)
        }).then(function () {
            let stored = recoveryItems()
            record(label + '-snapshot', JSON.stringify(stored))
            assertProbe(JSON.stringify(stored) === JSON.stringify(expected),
                label + ' snapshot=' + JSON.stringify(stored))
            let inventory = inventoryItems()
            for (let item of expected) {
                assertProbe(inventory.indexOf(item) < 0, label + ' item was not cleared: ' + item)
            }
        }).then(function () {
            stage = label + '-memory-photo-use'
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:memory_photo 1')
        }).then(function () {
            return page.waitForTimeout(300)
        }).then(function () {
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            let inventory = inventoryItems()
            record(label + '-recovered-inventory', JSON.stringify(inventory))
            for (let item of expected) {
                assertProbe(inventory.indexOf(item) >= 0, label + ' missing recovered item=' + item)
            }
            assertProbe(recoveryItems().length === 0, label + ' snapshot was not consumed')
        })
    }

    function runScenario() {
        let firstExpected = ['minecraft:breadx7', 'minecraft:diamond_swordx1', 'minecraft:diamondx5']
        let secondExpected = ['minecraft:applex4', 'minecraft:emeraldx3', 'minecraft:iron_swordx1']

        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            return page.chat().command('gamerule keepInventory false')
        }).then(function () {
            stage = 'first-death'
            return giveItems([
                'give @s minecraft:diamond_sword 1',
                'give @s minecraft:bread 7',
                'give @s minecraft:diamond 5'
            ])
        }).then(function () {
            return enterBackroom()
        }).then(function () {
            return dieAndWaitOverworld()
        }).then(function () {
            let stored = recoveryItems()
            record('first-death-snapshot', JSON.stringify(stored))
            assertProbe(JSON.stringify(stored) === JSON.stringify(firstExpected),
                'first snapshot=' + JSON.stringify(stored))
            let inventory = inventoryItems()
            assertProbe(inventory.indexOf('minecraft:diamond_swordx1') < 0 &&
                inventory.indexOf('minecraft:breadx7') < 0 &&
                inventory.indexOf('minecraft:diamondx5') < 0,
                'first items were not cleared: ' + JSON.stringify(inventory))
        }).then(function () {
            stage = 'enable-keep-inventory'
            return page.chat().command('gamerule keepInventory true')
        }).then(function () {
            stage = 'second-death-overwrite'
            return giveItems([
                'give @s minecraft:iron_sword 1',
                'give @s minecraft:apple 4',
                'give @s minecraft:emerald 3'
            ])
        }).then(function () {
            return enterBackroom()
        }).then(function () {
            return dieAndWaitOverworld()
        }).then(function () {
            let stored = recoveryItems()
            record('second-death-overwrite', JSON.stringify(stored))
            assertProbe(JSON.stringify(stored) === JSON.stringify(secondExpected),
                'second snapshot=' + JSON.stringify(stored))
            let inventory = inventoryItems()
            assertProbe(inventory.indexOf('minecraft:iron_swordx1') < 0 &&
                inventory.indexOf('minecraft:applex4') < 0 &&
                inventory.indexOf('minecraft:emeraldx3') < 0,
                'keepInventory death items were not cleared: ' + JSON.stringify(inventory))
        }).then(function () {
            stage = 'outside-death-does-not-overwrite'
            return page.chat().command('gamerule keepInventory false')
        }).then(function () {
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s minecraft:stone_sword 1')
        }).then(function () {
            return page.chat().command('give @s minecraft:blaze_powder 2')
        }).then(function () {
            return page.chat().command('kill @s')
        }).then(function () {
            return respawnAfterDeath()
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            let stored = recoveryItems()
            record('outside-death-kept-backroom-snapshot', JSON.stringify(stored))
            assertProbe(JSON.stringify(stored) === JSON.stringify(secondExpected),
                'outside death overwrote snapshot: ' + JSON.stringify(stored))
        }).then(function () {
            stage = 'memory-photo-use'
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:memory_photo 1')
        }).then(function () {
            return page.waitForTimeout(300)
        }).then(function () {
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(700)
        }).then(function () {
            let inventory = inventoryItems()
            record('recovered-inventory', JSON.stringify(inventory))
            for (let expected of secondExpected) {
                assertProbe(inventory.indexOf(expected) >= 0, 'missing recovered item=' + expected)
            }
            assertProbe(inventory.indexOf('minecraft:diamond_swordx1') < 0 &&
                inventory.indexOf('minecraft:breadx7') < 0 &&
                inventory.indexOf('minecraft:diamondx5') < 0,
                'older snapshot leaked into recovery: ' + JSON.stringify(inventory))
            assertProbe(recoveryItems().length === 0, 'recovery snapshot was not consumed')
        }).then(function () {
            return runUnauthorizedExitCase('unauthorized-exit-keep-inventory-off', false, [
                'give @s minecraft:golden_apple 2',
                'give @s minecraft:lapis_lazuli 6',
                'give @s minecraft:bow 1'
            ], ['minecraft:bowx1', 'minecraft:golden_applex2', 'minecraft:lapis_lazulix6'])
        }).then(function () {
            return runUnauthorizedExitCase('unauthorized-exit-keep-inventory-on', true, [
                'give @s minecraft:golden_sword 1',
                'give @s minecraft:ender_pearl 3',
                'give @s minecraft:cooked_beef 5'
            ], ['minecraft:cooked_beefx5', 'minecraft:ender_pearlx3', 'minecraft:golden_swordx1'])
        }).then(function () {
            return page.chat().command('gamerule keepInventory false')
        }).then(function () {
            PlaywrightTest.finish('PASS',
                'Death/keepInventory/outside-death isolation and unauthorized-exit memory-photo recovery verified')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('recovery-probe-started', 'PASS', 'isolated Playwright TestClient')
            runScenario().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
