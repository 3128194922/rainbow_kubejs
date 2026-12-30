/*
 * 酒葫芦（rainbow:wine_gourd）live probe.
 * 仅当 Playwright run id 以 pwsp-wine-gourd- 开头时运行（该前缀已被 agent_test/main.js 排除）。
 * 验证：
 *   1. 未佩戴酒葫芦时饮用酒类不会获得力量效果；
 *   2. 佩戴酒葫芦后，饮用 brewinandchewin:beer（#brewinandchewin:fermented_drinks）成功，
 *      获得与当前 brewinandchewin:tipsy 等级相同的力量效果，持续约 5 秒；
 *   3. 触发后所有酒类（以 brewinandchewin:vodka 验证）进入 1 秒原版物品冷却，
 *      冷却期间无法开始饮用；
 *   4. 冷却结束后可再次饮用酒类并刷新力量效果；
 *   5. 持同一把武器时，酒葫芦力量 I 和 II 分别使攻击力提高 3% 和 6%。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-wine-gourd-') !== 0) {
        return
    }

    const STRENGTH_EFFECT_ID = 'rainbow:wine_gourd_strength'
    const STRENGTH_DESCRIPTION_ID = 'effect.rainbow.wine_gourd_strength'
    const TIPSY_DESCRIPTION_ID = 'effect.brewinandchewin.tipsy'

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-WINE-GOURD] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-WINE-GOURD] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('wine-gourd-failure')).then(function () {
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

    function slotInfo(slot) {
        let stack = serverPlayer().getInventory().getItem(slot)
        if (stack == null || stack.isEmpty()) return null
        return { id: String(stack.id), count: Number(stack.count) }
    }

    // 读取服务端玩家的力量与醉酒效果等级、持续时间和快捷栏酒类冷却状态。
    function readState() {
        let player = serverPlayer()
        let state = {
            slot0: slotInfo(0),
            slot1: slotInfo(1),
            strength: null,
            tipsy: null,
            vodkaOnCooldown: false,
            usingItem: player.isUsingItem()
        }
        let effects = player.getActiveEffects()
        let iterator = effects.iterator()
        while (iterator.hasNext()) {
            let instance = iterator.next()
            let descriptionId = String(instance.getEffect().getDescriptionId())
            let info = {
                amplifier: Number(instance.getAmplifier()),
                duration: Number(instance.getDuration())
            }
            if (descriptionId === STRENGTH_DESCRIPTION_ID) state.strength = info
            if (descriptionId === TIPSY_DESCRIPTION_ID) state.tipsy = info
        }
        let vodkaStack = player.getInventory().getItem(1)
        if (vodkaStack != null && !vodkaStack.isEmpty()) {
            state.vodkaOnCooldown = Boolean(player.getCooldowns().isOnCooldown(vodkaStack.getItem()))
        }
        return state
    }

    function readAttackDamage() {
        let attribute = ForgeRegistries.ATTRIBUTES.getValue(new ResourceLocation('minecraft:generic.attack_damage'))
        return Number(serverPlayer().getAttributeValue(attribute))
    }

    function verifyAttackBonus(attackWithoutEffect, level) {
        return command('effect give @s ' + STRENGTH_EFFECT_ID + ' 5 ' + (level - 1)).then(function () {
            let attack = readAttackDamage()
            let expected = attackWithoutEffect * (1 + 0.03 * level)
            assertProbe(Math.abs(attack - expected) < 0.0001,
                'attack damage at level ' + level + ': expected ' + expected + ', got ' + attack)
            record('attack-bonus-level-' + level, 'base=' + attackWithoutEffect + ', actual=' + attack)
        })
    }

    // DevWorld 可能残留死亡界面（Pitfalls #184）：点击世界后先轮询 GUI，命中 DeathScreen 则重生。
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

    function drinkSlot(slot, holdMs) {
        return page.inventory().selectHotbar(slot).then(function () {
            return page.waitForTimeout(150)
        }).then(function () {
            return page.input().hold('use', holdMs)
        })
    }

    function runScenario() {
        let summary = {}
        let attackWithoutEffect = 0
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare'
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            return command('gamemode survival @s')
        }).then(function () {
            return command('curios set charm @s 1')
        }).then(function () {
            stage = 'baseline-no-gourd'
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('item replace entity @s hotbar.0 with brewinandchewin:beer 1')
        }).then(function () {
            return command('item replace entity @s hotbar.1 with minecraft:air')
        }).then(function () {
            return drinkSlot(0, 1900)
        }).then(function () {
            summary.baseline = readState()
            record('baseline-no-gourd', JSON.stringify(summary.baseline))
            assertProbe(summary.baseline.slot0 == null || summary.baseline.slot0.id !== 'brewinandchewin:beer',
                'baseline beer was not consumed: ' + JSON.stringify(summary.baseline))
            assertProbe(summary.baseline.tipsy != null,
                'baseline should receive tipsy from beer: ' + JSON.stringify(summary.baseline))
            assertProbe(summary.baseline.strength == null,
                'baseline without gourd should not receive strength: ' + JSON.stringify(summary.baseline))
            return null
        }).then(function () {
            stage = 'equip-gourd'
            return command('effect clear @s')
        }).then(function () {
            return command('curios replace charm 0 @s with rainbow:wine_gourd', 700)
        }).then(function () {
            return command('effect give @s brewinandchewin:tipsy 60 2', 500)
        }).then(function () {
            return command('item replace entity @s hotbar.0 with brewinandchewin:beer 1')
        }).then(function () {
            return command('item replace entity @s hotbar.1 with brewinandchewin:vodka 1')
        }).then(function () {
            summary.beforeDrink = readState()
            record('before-drink', JSON.stringify(summary.beforeDrink))
            assertProbe(summary.beforeDrink.tipsy != null && summary.beforeDrink.tipsy.amplifier === 2,
                'preset tipsy should be amplifier 2: ' + JSON.stringify(summary.beforeDrink))
            stage = 'drink-with-gourd'
            return drinkSlot(0, 1900)
        }).then(function () {
            summary.afterDrink = readState()
            record('after-drink', JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.slot0 == null || summary.afterDrink.slot0.id !== 'brewinandchewin:beer',
                'beer should be consumed with gourd equipped: ' + JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.strength != null,
                'strength should be applied after drinking: ' + JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.tipsy != null,
                'tipsy should exist after drinking: ' + JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.strength.amplifier === summary.afterDrink.tipsy.amplifier,
                'strength amplifier should equal tipsy amplifier: ' + JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.strength.duration > 0 && summary.afterDrink.strength.duration <= 100,
                'strength duration should be within 5 seconds: ' + JSON.stringify(summary.afterDrink))
            assertProbe(summary.afterDrink.vodkaOnCooldown === true,
                'vodka should be on cooldown after trigger: ' + JSON.stringify(summary.afterDrink))
            return null
        }).then(function () {
            stage = 'blocked-during-cooldown'
            return page.inventory().selectHotbar(1)
        }).then(function () {
            return page.input().down('use')
        }).then(function () {
            return page.waitForTimeout(200)
        }).then(function () {
            summary.duringCooldown = readState()
            record('blocked-during-cooldown', JSON.stringify(summary.duringCooldown))
            assertProbe(summary.duringCooldown.usingItem === false,
                'drinking should be blocked during 1s cooldown: ' + JSON.stringify(summary.duringCooldown))
            assertProbe(summary.duringCooldown.slot1 != null &&
                summary.duringCooldown.slot1.id === 'brewinandchewin:vodka' &&
                summary.duringCooldown.slot1.count === 1,
                'vodka should remain unconsumed during cooldown: ' + JSON.stringify(summary.duringCooldown))
            return page.input().up('use')
        }).then(function () {
            stage = 'after-cooldown'
            return page.waitForTimeout(1200)
        }).then(function () {
            return drinkSlot(1, 1900)
        }).then(function () {
            summary.afterCooldown = readState()
            record('after-cooldown', JSON.stringify(summary.afterCooldown))
            assertProbe(summary.afterCooldown.slot1 == null || summary.afterCooldown.slot1.id !== 'brewinandchewin:vodka',
                'vodka should be consumed after cooldown: ' + JSON.stringify(summary.afterCooldown))
            assertProbe(summary.afterCooldown.strength != null,
                'strength should be refreshed after second drink: ' + JSON.stringify(summary.afterCooldown))
            assertProbe(summary.afterCooldown.tipsy != null &&
                summary.afterCooldown.strength.amplifier === summary.afterCooldown.tipsy.amplifier,
                'strength amplifier should track upgraded tipsy level: ' + JSON.stringify(summary.afterCooldown))
            assertProbe(summary.afterCooldown.strength.amplifier > summary.afterDrink.strength.amplifier,
                'second drink should upgrade tipsy and strength level: ' + JSON.stringify(summary))
            return page.screenshot().capture(screenshotPath('wine-gourd'))
        }).then(function () {
            record('screenshot:wine-gourd', screenshotPath('wine-gourd'))
            stage = 'cleanup'
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('item replace entity @s hotbar.0 with minecraft:air')
        }).then(function () {
            return command('item replace entity @s hotbar.1 with minecraft:air')
        }).then(function () {
            stage = 'verify-attack-bonus'
            return command('item replace entity @s hotbar.0 with minecraft:iron_sword')
        }).then(function () {
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            // 在同一装备和持握状态下读取服务端属性，避免将换手计入增益。
            attackWithoutEffect = readAttackDamage()
            assertProbe(attackWithoutEffect > 0, 'baseline attack damage must be positive')
            return verifyAttackBonus(attackWithoutEffect, 1)
        }).then(function () {
            return verifyAttackBonus(attackWithoutEffect, 2)
        }).then(function () {
            return command('effect clear @s ' + STRENGTH_EFFECT_ID)
        }).then(function () {
            return command('item replace entity @s hotbar.0 with minecraft:air')
        }).then(function () {
            return command('kubejs errors')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'wine gourd drink trigger verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('wine-gourd-probe-started', 'PASS', 'isolated Playwright TestClient')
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
