/*
 * MysticArtifacts 1.1.40 验收探针：长矛主手实体交互距离加成只应存在于主手持有期间。
 * runId 前缀：pwsp-ma-port-m140-（mysticartifacts_port_probe.js 已跳过该前缀）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-m140-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-140] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) {
            throw new Error(message)
        }
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MA-140] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture('test-results/ma140-failure-' + probeRunId + '.png').then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 200 : waitMs)
        })
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function server() {
        let integrated = mc().getSingleplayerServer()
        if (integrated == null) {
            throw new Error('integrated server is null')
        }
        return integrated
    }

    function serverPlayer() {
        let player = server().getPlayerList().getPlayer(mc().player.uuid)
        if (player == null) {
            throw new Error('server player is null')
        }
        return player
    }

    function round2(value) {
        return Math.round(Number(value) * 100) / 100
    }

    function reachAttribute() {
        let attr = ForgeRegistries.ATTRIBUTES.getValue(new ResourceLocation('forge:entity_reach'))
        if (attr == null) {
            throw new Error('forge:entity_reach attribute not found')
        }
        return attr
    }

    function readReach() {
        return round2(serverPlayer().getAttributeValue(reachAttribute()))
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
            return page.waitForTimeout(1800)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'DeathScreen') {
                return page.locator('translation=deathScreen.respawn').click().then(function () {
                    return page.waitForTimeout(1500)
                })
            }
            return null
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        })
    }

    function clearHands() {
        return command('item replace entity @s weapon.mainhand with minecraft:air 1', 200)
            .then(function () { return command('item replace entity @s weapon.offhand with minecraft:air 1', 200) })
    }

    function runScenario() {
        stage = 'setup'
        return command('gamemode survival @s', 200)
            .then(function () { return clearHands() })
            .then(function () {
                results.baseReach = readReach()
                record('base-reach', 'reach=' + results.baseReach)
                stage = 'equip-spear'
                return command('item replace entity @s weapon.mainhand with mysticartifacts:spear 1', 350)
            })
            .then(function () {
                results.spearReach = readReach()
                record('equip-spear', 'reach=' + results.spearReach)
                check(Math.abs(results.spearReach - (results.baseReach + 2.0)) < 0.05,
                    'holding spear in mainhand should add +2 entity reach: base=' + results.baseReach
                    + ' actual=' + results.spearReach)
                stage = 'switch-to-sword'
                return command('item replace entity @s weapon.mainhand with minecraft:diamond_sword 1', 400)
            })
            .then(function () {
                results.swordReach = readReach()
                record('switch-to-sword', 'reach=' + results.swordReach)
                check(Math.abs(results.swordReach - results.baseReach) < 0.05,
                    'switching away from spear must remove +2 entity reach: base=' + results.baseReach
                    + ' actual=' + results.swordReach)
                stage = 're-equip-spear'
                return command('item replace entity @s weapon.mainhand with mysticartifacts:spear 1', 300)
                    .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:diamond_sword 1', 300) })
                    .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:spear 1', 350) })
            })
            .then(function () {
                results.reequipReach = readReach()
                record('re-equip-spear', 'reach=' + results.reequipReach)
                check(Math.abs(results.reequipReach - (results.baseReach + 2.0)) < 0.05,
                    're-equipping spear must not stack entity reach: base=' + results.baseReach
                    + ' actual=' + results.reequipReach)
                stage = 'offhand-spear'
                return command('item replace entity @s weapon.mainhand with minecraft:air 1', 200)
                    .then(function () { return command('item replace entity @s weapon.offhand with mysticartifacts:spear 1', 400) })
            })
            .then(function () {
                results.offhandReach = readReach()
                record('offhand-spear', 'reach=' + results.offhandReach)
                check(Math.abs(results.offhandReach - results.baseReach) < 0.05,
                    'spear in offhand must not add mainhand entity reach: base=' + results.baseReach
                    + ' actual=' + results.offhandReach)
                stage = 'cleanup'
                return clearHands()
            })
            .then(function () {
                results.finalReach = readReach()
                record('ma140-summary', JSON.stringify(results))
                check(Math.abs(results.finalReach - results.baseReach) < 0.05,
                    'final reach after clearing hands must match base: base=' + results.baseReach
                    + ' actual=' + results.finalReach)
                PlaywrightTest.finish('PASS', 'spear mainhand entity reach attribute probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma140-probe-started', 'PASS', 'isolated 1.1.40 spear reach attribute probe')
            enterWorld(String(PlaywrightTest.worldName())).then(function () {
                return runScenario()
            }).then(function () {
                return page.waitForTimeout(400)
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
