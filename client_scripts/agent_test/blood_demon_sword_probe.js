/*
 * 血魔剑（mysticartifacts:blood_demon_sword）实机探针。
 * 仅当 Playwright run id 以 pwsp-blood-demon-sword- 开头时运行（前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 物品注册名为 mysticartifacts:blood_demon_sword，初始能量为 0；
 *   2. 主手持有血魔剑时，heal() 恢复多少生命就等量恢复多少能量；
 *   3. 能量达到 10 点上限后封顶；
 *   4. 血魔剑不在主手时，治疗不会为其恢复能量。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-blood-demon-sword-') !== 0) {
        return
    }

    const SWORD_ID = 'mysticartifacts:blood_demon_sword'
    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-BLOOD-SWORD] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-BLOOD-SWORD] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('blood-demon-sword-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 250 : waitMs)
        })
    }

    function stackEnergy(stack) {
        if (stack == null) return -1
        if (stack.nbt == null) return 0
        return Number(stack.nbt.getDouble('KatanaEnergy'))
    }

    function readPlayer() {
        const p = mc().player
        const main = p.getMainHandItem()
        const off = p.getOffhandItem()
        return {
            health: Number(p.getHealth()),
            maxHealth: Number(p.getMaxHealth()),
            mainId: String(main.id),
            mainEnergy: stackEnergy(main),
            offId: String(off.id),
            offEnergy: stackEnergy(off)
        }
    }

    function healWithEffect(amplifier) {
        return command('effect give @s minecraft:instant_health 1 ' + amplifier, 600)
            .then(function () {
                return page.waitForTimeout(200)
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

    function scenario() {
        const summary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare'
            return command('gamerule sendCommandFeedback true', 150)
        }).then(function () {
            return command('gamerule naturalRegeneration false', 150)
        }).then(function () {
            return command('gamerule doMobSpawning false', 150)
        }).then(function () {
            return command('gamemode survival @s', 150)
        }).then(function () {
            return command('effect clear @s', 150)
        }).then(function () {
            return command('time set midnight', 150)
        }).then(function () {
            return command('weather clear', 150)
        }).then(function () {
            stage = 'fill-health-before-give'
            return command('effect give @s minecraft:instant_health 1 9', 500)
        }).then(function () {
            stage = 'give-sword'
            return command('item replace entity @s weapon.mainhand with ' + SWORD_ID + ' 1', 400)
        }).then(function () {
            const state = readPlayer()
            summary.initial = state
            assertProbe(state.mainId === SWORD_ID, '主手物品注册名应为 ' + SWORD_ID + ': ' + JSON.stringify(state))
            assertProbe(state.mainEnergy === 0, '新血魔剑能量应为 0: ' + JSON.stringify(state))
            record('registered-blood-demon-sword', JSON.stringify(state))
            return null
        }).then(function () {
            stage = 'full-health-heal'
            return healWithEffect(0)
        }).then(function () {
            const state = readPlayer()
            summary.fullHealth = state
            assertProbe(state.mainEnergy === 0, '满血治疗不应积攒能量: ' + JSON.stringify(state))
            record('full-health-no-energy', JSON.stringify(state))
            return null
        }).then(function () {
            stage = 'first-damaged-heal'
            return command('damage @s 10 minecraft:magic', 400)
        }).then(function () {
            const before = readPlayer()
            return healWithEffect(0).then(function () {
                const after = readPlayer()
                const restored = after.health - before.health
                summary.firstHeal = { before: before, after: after, restored: restored }
                assertProbe(restored > 0.1, '受伤后瞬间治疗应恢复生命: ' + JSON.stringify(summary.firstHeal))
                assertProbe(Math.abs(after.mainEnergy - restored) < 0.01,
                    '主手治疗恢复量应等量转化为能量: ' + JSON.stringify(summary.firstHeal))
                record('heal-converts-to-energy', JSON.stringify(summary.firstHeal))
                return null
            })
        }).then(function () {
            stage = 'second-damaged-heal'
            return command('damage @s 10 minecraft:magic', 400)
        }).then(function () {
            const before = readPlayer()
            return healWithEffect(1).then(function () {
                const after = readPlayer()
                const restored = after.health - before.health
                summary.secondHeal = { before: before, after: after, restored: restored }
                assertProbe(restored > 0.1, '第二次治疗应恢复生命: ' + JSON.stringify(summary.secondHeal))
                assertProbe(Math.abs(after.mainEnergy - 10) < 0.01,
                    '恢复数值达到 10 点后能量应封顶 10: ' + JSON.stringify(summary.secondHeal))
                record('energy-caps-at-10', JSON.stringify(summary.secondHeal))
                return null
            })
        }).then(function () {
            stage = 'offhand-no-energy'
            return command('item replace entity @s weapon.mainhand with minecraft:air 1', 150)
                .then(function () {
                    return command('item replace entity @s weapon.offhand with ' + SWORD_ID + ' 1', 300)
                })
                .then(function () {
                    return command('damage @s 6 minecraft:magic', 400)
                })
                .then(function () {
                    return healWithEffect(0)
                })
                .then(function () {
                    const state = readPlayer()
                    summary.offhand = state
                    assertProbe(state.offId === SWORD_ID, '副手应持有血魔剑: ' + JSON.stringify(state))
                    assertProbe(state.offEnergy === 0, '血魔剑不在主手时治疗不应恢复能量: ' + JSON.stringify(state))
                    record('mainhand-only', JSON.stringify(state))
                    return page.screenshot().capture(screenshotPath('blood-demon-sword'))
                })
        }).then(function () {
            record('screenshot:blood-demon-sword', screenshotPath('blood-demon-sword'))
            stage = 'cleanup'
            return command('item replace entity @s weapon.offhand with minecraft:air 1', 150)
        }).then(function () {
            return command('item replace entity @s weapon.mainhand with minecraft:air 1', 150)
        }).then(function () {
            return command('effect clear @s', 150)
        }).then(function () {
            return command('gamerule naturalRegeneration true', 150)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'blood demon sword heal-to-energy verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('blood-demon-sword-probe-started', 'PASS', 'isolated Playwright TestClient')
            scenario().catchError(function (error) {
                fail(error)
            })
        }).catchError(function (error) {
            fail(error)
        })
    } catch (error) {
        fail(error)
    }
})()
