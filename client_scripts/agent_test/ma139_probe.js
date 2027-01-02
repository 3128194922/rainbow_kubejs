/*
 * MysticArtifacts 1.1.39 验收探针：
 * 剑气方块阻挡改为前方核心判定后，俯射地面目标、3 格高室内水平发射均能正常飞行并造成伤害；
 * 同时保留水平远距离命中（20 格）回归检查。
 * runId 前缀：pwsp-ma-port-m139-（mysticartifacts_port_probe.js 已跳过该前缀）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-m139-') !== 0) {
        return
    }

    const TAG_ALL = 'ma139'
    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-139] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-139] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma139-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 120 : waitMs)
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

    function serverLevel() {
        return server().overworld()
    }

    function round2(v) {
        return Math.round(Number(v) * 100) / 100
    }

    function findTagged(tag) {
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity.isAlive() && entity.getTags().contains(tag)) {
                    return entity
                }
            } catch (err) {
            }
        }
        return null
    }

    function findWaves() {
        let waves = []
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity.isAlive()
                    && String(entity.getClass().getName()).indexOf('KatanaSlashEntity') >= 0
                    && Number(entity.getStyle()) === 1) {
                    waves.push(entity)
                }
            } catch (err) {
            }
        }
        return waves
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

    function setupArena() {
        stage = 'setup-arena'
        return command('gamerule doDaylightCycle false', 60)
            .then(function () { return command('gamerule doWeatherCycle false', 60) })
            .then(function () { return command('gamerule doMobSpawning false', 60) })
            .then(function () { return command('gamerule mobGriefing false', 60) })
            .then(function () { return command('gamemode survival @s', 100) })
            .then(function () { return command('effect clear @s', 80) })
            .then(function () { return command('clear @s', 80) })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 100) })
            .then(function () { return command('fill -6 148 -4 7 148 40 minecraft:stone', 200) })
            .then(function () { return command('fill -6 149 -4 7 149 40 minecraft:stone', 200) })
            .then(function () { return command('fill -6 150 -4 7 165 40 minecraft:air', 250) })
            .then(function () { return command('time set day', 80) })
            .then(function () { return command('weather clear', 80) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
    }

    function summonPig(tag, z) {
        let nbt = '{Silent:1b,NoAI:1b,PersistenceRequired:1b,Invulnerable:0b,' +
            'Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},' +
            '{Name:"minecraft:generic.movement_speed",Base:0.0d},' +
            '{Name:"minecraft:generic.knockback_resistance",Base:1.0d}],Health:10000.0f}'
        return command('summon minecraft:pig 0.5 150 ' + z + ' ' + nbt, 160)
    }

    function equipKatana() {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:999999999L} 1', 120)
            .then(function () {
                return command('item replace entity @s weapon.offhand with minecraft:air 1', 60)
            })
    }

    function setLookPitch(pitch) {
        // 服务端命令直接同步 ServerPlayer 旋转，确保 mag_probe fire 使用真实俯仰角
        return command('tp @s 0.5 150 0.5 0 ' + (Math.round(pitch * 100) / 100), 140)
    }

    function sampleWave(origin) {
        let waves = findWaves()
        if (waves.length === 0) {
            return null
        }
        let wave = waves[0]
        let x = Number(wave.getX())
        let y = Number(wave.getY())
        let z = Number(wave.getZ())
        let dist = 0.0
        if (origin != null) {
            let dx = x - origin.x
            let dy = y - origin.y
            let dz = z - origin.z
            dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        }
        let dirY = 0.0
        let dirZ = 0.0
        try {
            dirY = Number(wave.getWaveDirectionY())
            dirZ = Number(wave.getWaveDirectionZ())
        } catch (err) {
        }
        let reachX = x - 0.5
        let reachY = y - 151.62
        let reachZ = z - 0.5
        let reach = Math.sqrt(reachX * reachX + reachY * reachY + reachZ * reachZ)
        return { x: x, y: y, z: z, dist: dist, reach: reach, dirY: dirY, dirZ: dirZ }
    }

    function shootTrial(label, pigZ, pitch) {
        let tag = label
        let state = { label: label, pigZ: pigZ, expectedPitch: round2(pitch), maxTravel: 0.0, maxReach: 0.0, waveSeen: 0, samples: [] }
        return command('kill @e[tag=' + TAG_ALL + ']', 80)
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 80) })
            .then(function () { return equipKatana() })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 120) })
            .then(function () { return setLookPitch(pitch) })
            .then(function () { return summonPig(tag, pigZ) })
            .then(function () { return page.waitForTimeout(420) })
            .then(function () {
                return command('mag_probe fire', 45)
            })
            .then(function () {
                let origin = null
                let delays = [45, 55, 60, 70, 80, 100, 120, 160]
                let chain = page.waitForTimeout(1)
                for (let i = 0; i < delays.length; i++) {
                    (function (idx, delay) {
                        chain = chain.then(function () { return page.waitForTimeout(delay) }).then(function () {
                            let snap = sampleWave(origin)
                            if (snap == null) {
                                return
                            }
                            if (origin == null) {
                                origin = { x: snap.x, y: snap.y, z: snap.z }
                                state.waveDirY = round2(snap.dirY)
                                state.waveDirZ = round2(snap.dirZ)
                            }
                            state.waveSeen++
                            if (snap.dist > state.maxTravel) {
                                state.maxTravel = snap.dist
                            }
                            if (snap.reach > state.maxReach) {
                                state.maxReach = snap.reach
                            }
                            state.samples.push({
                                t: idx,
                                x: round2(snap.x), y: round2(snap.y), z: round2(snap.z),
                                dist: round2(snap.dist)
                            })
                        })
                    })(i, delays[i])
                }
                return chain
            })
            .then(function () { return page.waitForTimeout(240) })
            .then(function () {
                let pig = findTagged(tag)
                check(pig != null, label + ': target pig missing')
                state.drop = round2(10000.0 - Number(pig.getHealth()))
                state.maxTravel = round2(state.maxTravel)
                state.maxReach = round2(state.maxReach)
                return state
            })
    }

    function runScenario() {
        let trials = []
        return setupArena()
            // A. 水平远距离（20 格）基线回归
            .then(function () {
                stage = 'horizontal-20'
                return shootTrial('horiz20', 20.0, 0.0)
            })
            .then(function (r) {
                trials.push({ group: 'horizontal-20', value: r })
                check(r.drop > 0.5, 'horizontal 20-block shot did not damage target: ' + JSON.stringify(r))
                check(Math.abs(Number(r.waveDirY)) < 0.02, 'horizontal shot direction not level: ' + JSON.stringify(r))
                record('horizontal-20', JSON.stringify(r))
                return shootTrial('horiz20b', 20.0, 0.0)
            })
            .then(function (r) {
                trials.push({ group: 'horizontal-20', value: r })
                check(r.drop > 0.5, 'horizontal 20-block shot (2) did not damage target: ' + JSON.stringify(r))
                return shootTrial('horiz20c', 20.0, 0.0)
            })
            .then(function (r) {
                trials.push({ group: 'horizontal-20', value: r })
                check(r.drop > 0.5, 'horizontal 20-block shot (3) did not damage target: ' + JSON.stringify(r))
                record('horizontal-20-rest', JSON.stringify(r))
                return null
            })
            // B. 俯射地面近目标 z=3（pitch≈25°）
            .then(function () {
                stage = 'downward-near'
                return shootTrial('down3', 3.0, 25.07)
            })
            .then(function (r) {
                trials.push({ group: 'downward-near', value: r })
                check(r.waveSeen > 0, 'downward-near wave never observed: ' + JSON.stringify(r))
                check(Number(r.waveDirY) < -0.25, 'downward-near wave direction not downward: ' + JSON.stringify(r))
                check(r.maxReach >= 2.3, 'downward-near wave vanished before reaching target distance: ' + JSON.stringify(r))
                check(r.drop > 0.5, 'downward-near target not damaged: ' + JSON.stringify(r))
                record('downward-near-1', JSON.stringify(r))
                return shootTrial('down3b', 3.0, 25.07)
            })
            .then(function (r) {
                trials.push({ group: 'downward-near', value: r })
                check(r.maxReach >= 2.3 && r.drop > 0.5, 'downward-near wave 2 failed: ' + JSON.stringify(r))
                record('downward-near-2', JSON.stringify(r))
                return shootTrial('down3c', 3.0, 25.07)
            })
            .then(function (r) {
                trials.push({ group: 'downward-near', value: r })
                check(r.maxReach >= 2.3 && r.drop > 0.5, 'downward-near wave 3 failed: ' + JSON.stringify(r))
                record('downward-near-3', JSON.stringify(r))
                return shootTrial('down3d', 3.0, 25.07)
            })
            .then(function (r) {
                trials.push({ group: 'downward-near', value: r })
                check(r.maxReach >= 2.3 && r.drop > 0.5, 'downward-near wave 4 failed: ' + JSON.stringify(r))
                record('downward-near-4', JSON.stringify(r))
                return null
            })
            // C. 俯射地面远目标 z=8（pitch≈8.9°）：旧实现月牙下尖约 0.3~1.3 格即扫地消散
            .then(function () {
                stage = 'downward-far'
                return shootTrial('down8', 8.0, 8.87)
            })
            .then(function (r) {
                trials.push({ group: 'downward-far', value: r })
                check(r.waveSeen > 0, 'downward-far wave never observed: ' + JSON.stringify(r))
                check(Number(r.waveDirY) < -0.1, 'downward-far wave direction not downward: ' + JSON.stringify(r))
                check(r.maxReach >= 6.0, 'downward-far wave vanished before flying: ' + JSON.stringify(r))
                check(r.drop > 0.5, 'downward-far target not damaged: ' + JSON.stringify(r))
                record('downward-far-1', JSON.stringify(r))
                return shootTrial('down8b', 8.0, 8.87)
            })
            .then(function (r) {
                trials.push({ group: 'downward-far', value: r })
                check(r.maxReach >= 6.0 && r.drop > 0.5, 'downward-far wave 2 failed: ' + JSON.stringify(r))
                record('downward-far-2', JSON.stringify(r))
                return shootTrial('down8c', 8.0, 8.87)
            })
            .then(function (r) {
                trials.push({ group: 'downward-far', value: r })
                check(r.maxReach >= 6.0 && r.drop > 0.5, 'downward-far wave 3 failed: ' + JSON.stringify(r))
                record('downward-far-3', JSON.stringify(r))
                return shootTrial('down8d', 8.0, 8.87)
            })
            .then(function (r) {
                trials.push({ group: 'downward-far', value: r })
                check(r.maxReach >= 6.0 && r.drop > 0.5, 'downward-far wave 4 failed: ' + JSON.stringify(r))
                record('downward-far-4', JSON.stringify(r))
                return shootTrial('down8e', 8.0, 8.87)
            })
            .then(function (r) {
                trials.push({ group: 'downward-far', value: r })
                check(r.maxReach >= 6.0 && r.drop > 0.5, 'downward-far wave 5 failed: ' + JSON.stringify(r))
                record('downward-far-5', JSON.stringify(r))
                return null
            })
            // D. 3 格高天花板室内水平发射：旧实现 roll=0 月牙上尖嵌入天花板，生成即淡出
            .then(function () {
                stage = 'low-ceiling-setup'
                return command('fill -5 153 -1 6 153 14 minecraft:stone', 160)
            })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 140) })
            .then(function () {
                stage = 'low-ceiling'
                let chain = page.waitForTimeout(120)
                let index = 0
                for (let i = 0; i < 8; i++) {
                    (function (idx) {
                        chain = chain.then(function () {
                            return shootTrial('ceil' + idx, 4.0, 0.0)
                        }).then(function (r) {
                            trials.push({ group: 'low-ceiling', value: r })
                            check(r.waveSeen > 0, 'low-ceiling wave ' + idx + ' never observed: ' + JSON.stringify(r))
                            check(Math.abs(Number(r.waveDirY)) < 0.02, 'low-ceiling wave ' + idx + ' direction not level: ' + JSON.stringify(r))
                            check(r.maxTravel >= 2.0, 'low-ceiling wave ' + idx + ' did not fly: ' + JSON.stringify(r))
                            check(r.drop > 0.5, 'low-ceiling wave ' + idx + ' did not damage target: ' + JSON.stringify(r))
                            record('low-ceiling-' + idx, JSON.stringify(r))
                        })
                    })(i)
                }
                return chain
            })
            .then(function () {
                return command('fill -5 153 -1 6 153 14 minecraft:air', 140)
            })
            .then(function () {
                stage = 'cleanup'
                return command('kill @e[tag=' + TAG_ALL + ']', 80)
                    .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 80) })
                    .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 80) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 120) })
            })
            .then(function () {
                results.trials = trials
                record('ma139-summary', JSON.stringify({
                    horizontal: trials.filter(function (t) { return t.group === 'horizontal-20' }).length,
                    downwardNear: trials.filter(function (t) { return t.group === 'downward-near' }).length,
                    downwardFar: trials.filter(function (t) { return t.group === 'downward-far' }).length,
                    lowCeiling: trials.filter(function (t) { return t.group === 'low-ceiling' }).length
                }))
                PlaywrightTest.finish('PASS', 'katana core block collision probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma139-probe-started', 'PASS', 'isolated 1.1.39 katana core block probe')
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
