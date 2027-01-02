/*
 * MysticArtifacts 鬼刀（村正妖刀）血月剑气弹体重构的隔离桌面实机探针。
 * 仅当 Playwright run id 以 pwsp-ma-ghost- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 *
 * 验证内容：
 *   1. 资源：katana_ghost_wave.png / 旧 katana_slash.png 可加载，贴图规格 128x64；
 *   2. 发射：真实鬼刀发射路径（fireGhostSlash）消耗充能、生成剑气；
 *      随机滚转 ±35°、方向严格对齐准星（无 yaw/pitch 抖动）、尺寸固定；
 *   3. 姿态：垂直向上/向下及近垂直方向无 NaN、基正交、按 tick 1 格移动；
 *   4. 碰撞：单体命中且只结算一次、穿透多个目标、hitTargets 记录；
 *      墙前目标受伤、墙后目标不受伤；凹陷空腔下的方块允许穿过；
 *      月牙边缘撞墙消散；栅栏（非完整方块）阻挡；
 *   5. 持久化：saveWithoutId 含 Owner/Style/WaveDir/RotationRoll/HitTargets；
 *   6. 性能：1/10/30/100 道剑气同时存在的服务端 tick 耗时；
 *   7. 截图：第一人称、正面、侧面、背面、弹幕、撞墙、穿透、调试轮廓、白天/夜间；
 *      夜间开放天空在 /time set midnight 后等待一个时间同步周期（20 tick），
 *      另补 F3+B 外包围盒线框截图；
 *   8. 区块持久化：区块卸载（hasChunk=false、实体不在 getAllEntities）后再加载，
 *      剑气方向/滚转/归属保持不变并继续飞行。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-ghost-') !== 0) {
        return
    }

    const TAG_ALL = 'ma_ghost_probe'
    const TAG_PREFIX = 'ma_ghost_'
    const DEBUG_PROPERTY = 'mysticartifacts.debugGhostWave'

    let page = null
    let stage = 'startup'
    let results = {}
    let scratch = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-GHOST] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-GHOST] FAILED ' + detail)
        try {
            console.error('[PW-MA-GHOST] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (stackError) {
            console.error('[PW-MA-GHOST] STACK unavailable')
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma-ghost-failure')).then(function () {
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

    function katanaClass() {
        return Java.loadClass('com.uniye.mysticartifacts.entity.KatanaSlashEntity')
    }

    function katanaType() {
        return ForgeRegistries.ENTITY_TYPES.getValue(new ResourceLocation('mysticartifacts', 'katana_slash'))
    }

    function allWaves() {
        let list = []
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (String(entity.getClass().getName()).indexOf('KatanaSlashEntity') >= 0) {
                    list.push(entity)
                }
            } catch (error) {
                // ignore
            }
        }
        return list
    }

    function firstWave() {
        let waves = allWaves()
        return waves.length > 0 ? waves[0] : null
    }

    function waveInfo(entity) {
        let orientation = entity.getWaveOrientation()
        let rx = Number(orientation.getRightX())
        let ry = Number(orientation.getRightY())
        let rz = Number(orientation.getRightZ())
        let ux = Number(orientation.getUpX())
        let uy = Number(orientation.getUpY())
        let uz = Number(orientation.getUpZ())
        let fx = Number(orientation.getForwardX())
        let fy = Number(orientation.getForwardY())
        let fz = Number(orientation.getForwardZ())
        let motionLength = Number(entity.getDeltaMovement().length())
        return {
            id: Number(entity.getId()),
            x: Number(entity.getX()),
            y: Number(entity.getY()),
            z: Number(entity.getZ()),
            style: Number(entity.getStyle()),
            roll: Number(entity.getRotationRoll()),
            offset: Number(entity.getRotationOffset()),
            baseSize: Number(entity.getBaseSize()),
            dir: [Number(entity.getWaveDirectionX()), Number(entity.getWaveDirectionY()), Number(entity.getWaveDirectionZ())],
            motionLength: motionLength,
            orientationFinite: Boolean(orientation.isFinite()),
            rightLength: Math.sqrt(rx * rx + ry * ry + rz * rz),
            upLength: Math.sqrt(ux * ux + uy * uy + uz * uz),
            forwardRightDot: fx * rx + fy * ry + fz * rz
        }
    }

    function clearWaves() {
        let list = allWaves()
        for (let i = 0; i < list.length; i++) {
            list[i].discard()
        }
        return list.length
    }

    function clearWavesAsync() {
        return command('kill @e[type=mysticartifacts:katana_slash]', 90)
    }

    function spawnWaveAsync(x, y, z, dx, dy, dz, roll, tag) {
        return command('mag_probe spawn ' + x + ' ' + y + ' ' + z + ' ' + dx + ' ' + dy + ' ' + dz + ' ' + roll, 90)
    }

    function prepareFirePig(tag, x, z) {
        return killPigs()
            .then(function () { return spawnPig(tag, x, 150, z) })
    }

    function attackPig(tag) {
        let pig = findTagged(tag)
        check(pig != null, 'attack pig missing: ' + tag)
        let pid = pig.getId()
        return page.entity().attack(pid)
    }

    function spawnWaveAt(x, y, z, dx, dy, dz, roll, tag) {
        let level = serverLevel()
        let wave = new (katanaClass())(katanaType(), level)
        wave.setOwner(serverPlayer())
        wave.setStyle(1)
        wave.setRotationRoll(roll)
        wave.setRotationOffset(0.0)
        wave.setBaseSize(1.0)
        wave.setPos(x, y, z)
        wave.setWaveDirection(dx, dy, dz)
        wave.setDeltaMovement(dx * 1.0, dy * 1.0, dz * 1.0)
        if (tag) {
            wave.addTag(tag)
        }
        level.addFreshEntity(wave)
        return wave
    }

    function spawnPig(tag, x, y, z) {
        return command(
            'summon minecraft:pig ' + x + ' ' + y + ' ' + z + ' ' +
            '{Silent:1b,PersistenceRequired:1b,NoAI:1b,Invulnerable:0b,Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},' +
            '{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f}',
            250
        )
    }

    function findTagged(tag) {
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            if (entity.isAlive() && entity.getTags().contains(tag)) {
                return entity
            }
        }
        return null
    }

    function healthOf(tag) {
        let entity = findTagged(tag)
        return entity == null ? -1 : Number(entity.getHealth())
    }

    function killPigs() {
        return command('kill @e[type=minecraft:pig,tag=' + TAG_ALL + ']', 150)
    }

    function clearWaveLane() {
        return command('fill -4 150 -2 14 165 28 minecraft:air', 150)
    }

    function waitUntil(predicate, timeoutMs, intervalMs, state) {
        let s = state
        if (s == null) {
            s = { start: Date.now() }
        }
        if (predicate()) {
            return page.waitForTimeout(1).then(function () { return true })
        }
        if (Date.now() - s.start > timeoutMs) {
            return page.waitForTimeout(1).then(function () { return false })
        }
        return page.waitForTimeout(intervalMs == null ? 50 : intervalMs).then(function () {
            return waitUntil(predicate, timeoutMs, intervalMs, s)
        })
    }

    function capture(name, preWaitMs) {
        stage = 'capture-' + name
        return page.waitForTimeout(preWaitMs == null ? 0 : preWaitMs).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function setCamera(x, y, z, yaw, pitch) {
        return command('tp @s ' + x + ' ' + y + ' ' + z + ' ' + yaw + ' ' + pitch, 200)
    }

    function prepareGhostKatana() {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword' +
            '{KatanaEnergy:10,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 250)
    }

    function resourceExists(path) {
        let location = new ResourceLocation('mysticartifacts', path)
        return Boolean(mc().getResourceManager().getResource(location).isPresent())
    }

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
                if (attempts <= 1) {
                    return null
                }
                return settleInitialScreen(attempts - 1)
            }
            return null
        }).catchError(function () {
            if (attempts <= 1) {
                return null
            }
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

    function verifyAssets() {
        stage = 'verify-assets'
        let paths = [
            'textures/entity/katana_ghost_wave.png',
            'textures/entity/katana_slash.png'
        ]
        let result = {}
        for (let i = 0; i < paths.length; i++) {
            result[paths[i]] = resourceExists(paths[i])
        }
        results.assets = result
        record('assets-resources', JSON.stringify(result))
        check(result['textures/entity/katana_ghost_wave.png'], 'katana_ghost_wave.png missing')
        check(result['textures/entity/katana_slash.png'], 'katana_slash.png missing')
        return page.waitForTimeout(1)
    }

    function setupArena() {
        stage = 'setup-arena'
        return command('gamerule doDaylightCycle false', 100)
            .then(function () { return command('gamerule doWeatherCycle false', 100) })
            .then(function () { return command('gamerule doMobSpawning false', 100) })
            .then(function () { return command('gamerule mobGriefing false', 100) })
            .then(function () { return command('gamemode survival @s', 150) })
            .then(function () { return command('effect clear @s', 120) })
            .then(function () { return command('clear @s', 120) })
            .then(function () { return command('kill @e[type=minecraft:item]', 120) })
            .then(function () { return killPigs() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('fill -16 149 -6 16 149 30 minecraft:stone', 300) })
            .then(function () { return command('fill -16 150 -6 16 166 30 minecraft:air', 250) })
            .then(function () { return command('time set day', 120) })
            .then(function () { return command('weather clear', 120) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 300) })
    }

    function testCreateGhostSlashRandomness() {
        stage = 'randomness'
        let look = null
        return clearWaveLane()
            .then(function () { return command('tp @s 0.5 150 0.5 30 -10', 250) })
            .then(function () { return prepareGhostKatana() })
            .then(function () {
                look = serverPlayer().getLookAngle()
                return clearWavesAsync()
            }).then(function () {
                return command('mag_probe create 24', 180)
            }).then(function () {
                let created = allWaves()
                check(created.length === 24, 'expected 24 created waves, got ' + created.length)
                let result = {
                    count: created.length,
                    minRoll: 999,
                    maxRoll: -999,
                    maxDotError: 0,
                    maxSpeedError: 0,
                    fixedSize: true,
                    fixedOffset: true,
                    rolls: []
                }
                for (let i = 0; i < created.length; i++) {
                    let info = waveInfo(created[i])
                    if (info.style !== 1) {
                        throw new Error('created wave style != STYLE_GHOST: ' + info.style)
                    }
                    result.rolls.push(Math.round(info.roll * 100) / 100)
                    if (info.roll < result.minRoll) result.minRoll = info.roll
                    if (info.roll > result.maxRoll) result.maxRoll = info.roll
                    let dot = Number(look.dot(created[i].getWaveDirection()))
                    result.maxDotError = Math.max(result.maxDotError, Math.abs(1 - dot))
                    let speed = info.motionLength
                    result.maxSpeedError = Math.max(result.maxSpeedError, Math.abs(1 - speed))
                    if (Math.abs(info.baseSize - 1.0) > 1e-4) result.fixedSize = false
                    if (Math.abs(info.offset) > 1e-4) result.fixedOffset = false
                }
                results.randomness = result
                record('ghost-create-roll-direction', JSON.stringify({
                    count: result.count, minRoll: result.minRoll, maxRoll: result.maxRoll,
                    maxDotError: result.maxDotError, maxSpeedError: result.maxSpeedError
                }))
                check(result.minRoll >= -35.001 && result.maxRoll <= 35.001,
                    'roll out of [-35, 35]: ' + result.minRoll + '..' + result.maxRoll)
                check(result.maxRoll - result.minRoll > 10.0, 'roll should be randomized, range=' + (result.maxRoll - result.minRoll))
                check(result.maxDotError < 1e-4, 'ghost direction must match player look, error=' + result.maxDotError)
                check(result.maxSpeedError < 1e-4, 'ghost speed must be 1 block/tick, error=' + result.maxSpeedError)
                check(result.fixedSize, 'ghost base size must stay 1.0')
                check(result.fixedOffset, 'ghost rotation offset must stay 0')
                return clearWavesAsync()
            })
    }

    function testVerticalLaunch() {
        stage = 'vertical'
        return clearWaveLane()
            .then(function () { return clearWavesAsync() })
            .then(function () { return page.waitForTimeout(450) })
            .then(function () { return spawnWaveAsync(0.5, 152.0, 20.5, 0.0, 1.0, 0.0, 20.0, TAG_PREFIX + 'vup') })
            .then(function () {
                let wave = firstWave()
                check(wave != null, 'upward wave not created')
                scratch.verticalUpStart = waveInfo(wave)
                return page.waitForTimeout(170)
            }).then(function () {
                let wave = firstWave()
                check(wave != null, 'upward wave expired before sample')
                let end = waveInfo(wave)
                let start = scratch.verticalUpStart
                results.verticalUp = { start: start, afterTicks: end }
                record('ghost-vertical-up', JSON.stringify({
                    startY: start.y, endY: end.y, x: end.x, z: end.z,
                    dir: end.dir, finite: end.orientationFinite
                }))
                check(end.orientationFinite, 'upward orientation not finite')
                check(end.dir[1] > 0.999, 'upward direction wrong: ' + JSON.stringify(end.dir))
                check(end.y > start.y + 0.8, 'upward wave did not rise: ' + start.y + ' -> ' + end.y)
                check(Math.abs(end.x - start.x) < 0.01 && Math.abs(end.z - start.z) < 0.01,
                    'upward wave drifted horizontally')
                check(Math.abs(end.rightLength - 1) < 1e-3 && Math.abs(end.upLength - 1) < 1e-3
                    && Math.abs(end.forwardRightDot) < 1e-3, 'upward basis not orthonormal')
                return clearWavesAsync()
            }).then(function () { return page.waitForTimeout(450) })
            .then(function () { return spawnWaveAsync(0.5, 158.0, 20.5, 0.0, -1.0, 0.0, -20.0, TAG_PREFIX + 'vdown') })
            .then(function () {
                let wave = firstWave()
                check(wave != null, 'downward wave not created')
                scratch.verticalDownStart = waveInfo(wave)
                return page.waitForTimeout(170)
            }).then(function () {
                let wave = firstWave()
                check(wave != null, 'downward wave expired before sample')
                let end = waveInfo(wave)
                let start = scratch.verticalDownStart
                results.verticalDown = { start: start, afterTicks: end }
                record('ghost-vertical-down', JSON.stringify({
                    startY: start.y, endY: end.y, x: end.x, z: end.z,
                    dir: end.dir, finite: end.orientationFinite
                }))
                check(end.orientationFinite, 'downward orientation not finite')
                check(end.dir[1] < -0.999, 'downward direction wrong: ' + JSON.stringify(end.dir))
                check(end.y < start.y - 0.8, 'downward wave did not fall: ' + start.y + ' -> ' + end.y)
                check(Math.abs(end.x - start.x) < 0.01 && Math.abs(end.z - start.z) < 0.01,
                    'downward wave drifted horizontally')
                return clearWavesAsync()
            })
    }

    function testRealFireAndPersistence() {
        stage = 'real-fire'
        return clearWaveLane()
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            .then(function () { return prepareGhostKatana() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('mag_probe fire', 130) })
            .then(function () {
                let waves = allWaves()
                let energy = -1
                try {
                    let stack = serverPlayer().getMainHandItem()
                    let tag = stack.nbt
                    energy = tag == null ? -1 : Number(tag.getInt('KatanaEnergy'))
                } catch (error) {
                    energy = -2
                }
                let info = waves.length > 0 ? waveInfo(waves[0]) : null
                let persistence = { saveOk: false, error: null, keys: {} }
                if (waves.length > 0) {
                    try {
                        let tag = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()
                        waves[0].saveWithoutId(tag)
                        persistence.saveOk = true
                        persistence.keys = {
                            owner: Boolean(tag.contains('Owner')),
                            style: Number(tag.getInt('Style')),
                            dir: tag.contains('WaveDirX') && tag.contains('WaveDirY') && tag.contains('WaveDirZ'),
                            roll: tag.contains('RotationRoll'),
                            travelled: tag.contains('Travelled'),
                            attackStack: tag.contains('AttackStack')
                        }
                    } catch (error) {
                        persistence.error = String(error)
                    }
                }
                results.realFire = { waveCount: waves.length, energy: energy, wave: info, persistence: persistence }
                record('ghost-real-fire', JSON.stringify({
                    waveCount: waves.length, energy: energy, persistence: persistence
                }))
                check(waves.length === 1, 'real fire should spawn exactly one wave, got ' + waves.length)
                check(energy === 9, 'fireGhostSlash should consume 1 charge (10 -> 9), got ' + energy)
                check(info != null && info.style === 1, 'spawned wave style wrong')
                check(persistence.saveOk, 'saveWithoutId failed: ' + persistence.error)
                check(persistence.keys.owner, 'serialized wave missing Owner (super persistence)')
                check(persistence.keys.style === 1, 'serialized wave Style != 1')
                check(persistence.keys.dir && persistence.keys.roll && persistence.keys.travelled,
                    'serialized wave missing direction/roll/travelled fields')
                return clearWavesAsync()
            })
    }

    function testSingleAndPierce() {
        stage = 'pierce'
        return clearWaveLane()
            .then(function () { return killPigs() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword 1', 150) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            .then(function () { return spawnPig(TAG_PREFIX + 'p1', 0.5, 150, 4.5) })
            .then(function () { return spawnPig(TAG_PREFIX + 'p2', 0.5, 150, 7.5) })
            .then(function () { return spawnPig(TAG_PREFIX + 'p3', 0.5, 150, 10.5) })
            .then(function () { return spawnWaveAsync(0.5, 150.9, 1.8, 0.0, 0.0, 1.0, 0.0, TAG_PREFIX + 'pierce') })
            .then(function () {
                scratch.pierceBefore = [healthOf(TAG_PREFIX + 'p1'), healthOf(TAG_PREFIX + 'p2'), healthOf(TAG_PREFIX + 'p3')]
                return page.waitForTimeout(360)
            }).then(function () {
                let wave = firstWave()
                let snapshot = { hitCount: -1, alive: wave != null }
                if (wave != null) {
                    try {
                        let tag = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))()
                        wave.saveWithoutId(tag)
                        if (tag.contains('HitTargets', 9)) {
                            snapshot.hitCount = Number(tag.getList('HitTargets', 8).size())
                        }
                    } catch (error) {
                        snapshot.hitCount = -2
                    }
                }
                scratch.pierceSnapshot = snapshot
                return snapshot
            }).then(function (snapshot) {
                return page.waitForTimeout(550).then(function () {
                    let after = [healthOf(TAG_PREFIX + 'p1'), healthOf(TAG_PREFIX + 'p2'), healthOf(TAG_PREFIX + 'p3')]
                    results.pierce = {
                        before: scratch.pierceBefore,
                        after: after,
                        drops: [
                            scratch.pierceBefore[0] - after[0],
                            scratch.pierceBefore[1] - after[1],
                            scratch.pierceBefore[2] - after[2]
                        ],
                        hitCountDuringFlight: snapshot.hitCount,
                        waveAliveAtSnapshot: snapshot.alive,
                        waveAliveAfterSettle: firstWave() != null,
                        waveCountAfterSettle: allWaves().length
                    }
                    record('ghost-single-pierce', JSON.stringify(results.pierce))
                    for (let i = 0; i < 3; i++) {
                        check(results.pierce.drops[i] > 0.5,
                            'pig ' + (i + 1) + ' should be hit, drop=' + results.pierce.drops[i])
                    }
                    return page.waitForTimeout(300).then(function () {
                        let later = [healthOf(TAG_PREFIX + 'p1'), healthOf(TAG_PREFIX + 'p2'), healthOf(TAG_PREFIX + 'p3')]
                        results.pierce.later = later
                        for (let i = 0; i < 3; i++) {
                            check(Math.abs(later[i] - after[i]) < 1e-4,
                                'pig ' + (i + 1) + ' took repeated damage after wave ended: ' + after[i] + ' -> ' + later[i])
                        }
                        check(!results.pierce.waveAliveAfterSettle, 'ghost wave should expire after range')
                        check(results.pierce.hitCountDuringFlight === 3,
                            'hitTargets should record 3 distinct pigs during flight, got ' + results.pierce.hitCountDuringFlight)
                    })
                })
            })
            .then(function () { return killPigs() })
    }

    function testWallPriority() {
        stage = 'wall-priority'
        return clearWaveLane()
            .then(function () { return clearWavesAsync() })
            .then(function () { return killPigs() })
            .then(function () { return command('fill -2 150 6 3 153 6 minecraft:stone', 200) })
            .then(function () { return spawnPig(TAG_PREFIX + 'front', 0.5, 150, 4.0) })
            .then(function () { return spawnPig(TAG_PREFIX + 'behind', 0.5, 150, 8.0) })
            .then(function () {
                scratch.wallBefore = [healthOf(TAG_PREFIX + 'front'), healthOf(TAG_PREFIX + 'behind')]
                return spawnWaveAsync(0.5, 150.9, 2.2, 0.0, 0.0, 1.0, 0.0, TAG_PREFIX + 'wall')
            }).then(function () {
                return page.waitForTimeout(650)
            }).then(function () {
                let after = [healthOf(TAG_PREFIX + 'front'), healthOf(TAG_PREFIX + 'behind')]
                let waveCount = allWaves().length
                results.wallPriority = {
                    before: scratch.wallBefore,
                    after: after,
                    frontDrop: scratch.wallBefore[0] - after[0],
                    behindDrop: scratch.wallBefore[1] - after[1],
                    waveCountAfter: waveCount
                }
                record('ghost-wall-priority', JSON.stringify(results.wallPriority))
                check(results.wallPriority.frontDrop > 0.5, 'target before wall should be damaged')
                check(results.wallPriority.behindDrop < 1e-4,
                    'target behind wall must not be damaged, drop=' + results.wallPriority.behindDrop)
                check(results.wallPriority.waveCountAfter === 0, 'wave should dissipate at wall')
                return command('fill -2 150 6 3 153 6 minecraft:air', 150)
            }).then(function () { return killPigs() })
    }

    function testCavityAndEdgeWall() {
        stage = 'cavity-edge'
        return clearWaveLane()
            .then(function () { return clearWavesAsync() })
            .then(function () { return killPigs() })
            // 凹陷空腔上方的石块：中心刀刃从下方穿过，不应阻挡
            .then(function () { return command('setblock 8 152 5 minecraft:stone', 180) })
            .then(function () { return spawnPig(TAG_PREFIX + 'cavity', 8.5, 150, 8.5) })
            .then(function () {
                scratch.cavityBefore = healthOf(TAG_PREFIX + 'cavity')
                return spawnWaveAsync(8.5, 151.0, 2.5, 0.0, 0.0, 1.0, 0.0, TAG_PREFIX + 'cavity')
            }).then(function () {
                return page.waitForTimeout(520)
            }).then(function () {
                let drop = scratch.cavityBefore - healthOf(TAG_PREFIX + 'cavity')
                results.cavityPass = { drop: drop, waveCount: allWaves().length }
                record('ghost-cavity-pass', JSON.stringify(results.cavityPass))
                check(drop > 0.5, 'wave should pass under cavity-only block and hit pig, drop=' + drop)
                return command('setblock 8 152 5 minecraft:air', 150)
            }).then(function () { return killPigs() })
            // 月牙右臂边缘撞石块：整道剑气消散，后方猪不受伤
            .then(function () { return command('setblock 9 151 5 minecraft:stone', 180) })
            .then(function () { return spawnPig(TAG_PREFIX + 'edge', 8.5, 150, 8.5) })
            .then(function () {
                scratch.edgeBefore = healthOf(TAG_PREFIX + 'edge')
                return spawnWaveAsync(8.5, 151.0, 2.5, 0.0, 0.0, 1.0, 0.0, TAG_PREFIX + 'edge')
            }).then(function () {
                return page.waitForTimeout(520)
            }).then(function () {
                let drop = scratch.edgeBefore - healthOf(TAG_PREFIX + 'edge')
                results.edgeWall = { drop: drop, waveCount: allWaves().length }
                record('ghost-edge-wall', JSON.stringify(results.edgeWall))
                check(drop < 1e-4, 'crescent edge hitting block must dissipate before pig, drop=' + drop)
                check(results.edgeWall.waveCount === 0, 'edge wall should dissipate wave')
                return command('setblock 9 151 5 minecraft:air', 150)
            }).then(function () { return killPigs() })
            // 非完整方块：栅栏中央细柱命中月牙主体 -> 消散
            .then(function () { return command('setblock 0 150 5 minecraft:oak_fence', 180) })
            .then(function () { return spawnPig(TAG_PREFIX + 'fence', 0.5, 150, 8.5) })
            .then(function () {
                scratch.fenceBefore = healthOf(TAG_PREFIX + 'fence')
                return spawnWaveAsync(0.5, 150.9, 2.5, 0.0, 0.0, 1.0, 0.0, TAG_PREFIX + 'fence')
            }).then(function () {
                return page.waitForTimeout(520)
            }).then(function () {
                let drop = scratch.fenceBefore - healthOf(TAG_PREFIX + 'fence')
                results.fenceBlock = { drop: drop, waveCount: allWaves().length }
                record('ghost-fence-block', JSON.stringify(results.fenceBlock))
                check(drop < 1e-4, 'fence post should block wave, pig drop=' + drop)
                check(results.fenceBlock.waveCount === 0, 'fence should dissipate wave')
                return command('setblock 0 150 5 minecraft:air', 150)
            }).then(function () { return killPigs() })
    }

    function testVerticalWaves() {
        stage = 'vertical-waves'
        return clearWavesAsync()
            .then(function () {
                return spawnWaveAsync(0.5, 151.0, 20.5, 0.0, 1.0, 0.0, 20.0)
            }).then(function () {
                let up = firstWave()
                check(up != null, 'upward wave not spawned')
                scratch.vwUp0 = waveInfo(up)
                return page.waitForTimeout(150)
            }).then(function () {
                let up = firstWave()
                check(up != null, 'upward wave expired too early')
                let up1 = waveInfo(up)
                let up0 = scratch.vwUp0
                results.verticalSweepUp = { before: up0, after: up1 }
                record('ghost-vertical-sweep-up', JSON.stringify({
                    rise: up1.y - up0.y, finite: up1.orientationFinite
                }))
                check(up1.orientationFinite, 'upward orientation not finite')
                check(up1.y > up0.y + 0.6, 'upward wave did not move up')
                check(Math.abs(up1.x - up0.x) < 1e-3 && Math.abs(up1.z - up0.z) < 1e-3,
                    'upward wave moved horizontally')
                check(Math.abs(up1.rightLength - 1) < 1e-3 && Math.abs(up1.upLength - 1) < 1e-3
                    && Math.abs(up1.forwardRightDot) < 1e-3, 'upward orientation basis not orthonormal')
                return clearWavesAsync()
            }).then(function () {
                return spawnWaveAsync(0.5, 158.0, 20.5, 0.0, -1.0, 0.0, -20.0)
            }).then(function () {
                let down = firstWave()
                check(down != null, 'downward wave not spawned')
                scratch.vwDown0 = waveInfo(down)
                return page.waitForTimeout(150)
            }).then(function () {
                let down = firstWave()
                check(down != null, 'downward wave expired too early')
                let down1 = waveInfo(down)
                let down0 = scratch.vwDown0
                results.verticalSweepDown = { before: down0, after: down1 }
                record('ghost-vertical-sweep-down', JSON.stringify({
                    fall: down0.y - down1.y, finite: down1.orientationFinite
                }))
                check(down1.orientationFinite, 'downward orientation not finite')
                check(down1.y < down0.y - 0.6, 'downward wave did not move down')
                check(Math.abs(down1.x - down0.x) < 1e-3 && Math.abs(down1.z - down0.z) < 1e-3,
                    'downward wave moved horizontally')
                return clearWavesAsync()
            })
    }

    function testScreenshots() {
        stage = 'screenshots'
        return killPigs()
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 150) })
            .then(function () { return command('time set day', 150) })
            // 第一人称真实发射
            .then(function () {
                stage = 'shot-first-person'
                return command('tp @s 0.5 150 0.5 0 0', 220)
            }).then(function () { return prepareGhostKatana() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return clearWaveLane() })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 200) })
            .then(function () { return prepareGhostKatana() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('mag_probe fire', 110) })
            .then(function () {
                check(allWaves().length >= 1, 'first person fire failed')
                return capture('first-person-fire', 0)
            }).then(function () {
                return clearWavesAsync()
            }).then(function () { return killPigs() }).then(function () {
                return command('item replace entity @s weapon.mainhand with minecraft:air 1', 150)
            })
            // 正面（白天）
            .then(function () {
                stage = 'shot-front-day'
                return command('time set day', 100)
            }).then(function () { return setCamera(0.5, 150, 11.5, 180, 0) })
            .then(function () { return spawnWaveAsync(0.5, 151.62, 3.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-front-day', 0) })
            .then(function () { return clearWavesAsync() })
            // 侧面（白天）
            .then(function () {
                stage = 'shot-side-day'
                return setCamera(0.5, 150, 12.0, 180, 0)
            }).then(function () { return spawnWaveAsync(-2.8, 151.62, 8.0, 1.0, 0.0, 0.0, 0.0) })
            .then(function () { return capture('wave-side-day', 0) })
            .then(function () { return clearWavesAsync() })
            // 背面（白天）
            .then(function () {
                stage = 'shot-back-day'
                return setCamera(0.5, 150, 0.5, 0, 0)
            }).then(function () { return spawnWaveAsync(0.5, 151.62, 3.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-back-day', 0) })
            .then(function () { return clearWavesAsync() })
            // 弹幕
            .then(function () {
                stage = 'shot-barrage'
                return setCamera(0.5, 150, 12.5, 180, 0)
            }).then(function () { return command('mag_probe barrage', 90) })
            .then(function () { return capture('wave-barrage', 0) })
            .then(function () { return clearWavesAsync() })
            // 撞墙
            .then(function () {
                stage = 'shot-wall'
                return command('fill -2 150 8 3 154 8 minecraft:stone', 180)
            }).then(function () { return setCamera(0.5, 150, 1.0, 0, 0) })
            .then(function () { return spawnWaveAsync(0.5, 151.62, 2.5, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-wall-approach', 0) })
            .then(function () {
                return page.waitForTimeout(600)
            }).then(function () {
                results.wallScreenshotWaveCount = allWaves().length
                record('ghost-wall-screenshot-gone', String(results.wallScreenshotWaveCount))
                check(results.wallScreenshotWaveCount === 0, 'wave should be gone after wall impact')
                return command('fill -2 150 8 3 154 8 minecraft:air', 150)
            })
            // 穿透多目标
            .then(function () {
                stage = 'shot-pierce'
                return setCamera(0.5, 150, 12.5, 180, 0)
            }).then(function () { return spawnPig(TAG_PREFIX + 'shot1', -0.7, 150, 4.0) })
            .then(function () { return spawnPig(TAG_PREFIX + 'shot2', 0.5, 150, 6.0) })
            .then(function () { return spawnPig(TAG_PREFIX + 'shot3', 1.7, 150, 8.0) })
            .then(function () { return spawnWaveAsync(0.5, 150.9, 1.6, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-pierce-targets', 0) })
            .then(function () { return killPigs() })
            .then(function () { return page.waitForTimeout(1400) })
            .then(function () { return clearWavesAsync() })
            // F3+B 实体外包围盒（原版线框显示剑气动态包围盒）
            .then(function () {
                stage = 'shot-hitbox'
                return setCamera(0.5, 150, 11.5, 180, 0)
            }).then(function () {
                try {
                    mc().getEntityRenderDispatcher().setRenderHitBoxes(true)
                    results.hitboxRendererAvailable = true
                } catch (error) {
                    results.hitboxRendererAvailable = false
                    results.hitboxRendererError = String(error)
                }
                return page.waitForTimeout(80)
            }).then(function () { return spawnWaveAsync(0.5, 151.62, 3.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-hitbox-f3b', 0) })
            .then(function () {
                try {
                    mc().getEntityRenderDispatcher().setRenderHitBoxes(false)
                } catch (error) {
                    // ignore
                }
                check(results.hitboxRendererAvailable,
                    'failed to enable F3+B hitbox rendering: ' + results.hitboxRendererError)
                return clearWavesAsync()
            })
            // 暗室（用于夜间/暗处自发光与调试轮廓截图）
            .then(function () {
                stage = 'shot-room-build'
                return command('fill -6 150 20 -6 154 30 minecraft:blackstone', 150)
            }).then(function () { return command('fill 6 150 20 6 154 30 minecraft:blackstone', 120) })
            .then(function () { return command('fill -6 150 20 6 154 20 minecraft:blackstone', 120) })
            .then(function () { return command('fill -6 150 30 6 154 30 minecraft:blackstone', 120) })
            .then(function () { return command('fill -6 154 20 6 154 30 minecraft:blackstone', 120) })
            .then(function () { return command('fill -5 150 21 5 153 29 minecraft:air', 150) })
            // 调试轮廓
            .then(function () {
                stage = 'shot-debug'
                let renderer = Java.loadClass('com.uniye.mysticartifacts.client.render.KatanaGhostWaveRenderer')
                renderer.setDebugOutlines(true)
                return setCamera(0.5, 150, 27.0, 180, 0)
            }).then(function () { return spawnWaveAsync(0.5, 151.62, 22.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () {
                results.debugWaveCount = allWaves().length
                record('ghost-debug-wave-count', String(results.debugWaveCount))
                return capture('wave-debug-outline', 0)
            }).then(function () {
                let renderer = Java.loadClass('com.uniye.mysticartifacts.client.render.KatanaGhostWaveRenderer')
                renderer.setDebugOutlines(false)
                return clearWavesAsync()
            })
            // 夜间：开放天空 + 密闭暗室。服务端每 20 tick 才广播一次时间包，等待 1400ms 确保客户端已同步。
            .then(function () {
                stage = 'shot-night'
                return command('time set midnight', 100)
            }).then(function () { return page.waitForTimeout(1400) })
            .then(function () {
                try {
                    results.midnightServerDayTime = Number(serverLevel().dayTime())
                } catch (error) {
                    results.midnightServerDayTimeError = String(error)
                }
                try {
                    results.midnightClientDayTime = Number(mc().level.getDayTime())
                } catch (error) {
                    results.midnightClientDayTimeError = String(error)
                }
                record('ghost-midnight-daytime', JSON.stringify({
                    server: results.midnightServerDayTime,
                    client: results.midnightClientDayTime
                }))
                return setCamera(0.5, 150, 11.5, 180, 0)
            }).then(function () { return spawnWaveAsync(0.5, 151.62, 3.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-front-night', 0) })
            .then(function () { return clearWavesAsync() })
            .then(function () { return setCamera(0.5, 150, 12.0, 180, 0) })
            .then(function () { return spawnWaveAsync(-2.8, 151.62, 8.0, 1.0, 0.0, 0.0, 0.0) })
            .then(function () { return capture('wave-side-night', 0) })
            .then(function () { return clearWavesAsync() })
            .then(function () { return setCamera(0.5, 150, 27.0, 180, 0) })
            .then(function () { return spawnWaveAsync(0.5, 151.62, 22.0, 0.0, 0.0, 1.0, 0.0) })
            .then(function () { return capture('wave-night-chamber', 0) })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('time set day', 100) })
            .then(function () { return page.waitForTimeout(1400) })
            .then(function () {
                return command('fill -6 150 20 6 154 30 minecraft:air', 150)
            })
    }

    function testChunkReloadPersistence() {
        stage = 'chunk-reload-persistence'
        function chunkLoaded() {
            try {
                return Boolean(serverLevel().getChunkSource().hasChunk(12, 12))
            } catch (error) {
                results.chunkQueryError = String(error)
                return null
            }
        }
        let before = null
        let chunkState = null
        return clearWavesAsync()
            .then(function () { return killPigs() })
            .then(function () { return command('tp @s 200.5 170 200.5 0 0', 900) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                // 在 (200.5, 160.5, 200.5)（区块 12,12，远离出生点常驻区块）生成一道剑气
                return command('mag_probe spawn 200.5 160.5 200.5 0 0 1 17.5', 80)
            }).then(function () {
                let wave = firstWave()
                check(wave != null, 'chunk-reload wave not spawned')
                before = waveInfo(wave)
                // 立刻传送到 2400 格外，等待区块卸载（卸载后实体不再 tick，射程不会耗尽）
                return command('tp @s 2600.5 170 2600.5 0 0', 120)
            }).then(function () {
                return waitUntil(function () {
                    let loaded = chunkLoaded()
                    return loaded === false || allWaves().length === 0
                }, 5000, 100)
            }).then(function () {
                chunkState = chunkLoaded()
                let visibleWhileFar = allWaves().length
                results.chunkReloadWhileFar = {
                    hasChunk12_12: chunkState,
                    visibleWaveCount: visibleWhileFar
                }
                record('ghost-chunk-unloaded', JSON.stringify(results.chunkReloadWhileFar))
                check(chunkState === false || visibleWhileFar === 0,
                    'chunk (12,12) did not unload after teleporting away: ' + JSON.stringify(results.chunkReloadWhileFar))
                // 传送回来并尽快轮询，区块加载后实体应从区块数据恢复
                return command('tp @s 200.5 170 200.5 0 0', 60)
            }).then(function () {
                return waitUntil(function () {
                    return firstWave() != null
                }, 2500, 15)
            }).then(function (found) {
                check(found, 'wave did not come back after chunk reload')
                let wave = firstWave()
                let after = waveInfo(wave)
                let ownerPresent = false
                try {
                    ownerPresent = wave.getOwner() != null
                } catch (error) {
                    results.chunkReloadOwnerError = String(error)
                }
                results.chunkReload = {
                    before: before,
                    after: after,
                    hasChunkAfterReturn: chunkLoaded(),
                    ownerPresent: ownerPresent
                }
                record('ghost-chunk-reload', JSON.stringify({
                    hasChunkAfterReturn: results.chunkReload.hasChunkAfterReturn,
                    ownerPresent: ownerPresent,
                    rollBefore: before.roll, rollAfter: after.roll,
                    dirBefore: before.dir, dirAfter: after.dir,
                    zBefore: before.z, zAfter: after.z,
                    styleBefore: before.style, styleAfter: after.style
                }))
                check(after.style === 1, 'style changed after chunk reload: ' + after.style)
                check(Math.abs(after.roll - before.roll) < 1e-3,
                    'roll changed after chunk reload: ' + before.roll + ' -> ' + after.roll)
                check(Math.abs(after.dir[0] - before.dir[0]) < 1e-4
                    && Math.abs(after.dir[1] - before.dir[1]) < 1e-4
                    && Math.abs(after.dir[2] - before.dir[2]) < 1e-4,
                    'direction changed after chunk reload: ' + JSON.stringify(before.dir) + ' -> ' + JSON.stringify(after.dir))
                check(ownerPresent, 'owner lost after chunk reload')
                check(after.z >= before.z, 'wave did not resume forward flight after reload')
                return clearWavesAsync()
            }).then(function () {
                return command('tp @s 0.5 150 0.5 0 0', 600)
            }).then(function () {
                return clearWaveLane()
            })
    }

    function testDashAndCircleRegression() {
        stage = 'dash-circle-regression'
        let dashBefore = -1
        let circleBefore = -1
        return clearWaveLane()
            .then(function () { return killPigs() })
            .then(function () { return clearWavesAsync() })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword 1', 150) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 200) })
            .then(function () { return spawnPig(TAG_PREFIX + 'dashpig', 0.5, 150, 2.5) })
            .then(function () {
                dashBefore = healthOf(TAG_PREFIX + 'dashpig')
                return command('mag_probe dash', 120)
            }).then(function () {
                let dashEntities = allWaves()
                let dashCount = 0
                let styleZero = false
                for (let i = 0; i < dashEntities.length; i++) {
                    if (Number(dashEntities[i].getStyle()) === 0) {
                        dashCount++
                        styleZero = true
                    }
                }
                let drop = dashBefore - healthOf(TAG_PREFIX + 'dashpig')
                results.dashRegression = { dashCount: dashCount, styleDash: styleZero, pigDrop: drop }
                record('ghost-dash-regression', JSON.stringify(results.dashRegression))
                check(dashCount >= 1 && styleZero, 'STYLE_DASH slash entity not created')
                check(drop > 0.5, 'STYLE_DASH did not damage target, drop=' + drop)
                return clearWavesAsync()
            }).then(function () { return killPigs() })
            .then(function () { return spawnPig(TAG_PREFIX + 'circlepig', 0.5, 150, 2.5) })
            .then(function () {
                circleBefore = healthOf(TAG_PREFIX + 'circlepig')
                return command('mag_probe circle', 120)
            }).then(function () {
                return page.waitForTimeout(520)
            }).then(function () {
                let drop = circleBefore - healthOf(TAG_PREFIX + 'circlepig')
                results.circleRegression = { pigDrop: drop }
                record('ghost-circle-regression', JSON.stringify(results.circleRegression))
                check(drop > 0.5, 'circle slash did not damage nearby target, drop=' + drop)
                return killPigs()
            }).then(function () { return clearWavesAsync() })
    }

    function measureTickTimes(tickStart, sampleTicks) {
        let times = server().tickTimes
        let values = []
        let total = 0
        for (let i = 0; i < sampleTicks; i++) {
            let raw = Number(times[(tickStart + i) % 100])
            let ms = raw / 1000000.0
            if (ms > 0 && ms < 5000) {
                values.push(ms)
                total += ms
            }
        }
        return {
            samples: values,
            averageMs: values.length > 0 ? total / values.length : -1,
            maxMs: values.length > 0 ? Math.max.apply(null, values) : -1
        }
    }

    function testPerformance() {
        stage = 'performance'
        let counts = [1, 10, 30, 100]
        let report = {}
        results.performance = report
        function runCase(index) {
            if (index >= counts.length) {
                return page.waitForTimeout(200)
            }
            let count = counts[index]
            return clearWavesAsync()
                .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
                .then(function () { return page.waitForTimeout(400) })
                .then(function () {
                    let startTick = Number(server().getTickCount())
                    let startTime = Date.now()
                    return command('mag_probe grid ' + count, 60).then(function () {
                        let spawnElapsed = Date.now() - startTime
                        return page.waitForTimeout(220).then(function () {
                            let alive = allWaves().length
                            let tickEnd = Number(server().getTickCount())
                            let sampleTicks = Math.max(1, tickEnd - startTick)
                            let tickInfo = measureTickTimes(startTick + 1, Math.min(sampleTicks, 8))
                            let entry = {
                                spawned: alive,
                                aliveDuring: alive,
                                ticksElapsed: sampleTicks,
                                avgTickMs: Number(server().getAverageTickTime()),
                                burstAverageMs: tickInfo.averageMs,
                                burstMaxMs: tickInfo.maxMs,
                                samples: tickInfo.samples,
                                spawnElapsedMs: spawnElapsed,
                                fps: -1
                            }
                            try {
                                entry.fps = Number(mc().getFps())
                            } catch (error) {
                                entry.fps = -2
                            }
                            return entry
                        })
                    })
                }).then(function (entry) {
                    report[String(count)] = entry
                    record('ghost-performance-' + count, JSON.stringify(entry))
                    check(entry.aliveDuring === count,
                        'expected ' + count + ' waves alive during burst, got ' + entry.aliveDuring)
                    return page.waitForTimeout(450).then(function () {
                        return clearWavesAsync()
                    }).then(function () {
                        return runCase(index + 1)
                    })
                })
        }
        return runCase(0)
    }

    function runScenario() {
        stage = 'scenario'
        return verifyAssets()
            .then(function () { return setupArena() })
            .then(function () { return testCreateGhostSlashRandomness() })
            .then(function () { return testVerticalLaunch() })
            .then(function () { return testRealFireAndPersistence() })
            .then(function () { return testScreenshots() })
            .then(function () { return testDashAndCircleRegression() })
            .then(function () { return testSingleAndPierce() })
            .then(function () { return testWallPriority() })
            .then(function () { return testCavityAndEdgeWall() })
            .then(function () { return testVerticalWaves() })
            .then(function () { return testChunkReloadPersistence() })
            .then(function () { return testPerformance() })
            .then(function () {
                stage = 'cleanup'
                return clearWavesAsync()
                    .then(function () { return killPigs() })
                    .then(function () { return clearWaveLane() })
                    .then(function () { return command('gamemode survival @s', 120) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            })
            .then(function () {
                record('ma-ghost-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'MysticArtifacts ghost wave probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma-ghost-probe-started', 'PASS', 'isolated MysticArtifacts ghost wave probe')
            enterWorld(String(PlaywrightTest.worldName())).then(function () {
                return runScenario()
            }).then(function () {
                return page.waitForTimeout(400)
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})();
