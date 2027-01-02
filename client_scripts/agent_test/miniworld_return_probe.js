/*
 * 小宇宙（rainbow:mini_world）往返位置探针。
 * 仅当 Playwright run id 以 pwsp-miniworld-return- 开头时运行（前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 主世界已知位置/朝向右键小宇宙后进入个人维度 miniworld:personal；
 *   2. 个人维度内再次右键后返回主世界，坐标与朝向和进入前完全一致（不得被个人地块边界钳制）；
 *   3. 在第二个主世界位置重复往返，返回点按最近一次进入位置刷新；
 *   4. 返回后 persistentData 中小宇宙返回点被清除。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-miniworld-return-') !== 0) {
        return
    }

    const ITEM_ID = 'rainbow:mini_world'
    const PERSONAL_DIMENSION = 'miniworld:personal'
    const OVERWORLD_DIMENSION = 'minecraft:overworld'
    const WORLD_POSITION_TOLERANCE = 0.01
    const ROTATION_TOLERANCE = 0.05

    let page = null
    let stage = 'startup'

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-MINIWORLD-RETURN] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MINIWORLD-RETURN] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('miniworld-return-failure')).then(function () {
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

    function dimensionId(player) {
        let level = player.level
        if (level == null) return ''
        let dimension = level.dimension
        if (dimension != null && typeof dimension.location === 'function') {
            return String(dimension.location())
        }
        let value = String(dimension)
        let separator = value.lastIndexOf(' / ')
        if (value.indexOf('ResourceKey[') === 0 && separator >= 0) {
            value = value.substring(separator + 3)
            if (value.endsWith(']')) value = value.substring(0, value.length - 1)
        }
        return value
    }

    function readState() {
        let player = serverPlayer()
        let state = {
            dimension: dimensionId(player),
            x: Number(player.getX()),
            y: Number(player.getY()),
            z: Number(player.getZ()),
            yaw: Number(player.getYaw()),
            pitch: Number(player.getPitch()),
            returnValid: false
        }
        try {
            state.returnValid = Boolean(player.getPersistentData().getBoolean('MiniWorldReturnValid'))
        } catch (error) {
            state.returnValid = false
        }
        return state
    }

    function samePose(expected, actual) {
        return Math.abs(expected.x - actual.x) <= WORLD_POSITION_TOLERANCE
            && Math.abs(expected.y - actual.y) <= WORLD_POSITION_TOLERANCE
            && Math.abs(expected.z - actual.z) <= WORLD_POSITION_TOLERANCE
            && Math.abs(expected.yaw - actual.yaw) <= ROTATION_TOLERANCE
            && Math.abs(expected.pitch - actual.pitch) <= ROTATION_TOLERANCE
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

    function useMiniWorld() {
        return page.input().hold('use', 120)
    }

    function prepareOverworldPose(x, y, z, yaw, pitch) {
        return command('tp @s ' + x + ' ' + y + ' ' + z + ' ' + yaw + ' ' + pitch, 700).then(function () {
            let dimension = dimensionId(serverPlayer())
            assertProbe(dimension === OVERWORLD_DIMENSION,
                'expected overworld after setup teleport, got ' + dimension)
        })
    }

    function runRoundTrip(label, x, y, z, yaw, pitch, summary) {
        stage = label + '-prepare'
        return prepareOverworldPose(x, y, z, yaw, pitch).then(function () {
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.waitForTimeout(350)
        }).then(function () {
            let before = readState()
            assertProbe(before.dimension === OVERWORLD_DIMENSION,
                label + ' should start in overworld: ' + JSON.stringify(before))
            summary[label + '-before'] = before
            record(label + '-before', JSON.stringify(before))
            stage = label + '-enter'
            return useMiniWorld()
        }).then(function () {
            return page.waitForTimeout(900)
        }).then(function () {
            let inside = readState()
            summary[label + '-inside'] = inside
            record(label + '-inside', JSON.stringify(inside))
            assertProbe(inside.dimension === PERSONAL_DIMENSION,
                label + ' should enter personal dimension: ' + JSON.stringify(inside))
            assertProbe(inside.returnValid === true,
                label + ' should save return point in persistentData: ' + JSON.stringify(inside))
            stage = label + '-cooldown'
            return page.waitForTimeout(1300)
        }).then(function () {
            stage = label + '-return'
            return useMiniWorld()
        }).then(function () {
            return page.waitForTimeout(1100)
        }).then(function () {
            let after = readState()
            summary[label + '-after'] = after
            record(label + '-after', JSON.stringify(after))
            let before = summary[label + '-before']
            assertProbe(after.dimension === OVERWORLD_DIMENSION,
                label + ' should return to overworld: ' + JSON.stringify(after))
            assertProbe(samePose(before, after),
                label + ' returned pose must match pre-entry pose: before=' + JSON.stringify(before)
                    + ' after=' + JSON.stringify(after))
            assertProbe(after.returnValid === false,
                label + ' should clear return point after returning: ' + JSON.stringify(after))
        })
    }

    function runScenario() {
        let summary = {}
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            stage = 'prepare-world'
            return command('gamemode creative @s', 300)
        }).then(function () {
            return command('effect clear @s', 300)
        }).then(function () {
            return command('gamerule sendCommandFeedback false', 300)
        }).then(function () {
            // 若测试存档上次停留在个人维度，先通过官方命令回到主世界。
            if (readState().dimension === PERSONAL_DIMENSION) {
                return command('miniworld return', 900)
            }
            return null
        }).then(function () {
            // 在空地上搭建 9x9 石台，保证两次往返测试的站立位置与朝向稳定不漂移。
            return command('tp @s 321.5 120.0 -432.5 0.0 0.0', 700)
        }).then(function () {
            return command('fill 318 119 -436 326 119 -428 minecraft:stone', 400)
        }).then(function () {
            return command('item replace entity @s hotbar.0 with ' + ITEM_ID + ' 1', 400)
        }).then(function () {
            return command('item replace entity @s hotbar.1 with minecraft:air', 250)
        }).then(function () {
            return page.inventory().selectHotbar(0)
        }).then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            return runRoundTrip('trip1', 321.5, 120.0, -432.5, 35.0, -10.0, summary)
        }).then(function () {
            return runRoundTrip('trip2', 322.25, 120.0, -430.75, -120.0, 20.0, summary)
        }).then(function () {
            stage = 'screenshot'
            return page.screenshot().capture(screenshotPath('miniworld-return'))
        }).then(function () {
            record('screenshot:miniworld-return', screenshotPath('miniworld-return'))
            stage = 'cleanup'
            return command('item replace entity @s hotbar.0 with minecraft:air', 300)
        }).then(function () {
            return command('kubejs errors', 400)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'miniworld return pose verified: ' + JSON.stringify(summary))
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('miniworld-return-probe-started', 'PASS', 'isolated Playwright TestClient')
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
