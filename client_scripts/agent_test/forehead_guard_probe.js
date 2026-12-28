/*
 * 护额（rainbow:forehead_guard）被动闪避转化比例 live probe.
 * 仅当 Playwright run id 以 pwsp-forehead-guard- 开头时运行。
 * 验证：每 1% 移速加成 → 1% 被动闪避，正向最多 +50%。
 *   - 移速 0.13（130%）→ 闪避 +0.3（30%）
 *   - 移速 0.18（180%）→ 闪避 +0.5（50% 封顶）
 *   - 移速 0.08（80%）→ 闪避 -0.2（-20%）
 *   - 卸下护额后闪避修饰符移除
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const fgRunId = String(PlaywrightTest.runId())
    if (fgRunId.indexOf('pwsp-forehead-guard-') !== 0) {
        return
    }

    const FG_SPEED_ATTR = 'minecraft:generic.movement_speed'
    const FG_DODGE_ATTR = 'attributeslib:dodge_chance'
    const FG_SPEED_UUID_PLUS = '11111111-2222-3333-4444-555555555551'
    const FG_SPEED_UUID_MINUS = '11111111-2222-3333-4444-555555555552'
    const FG_BASE_SPEED = 0.1

    let fgPage = null
    let fgStage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-HEADBAND] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + fgRunId + '.png'
    }

    function fail(error) {
        let detail = fgStage + ': ' + String(error)
        console.error('[PW-HEADBAND] FAILED ' + detail)
        if (fgPage === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        fgPage.screenshot().capture(screenshotPath('forehead-guard-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return fgPage.chat().command(text).then(function () {
            return fgPage.waitForTimeout(waitMs == null ? 250 : waitMs)
        })
    }

    function queryAttributeFloat(attributeId, attempts) {
        return fgPage.chat().clear().then(function () {
            return command('attribute @s ' + attributeId + ' get', 350)
        }).then(function () {
            return fgPage.chat().history(8)
        }).then(function (history) {
            let fgHistoryMessages = history.get('messages')
            let fgCombined = ''
            for (let fgIndex = 0; fgIndex < fgHistoryMessages.size(); fgIndex++) {
                fgCombined += String(fgHistoryMessages.get(fgIndex)) + '\n'
            }
            let fgMatches = fgCombined.match(/-?[0-9]+(?:\.[0-9]+)?/g)
            if (fgMatches == null || fgMatches.length === 0) {
                if (attempts != null && attempts > 1) return queryAttributeFloat(attributeId, attempts - 1)
                throw new Error('attribute value missing from chat: ' + fgCombined)
            }
            return parseFloat(fgMatches[fgMatches.length - 1])
        })
    }

    // DevWorld 可能残留死亡界面（Pitfalls #184）：点击世界后先轮询 GUI，命中 DeathScreen 则重生。
    function settleInitialScreen(attempts) {
        return fgPage.waitForTimeout(1000).then(function () {
            return fgPage.gui().snapshot()
        }).then(function (fgGui) {
            let fgType = String(fgGui.get('type'))
            if (fgType === 'DeathScreen') {
                return fgPage.waitForTimeout(1500).then(function () {
                    return fgPage.locator('translation=deathScreen.respawn').click()
                }).then(function () {
                    return fgPage.waitForTimeout(1500)
                })
            }
            if (fgType === '' || fgType === 'LevelLoadingScreen' || fgType === 'ReceivingLevelScreen') {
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
        return fgPage.gui().waitFor('TitleScreen', 180000).then(function () {
            return fgPage.waitForTimeout(3000)
        }).then(function () {
            fgStage = 'open-singleplayer'
            return fgPage.locator('translation=menu.singleplayer').click()
        }).then(function () {
            return fgPage.gui().waitFor('SelectWorldScreen', 30000)
        }).then(function () {
            fgStage = 'select-agent-world'
            return fgPage.locator('world=' + worldName).waitForVisible(30000)
        }).then(function () {
            return fgPage.locator('world=' + worldName).click()
        }).then(function () {
            return fgPage.locator('translation=selectWorld.select').click()
        }).then(function () {
            return settleInitialScreen(20)
        }).then(function () {
            return fgPage.status().ready(300000)
        }).then(function () {
            return fgPage.waitForTimeout(2500)
        })
    }

    function runScenario() {
        let fgSummary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            fgStage = 'prepare'
            return command('gamerule sendCommandFeedback true')
        }).then(function () {
            return command('gamemode survival @s')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            return command('effect give @s minecraft:instant_health 1 9', 400)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_PLUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_MINUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' base set ' + FG_BASE_SPEED)
        }).then(function () {
            return command('curios set charm @s 1')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            fgStage = 'equip-forehead-guard'
            return command('curios replace charm 0 @s with rainbow:forehead_guard', 700)
        }).then(function () {
            fgStage = 'positive-speed'
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier add ' + FG_SPEED_UUID_PLUS +
                ' forehead_guard_probe_plus 0.03 add', 600)
        }).then(function () {
            return fgPage.waitForTimeout(800)
        }).then(function () {
            return queryAttributeFloat(FG_SPEED_ATTR, 4)
        }).then(function (fgSpeed) {
            fgSummary.positiveSpeed = fgSpeed
            return queryAttributeFloat(FG_DODGE_ATTR, 4)
        }).then(function (fgDodge) {
            fgSummary.positiveDodge = fgDodge
            let fgExpected = Math.round((fgSummary.positiveSpeed / FG_BASE_SPEED - 1) * 10000) / 10000
            record('positive-speed', JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgSummary.positiveSpeed - 0.13) < 0.005,
                '移速加成未生效: ' + JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgDodge - fgExpected) < 0.011,
                '1% 移速应 +1% 闪避，期望 ' + fgExpected + ' 实际 ' + fgDodge + ': ' + JSON.stringify(fgSummary))
            return null
        }).then(function () {
            fgStage = 'capped-speed'
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_PLUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier add ' + FG_SPEED_UUID_PLUS +
                ' forehead_guard_probe_cap 0.08 add', 600)
        }).then(function () {
            return fgPage.waitForTimeout(800)
        }).then(function () {
            return queryAttributeFloat(FG_SPEED_ATTR, 4)
        }).then(function (fgSpeed) {
            fgSummary.cappedSpeed = fgSpeed
            return queryAttributeFloat(FG_DODGE_ATTR, 4)
        }).then(function (fgDodge) {
            fgSummary.cappedDodge = fgDodge
            record('capped-speed', JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgSummary.cappedSpeed - 0.18) < 0.005,
                '封顶测试移速加成未生效: ' + JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgDodge - 0.5) < 0.011,
                '移速 180% 时闪避应封顶 +50%，实际 ' + fgDodge + ': ' + JSON.stringify(fgSummary))
            return null
        }).then(function () {
            fgStage = 'negative-speed'
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_PLUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier add ' + FG_SPEED_UUID_MINUS +
                ' forehead_guard_probe_minus -0.02 add', 600)
        }).then(function () {
            // attributeslib:dodge_chance 为 RangedAttribute，min=0 会把纯负值钳到 0；
            // 先加 0.5 基础闪避，才能观察移速低于 100% 时的 -20% 减益。
            return command('attribute @s ' + FG_DODGE_ATTR + ' base set 0.5', 400)
        }).then(function () {
            return fgPage.waitForTimeout(800)
        }).then(function () {
            return queryAttributeFloat(FG_SPEED_ATTR, 4)
        }).then(function (fgSpeed) {
            fgSummary.negativeSpeed = fgSpeed
            return queryAttributeFloat(FG_DODGE_ATTR, 4)
        }).then(function (fgDodge) {
            fgSummary.negativeDodge = fgDodge
            let fgExpected = Math.round((0.5 + (fgSummary.negativeSpeed / FG_BASE_SPEED - 1)) * 10000) / 10000
            record('negative-speed', JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgSummary.negativeSpeed - 0.08) < 0.005,
                '减移速加成未生效: ' + JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgDodge - fgExpected) < 0.011,
                '移速低于 100% 应同比例减闪避，期望 ' + fgExpected + ' 实际 ' + fgDodge + ': ' + JSON.stringify(fgSummary))
            return null
        }).then(function () {
            fgStage = 'unequip'
            return command('attribute @s ' + FG_DODGE_ATTR + ' base set 0', 400)
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air', 600)
        }).then(function () {
            return fgPage.waitForTimeout(600)
        }).then(function () {
            return queryAttributeFloat(FG_DODGE_ATTR, 4)
        }).then(function (fgDodge) {
            fgSummary.afterUnequipDodge = fgDodge
            record('unequip', JSON.stringify(fgSummary))
            assertProbe(Math.abs(fgDodge) < 0.001,
                '卸下护额后闪避修饰符应移除: ' + JSON.stringify(fgSummary))
            return fgPage.screenshot().capture(screenshotPath('forehead-guard'))
        }).then(function () {
            record('screenshot:forehead-guard', screenshotPath('forehead-guard'))
            fgStage = 'cleanup'
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_PLUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' modifier remove ' + FG_SPEED_UUID_MINUS)
        }).then(function () {
            return command('attribute @s ' + FG_SPEED_ATTR + ' base set ' + FG_BASE_SPEED)
        }).then(function () {
            return command('attribute @s ' + FG_DODGE_ATTR + ' base set 0')
        }).then(function () {
            return command('curios replace charm 0 @s with minecraft:air')
        }).then(function () {
            return command('effect clear @s')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'forehead guard 1% speed -> 1% dodge verified: ' + JSON.stringify(fgSummary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            fgPage = Playwright.client().page()
            PlaywrightTest.record('forehead-guard-probe-started', 'PASS', 'isolated Playwright TestClient')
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
