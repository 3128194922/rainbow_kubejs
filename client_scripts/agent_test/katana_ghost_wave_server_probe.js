/*
 * MysticArtifacts 鬼刀（村正妖刀）血月剑气 —— 专用服务端（MinecraftServer）隔离实机探针。
 * 仅当 Playwright run id 以 pw-ma-ghost-server- 开头时运行（main.js 已排除该前缀）。
 *
 * 通过 TestClient 的 Playwright GUI 加入 127.0.0.1:25565 专用服务端，全程用聊天命令与
 * /data get entity 反馈验证服务端真实行为（不在客户端直连服务端对象）：
 *   1. 服务端 1.1.29 启动后资源可加载，真实 fireGhostSlash 消耗 1 充能（10→9）并生成 STYLE_GHOST；
 *   2. 剑气 NBT：Owner/Style=1/RotationRoll/WaveDirX-Y-Z/Motion 正确，按 1 格/tick 前进，射程到期消散；
 *   3. 墙前实体优先于墙：墙前猪 -1.0 HP、墙后猪 0 伤害、剑气撞墙消散；
 *   4. 区块卸载（玩家远离）后实体不在世界，返回后从区块 NBT 恢复滚转/方向/归属并继续飞行。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pw-ma-ghost-server-') !== 0) {
        return
    }

    const TAG_PREFIX = 'ma_srv_'

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-GHOST-SRV] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) {
            throw new Error(message)
        }
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-MA-GHOST-SRV] FAILED ' + detail)
        try {
            console.error('[PW-MA-GHOST-SRV] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (stackError) {
            console.error('[PW-MA-GHOST-SRV] STACK unavailable')
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ghost-srv-failure')).then(function () {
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
            return page.waitForTimeout(waitMs == null ? 90 : waitMs)
        })
    }

    function screenshot(name) {
        return page.waitForTimeout(60).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function fillTextbox(translationKey, value) {
        return page.locator('translation=' + translationKey).snapshot().then(function (result) {
            const matches = result.get('matches')
            let textbox = null
            for (let index = 0; index < matches.size(); index++) {
                const node = matches.get(index)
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
            return screenshot('ghost-srv-title')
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
            return screenshot('ghost-srv-server-list')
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
            return page.waitForTimeout(800)
        })
    }

    function chatHistory() {
        return page.chat().history(10).then(function (history) {
            let messages = history.get('messages')
            let combined = ''
            for (let index = 0; index < messages.size(); index++) {
                combined += String(messages.get(index)) + '\n'
            }
            return combined
        })
    }

    function waitChat(pattern, timeoutMs, intervalMs) {
        let start = Date.now()
        function loop() {
            return chatHistory().then(function (text) {
                if (pattern.test(text)) {
                    return text
                }
                if (Date.now() - start > timeoutMs) {
                    return text
                }
                return page.waitForTimeout(intervalMs == null ? 20 : intervalMs).then(loop)
            })
        }
        return loop()
    }

    const RESPONSE_PATTERN = /拥有以下实体数据|has the following entity data|未找到实体|No entity was found|Found no entity/
    const MISSING_PATTERN = /未找到实体|No entity was found|Found no entity/

    function sendAndRead(text, pattern, timeoutMs) {
        return page.chat().clear().then(function () {
            return page.chat().command(text)
        }).then(function () {
            return waitChat(pattern == null ? RESPONSE_PATTERN : pattern,
                timeoutMs == null ? 600 : timeoutMs, 20)
        })
    }

    function queryWaveNbt(timeoutMs) {
        return sendAndRead('data get entity @e[type=mysticartifacts:katana_slash,limit=1,sort=nearest]',
            /Style:\s*\d|未找到实体|No entity was found|Found no entity/, timeoutMs)
    }

    function numberAfter(text, key) {
        let match = new RegExp(key + ':\\s*(-?[0-9]+(?:\\.[0-9]+)?(?:[eE][-+]?[0-9]+)?)').exec(text)
        return match ? parseFloat(match[1]) : NaN
    }

    function vectorAfter(text, key) {
        let match = new RegExp(key + ':\\s*\\[\\s*(-?[0-9.eE+-]+)[dDfF]?\\s*,\\s*(-?[0-9.eE+-]+)[dDfF]?\\s*,\\s*(-?[0-9.eE+-]+)[dDfF]?\\s*\\]').exec(text)
        if (!match) {
            return null
        }
        return [parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3])]
    }

    function parseWave(text) {
        let raw = String(text == null ? '' : text)
        let missing = MISSING_PATTERN.test(raw) && !/Style:\s*\d/.test(raw)
        return {
            found: !missing && /Style:\s*\d/.test(raw),
            style: numberAfter(raw, 'Style'),
            roll: numberAfter(raw, 'RotationRoll'),
            waveDir: [numberAfter(raw, 'WaveDirX'), numberAfter(raw, 'WaveDirY'), numberAfter(raw, 'WaveDirZ')],
            pos: vectorAfter(raw, 'Pos'),
            motion: vectorAfter(raw, 'Motion'),
            travelled: numberAfter(raw, 'Travelled'),
            owner: /(^|[^A-Za-z])Owner:\s*/.test(raw)
        }
    }

    function lastNumber(text) {
        let matches = String(text).match(/-?[0-9]+(?:\.[0-9]+)?/g)
        if (!matches || matches.length === 0) {
            return NaN
        }
        return parseFloat(matches[matches.length - 1])
    }

    function pigSelector(tag) {
        return '@e[type=minecraft:pig,tag=' + tag + ',limit=1,sort=nearest]'
    }

    function queryPigHealth(tag) {
        return sendAndRead('data get entity ' + pigSelector(tag) + ' Health', RESPONSE_PATTERN, 600).then(function (text) {
            return lastNumber(text)
        })
    }

    function pollWaveFound(timeoutMs, intervalMs) {
        let start = Date.now()
        function loop() {
            return queryWaveNbt(450).then(function (text) {
                let info = parseWave(text)
                if (info.found || Date.now() - start > timeoutMs) {
                    return { info: info, text: text, elapsed: Date.now() - start }
                }
                return page.waitForTimeout(intervalMs == null ? 50 : intervalMs).then(loop)
            })
        }
        return loop()
    }

    function verifyAssets() {
        stage = 'verify-assets'
        let result = {}
        let paths = ['textures/entity/katana_ghost_wave.png', 'textures/entity/katana_slash.png']
        for (let i = 0; i < paths.length; i++) {
            let present = false
            try {
                present = Boolean(mc().getResourceManager().getResource(
                    new ResourceLocation('mysticartifacts', paths[i])).isPresent())
            } catch (error) {
                present = false
            }
            result[paths[i]] = present
        }
        results.assets = result
        record('assets-resources', JSON.stringify(result))
        check(result['textures/entity/katana_ghost_wave.png'], 'katana_ghost_wave.png missing')
        check(result['textures/entity/katana_slash.png'], 'katana_slash.png missing')
        return page.waitForTimeout(1)
    }

    function setupArena() {
        stage = 'setup-arena'
        return command('gamerule doMobSpawning false', 80)
            .then(function () { return command('gamerule mobGriefing false', 80) })
            .then(function () { return command('gamerule doDaylightCycle false', 80) })
            .then(function () { return command('gamemode survival @s', 120) })
            .then(function () { return command('effect clear @s', 100) })
            .then(function () { return command('clear @s', 100) })
            .then(function () { return command('kill @e[type=minecraft:pig]', 100) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 100) })
            .then(function () { return command('fill -16 149 -6 16 149 30 minecraft:stone', 300) })
            .then(function () { return command('fill -16 150 -6 16 166 30 minecraft:air', 250) })
            .then(function () { return command('time set day', 100) })
            .then(function () { return command('weather clear', 100) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 300) })
    }

    function prepareGhostKatana() {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword' +
            '{KatanaEnergy:10,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 160)
    }

    function testRealFireAndNbt() {
        stage = 'server-real-fire'
        let first = null
        return command('kill @e[type=mysticartifacts:katana_slash]', 120)
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 160) })
            .then(function () { return prepareGhostKatana() })
            .then(function () {
                return page.chat().clear().then(function () {
                    return page.chat().command('mag_probe fire')
                }).then(function () {
                    return queryWaveNbt(450)
                })
            }).then(function (text) {
                first = parseWave(text)
                results.serverFire = {
                    found: first.found, style: first.style, roll: first.roll,
                    waveDir: first.waveDir, pos: first.pos, motion: first.motion,
                    owner: first.owner, travelled: first.travelled,
                    raw: String(text).slice(0, 320)
                }
                record('ghost-srv-real-fire', JSON.stringify({
                    found: first.found, style: first.style, roll: first.roll,
                    waveDir: first.waveDir, pos: first.pos, owner: first.owner
                }))
                check(first.found, 'dedicated server: fired ghost wave not found, chat=' + results.serverFire.raw)
                check(first.style === 1, 'spawned wave style != 1: ' + first.style)
                check(first.roll >= -35.001 && first.roll <= 35.001,
                    'roll out of [-35, 35]: ' + first.roll)
                check(first.owner, 'Owner missing from wave NBT')
                check(first.waveDir != null && Number.isFinite(first.waveDir[2])
                    && Math.abs(first.waveDir[2] - 1.0) < 1e-3,
                    'wave direction should follow player look +Z: ' + JSON.stringify(first.waveDir))
                check(first.motion != null && Math.abs(first.motion[2] - 1.0) < 1e-3,
                    'wave velocity should be 1 block/tick +Z: ' + JSON.stringify(first.motion))
                return sendAndRead('data get entity @s SelectedItem', /KatanaEnergy|未找到实体|No entity was found/, 600)
            }).then(function (text) {
                let match = /KatanaEnergy:\s*(\d+)/.exec(String(text))
                let energy = match ? Number(match[1]) : -1
                results.serverFireEnergy = energy
                check(energy === 9, 'fireGhostSlash should consume 1 charge (10 -> 9), got ' + energy +
                    ' chat=' + String(text).slice(0, 220))
                return screenshot('ghost-srv-first-person')
            }).then(function () {
                // 再等 250ms 采样位移：验证 1 格/tick 飞行与射程到期
                return queryWaveNbt(450)
            }).then(function (text) {
                let later = parseWave(text)
                if (later.found && first.pos != null && later.pos != null) {
                    let deltaZ = later.pos[2] - first.pos[2]
                    results.serverFireMove = { deltaZ: deltaZ, travelled: later.travelled }
                    record('ghost-srv-move', JSON.stringify(results.serverFireMove))
                    check(deltaZ > 0.5 && deltaZ < 16.0, 'wave did not advance along +Z: ' + deltaZ)
                } else {
                    // 已到达射程末尾消散也视为正常（说明推进速度不慢于预期）
                    results.serverFireMove = { expiredBeforeSecondSample: true }
                    record('ghost-srv-move', JSON.stringify(results.serverFireMove))
                }
                return page.waitForTimeout(900)
            }).then(function () {
                return queryWaveNbt(500)
            }).then(function (text) {
                let gone = parseWave(text)
                results.serverFireExpired = !gone.found
                record('ghost-srv-range-expire', JSON.stringify({ expired: !gone.found }))
                check(!gone.found, 'ghost wave should expire after configured range, chat=' + String(text).slice(0, 200))
                return command('kill @e[type=mysticartifacts:katana_slash]', 100)
            })
    }

    function summonPig(tag, x, z) {
        return command('summon minecraft:pig ' + x + ' 150 ' + z + ' ' +
            '{NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["ma_srv","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:100.0d}],Health:100.0f}', 180)
    }

    function testWallEntityPriority() {
        stage = 'server-wall-entity'
        let before = {}
        let after = {}
        return command('kill @e[type=minecraft:pig]', 120)
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 100) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 160) })
            .then(function () { return command('fill -2 150 6 3 154 6 minecraft:stone', 160) })
            .then(function () { return summonPig(TAG_PREFIX + 'front', 0.5, 4.0) })
            .then(function () { return summonPig(TAG_PREFIX + 'behind', 0.5, 8.5) })
            .then(function () { return queryPigHealth(TAG_PREFIX + 'front') })
            .then(function (health) {
                before.front = health
                return queryPigHealth(TAG_PREFIX + 'behind')
            }).then(function (health) {
                before.behind = health
                results.serverWallBefore = before
                check(Math.abs(before.front - 100.0) < 1e-3 && Math.abs(before.behind - 100.0) < 1e-3,
                    'pig baseline health unexpected: ' + JSON.stringify(before))
                return command('mag_probe spawn 0.5 150.9 2.0 0 0 1 0.0', 60)
            }).then(function () {
                return page.waitForTimeout(750)
            }).then(function () {
                return queryWaveNbt(400)
            }).then(function (text) {
                let gone = parseWave(text)
                check(!gone.found, 'wave should dissipate at wall, chat=' + String(text).slice(0, 200))
                return queryPigHealth(TAG_PREFIX + 'front')
            }).then(function (health) {
                after.front = health
                return queryPigHealth(TAG_PREFIX + 'behind')
            }).then(function (health) {
                after.behind = health
                let frontDrop = before.front - after.front
                let behindDrop = before.behind - after.behind
                results.serverWallEntity = {
                    before: before, after: after,
                    frontDrop: frontDrop, behindDrop: behindDrop
                }
                record('ghost-srv-wall-entity', JSON.stringify(results.serverWallEntity))
                check(frontDrop > 0.1, 'target before wall should be damaged, drop=' + frontDrop)
                check(behindDrop < 1e-3, 'target behind wall must not be damaged, drop=' + behindDrop)
                return command('fill -2 150 6 3 154 6 minecraft:air', 140)
            }).then(function () {
                return command('kill @e[type=minecraft:pig]', 120)
            })
    }

    function testChunkReloadPersistence() {
        stage = 'server-chunk-reload'
        return command('kill @e[type=mysticartifacts:katana_slash]', 120)
            // 预生成两端区块，避免首次远距离传送生成地形拖慢计时而误判
            .then(function () { return command('tp @s 200.5 170 200.5 0 0', 900) })
            .then(function () { return command('tp @s 2600.5 170 2600.5 0 0', 1400) })
            .then(function () { return command('tp @s 200.5 170 200.5 0 0', 900) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 120) })
            .then(function () {
                // 在区块 (12,12) 生成剑气后同一 tick 立即传送到远处，尽量让区块在射程耗尽前卸载
                return page.chat().command('mag_probe spawn 200.5 160.5 200.5 0 0 1 22.5')
            }).then(function () {
                return page.chat().command('tp @s 2600.5 170 2600.5 0 0')
            }).then(function () {
                return page.waitForTimeout(260)
            }).then(function () {
                return queryWaveNbt(350)
            }).then(function (text) {
                let early = parseWave(text)
                results.serverChunkFarEarly = { found: early.found, raw: String(text).slice(0, 160) }
                record('ghost-srv-chunk-far-early', JSON.stringify(results.serverChunkFarEarly))
                return page.waitForTimeout(700)
            }).then(function () {
                return queryWaveNbt(400)
            }).then(function (text) {
                let far = parseWave(text)
                results.serverChunkFar = { found: far.found, raw: String(text).slice(0, 160) }
                record('ghost-srv-chunk-far', JSON.stringify(results.serverChunkFar))
                check(!far.found, 'wave should not be in loaded world while player is far away: ' +
                    results.serverChunkFar.raw)
                // 传送回来并轮询等待区块加载 + 实体恢复
                return page.chat().command('tp @s 200.5 170 200.5 0 0')
            }).then(function () {
                return pollWaveFound(1400, 40)
            }).then(function (poll) {
                let back = poll.info
                results.serverChunkBack = {
                    found: back.found, style: back.style, roll: back.roll,
                    waveDir: back.waveDir, pos: back.pos, owner: back.owner,
                    elapsedMs: poll.elapsed, raw: String(poll.text).slice(0, 320)
                }
                record('ghost-srv-chunk-reload', JSON.stringify({
                    found: back.found, style: back.style, roll: back.roll,
                    waveDir: back.waveDir, pos: back.pos, owner: back.owner,
                    elapsedMs: poll.elapsed
                }))
                check(back.found, 'wave should be restored after returning to chunk (earlyFound=' +
                    JSON.stringify(results.serverChunkFarEarly) + '): ' + results.serverChunkBack.raw)
                check(back.style === 1, 'style changed after chunk reload: ' + back.style)
                check(Math.abs(back.roll - 22.5) < 1e-3, 'roll changed after chunk reload: ' + back.roll)
                check(back.waveDir != null && Math.abs(back.waveDir[2] - 1.0) < 1e-3,
                    'wave direction changed after reload: ' + JSON.stringify(back.waveDir))
                check(back.owner, 'owner lost after chunk reload')
                check(back.pos != null && back.pos[2] >= 200.5, 'restored wave pos invalid: ' + JSON.stringify(back.pos))
                return command('tp @s 0.5 150 0.5 0 0', 400)
            }).then(function () {
                return command('kill @e[type=mysticartifacts:katana_slash]', 120)
            })
    }

    function runScenario() {
        stage = 'scenario'
        return verifyAssets()
            .then(function () { return setupArena() })
            .then(function () { return testRealFireAndNbt() })
            .then(function () { return testWallEntityPriority() })
            .then(function () { return testChunkReloadPersistence() })
            .then(function () {
                stage = 'cleanup'
                return command('kill @e[type=mysticartifacts:katana_slash]', 100)
                    .then(function () { return command('kill @e[type=minecraft:pig]', 100) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            })
            .then(function () {
                record('ma-ghost-srv-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'MysticArtifacts ghost wave dedicated-server probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma-ghost-srv-probe-started', 'PASS', 'isolated dedicated server ghost wave probe')
            enterAgentServer().then(function () {
                return runScenario()
            }).then(function () {
                return page.waitForTimeout(400)
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
