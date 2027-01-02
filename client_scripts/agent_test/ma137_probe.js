/*
 * MysticArtifacts 1.1.37 隔离实机验收探针：
 * A. 旗枪充能普攻：空挥范围伤害、实体攻击单次结算、四段循环与充能消耗、零充能恢复普通攻击、
 *    点方块持续挖掘不重复触发、插地旗枪回归、第一/第三人称挥舞截图。
 * B. 武士刀剑气：配置 7 格、旧配置钳制、7 格内命中/7 格外不命中、末帧不续伤与逐 tick 追踪。
 * C. 重斧：普通/免摔/慢降(tick 补伤)/抗性(直接扣血兜底)/低顶/高处/未离地/落水/连续击飞/致死/创造旁观/自然摔落。
 * runId 前缀：pwsp-ma-port-m137-（main.js 与原移植/1.1.35 探针均已加守卫跳过）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-m137-') !== 0) {
        return
    }

    const TAG_ALL = 'ma137'
    const FALL_TAG = 'mysticartifacts:heavy_axe_fall_until'
    const FlagSpearItem = Java.loadClass('com.uniye.mysticartifacts.item.impl.FlagSpearItem')
    const ConfigClass = Java.loadClass('com.uniye.mysticartifacts.Config')
    const GeometryClass = Java.loadClass('com.uniye.mysticartifacts.entity.KatanaGhostWaveGeometry')
    const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-137] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-137] FAILED ' + detail)
        try {
            console.error('[PW-MA-137] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (stackError) {
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma137-failure')).then(function () {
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

    function commandFast(text) {
        return page.chat().command(text)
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


    function forgeData(entity) {
        let tag = new CompoundTag()
        entity.saveWithoutId(tag)
        if (tag.contains('ForgeData')) {
            return tag.getCompound('ForgeData')
        }
        return new CompoundTag()
    }

    function hasForgeTag(entity, key) {
        return Boolean(forgeData(entity).contains(key))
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

    function healthOf(tag) {
        let entity = findTagged(tag)
        return entity == null ? -1 : Number(entity.getHealth())
    }

    function dropOf(tag) {
        let h = healthOf(tag)
        return h < 0 ? -1 : round2(10000.0 - h)
    }

    function entitySnapshot(tag) {
        let e = findTagged(tag)
        if (e == null) {
            return null
        }
        return {
            health: round2(e.getHealth()),
            y: round2(e.getY()),
            onGround: Boolean(e.onGround()),
            hasMarker: hasForgeTag(e, FALL_TAG)
        }
    }

    function summonDummy(kind, tag, x, y, z, extraNbt) {
        let nbt = '{Silent:1b,NoAI:0b,PersistenceRequired:1b,Invulnerable:0b,Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f' +
            (extraNbt ? ',' + extraNbt : '') + '}'
        return command('summon minecraft:' + kind + ' ' + x + ' ' + y + ' ' + z + ' ' + nbt, 160)
    }

    function capture(name, preWaitMs) {
        stage = 'capture-' + name
        return page.waitForTimeout(preWaitMs == null ? 0 : preWaitMs).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function hitTypeNow() {
        try {
            return String(mc().hitResult.getType())
        } catch (err) {
            return 'err:' + err
        }
    }

    function lookAtPoint(tx, ty, tz) {
        let p = serverPlayer()
        let ex = Number(p.getX())
        let ey = Number(p.getEyeY())
        let ez = Number(p.getZ())
        let dx = tx - ex
        let dy = ty - ey
        let dz = tz - ez
        let horiz = Math.sqrt(dx * dx + dz * dz)
        let yaw = Math.atan2(-dx, dz) * 180.0 / Math.PI
        let pitch = -Math.atan2(dy, horiz) * 180.0 / Math.PI
        return page.look().set(yaw, pitch)
    }

    function pressAttack() {
        return page.input().press('attack')
    }

    function setCamera(kind) {
        let CameraType = Java.loadClass('net.minecraft.client.CameraType')
        let type = CameraType.FIRST_PERSON
        if (kind === 'THIRD_PERSON_BACK') {
            type = CameraType.THIRD_PERSON_BACK
        } else if (kind === 'THIRD_PERSON_FRONT') {
            type = CameraType.THIRD_PERSON_FRONT
        }
        mc().options.setCameraType(type)
        return page.waitForTimeout(60)
    }

    function resetFlagCombo() {
        return command('ma137_flag reset', 80)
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
            .then(function () { return command('kill @e[type=minecraft:item]', 80) })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 80) })
            .then(function () { return command('fill -12 148 -8 12 148 28 minecraft:stone', 150) })
            .then(function () { return command('fill -12 149 -8 12 149 28 minecraft:stone', 150) })
            .then(function () { return command('fill -12 150 -8 12 165 28 minecraft:air', 150) })
            .then(function () { return command('time set day', 80) })
            .then(function () { return command('weather clear', 80) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 200) })
    }

    // ==================== A. 旗枪 ====================

    function flagCharge() {
        return Number(FlagSpearItem.getCharge(serverPlayer().getMainHandItem()))
    }

    function flagStage() {
        return Number(forgeData(serverPlayer()).getInt('FlagSpearLastSwingStage'))
    }

    function equipChargedSpear(charge) {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:flag_spear{FlagSpearCharge:' + charge + '} 1', 260)
    }

    function testFlagEmptySwing() {
        stage = 'flag-empty'
        return setCamera('FIRST_PERSON')
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return resetFlagCombo() })
            .then(function () { return equipChargedSpear(6) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 -18', 220) })
            .then(function () { return summonDummy('pig', 'fs_a', -2.4, 150, 1.2) })
            .then(function () { return summonDummy('pig', 'fs_b', 2.8, 150, 0.8) })
            .then(function () { return summonDummy('pig', 'fs_c', 0.5, 150, -2.4) })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () {
                let ht = hitTypeNow()
                let info = { hitType: ht, healthBefore: [healthOf('fs_a'), healthOf('fs_b'), healthOf('fs_c')] }
                return pressAttack().then(function () { return page.waitForTimeout(110) })
                    .then(function () {
                        info.clientStage = flagStage()
                        info.charge = flagCharge()
                        return capture('flag-empty-fp-1')
                    })
                    .then(function () { return page.waitForTimeout(110) })
                    .then(function () { return capture('flag-empty-fp-2') })
                    .then(function () { return page.waitForTimeout(170) })
                    .then(function () { return capture('flag-empty-fp-3') })
                    .then(function () { return page.waitForTimeout(380) })
                    .then(function () {
                        info.stage = flagStage()
                        info.drops = [dropOf('fs_a'), dropOf('fs_b'), dropOf('fs_c')]
                        results.flagEmpty = info
                        record('flag-empty-swing', JSON.stringify(info))
                        check(ht === 'MISS' || ht === 'BLOCK', 'empty swing must not aim at an entity, hitType=' + ht)
                        check(info.stage === 1, 'empty swing should advance to stage 1, got ' + info.stage)
                        check(info.charge === 5, 'empty swing must consume one charge: ' + info.charge)
                        for (let i = 0; i < 3; i++) {
                            check(info.drops[i] > 0.5, 'empty swing target ' + i + ' was not damaged: ' + info.drops[i])
                        }
                    })
            })
    }

    function testFlagEntityAttack() {
        stage = 'flag-entity'
        return command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return resetFlagCombo() })
            .then(function () { return equipChargedSpear(6) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 220) })
            .then(function () { return summonDummy('pig', 'fs_main', 0.5, 150, 2.5) })
            .then(function () { return summonDummy('pig', 'fs_side', 2.7, 150, 1.0) })
            .then(function () { return page.waitForTimeout(700) })
            .then(function () { return lookAtPoint(0.5, 150.45, 2.5) })
            .then(function () { return page.waitForTimeout(350) })
            .then(function () {
                let ht = hitTypeNow()
                let info = { hitType: ht }
                return pressAttack().then(function () { return page.waitForTimeout(120) })
                    .then(function () {
                        info.stage = flagStage()
                        info.charge = flagCharge()
                        return page.waitForTimeout(650)
                    })
                    .then(function () {
                        info.primaryDrop = dropOf('fs_main')
                        info.sideDrop = dropOf('fs_side')
                        return page.waitForTimeout(600)
                    })
                    .then(function () {
                        info.primaryDropLater = dropOf('fs_main')
                        results.flagEntity = info
                        record('flag-entity-attack', JSON.stringify(info))
                        check(info.charge === 5, 'entity attack must consume one charge: ' + info.charge)
                        check(info.stage === 1, 'first charged swing after reset must be stage 1, got ' + info.stage)
                        check(info.primaryDrop > 4.0 && info.primaryDrop <= 11.0,
                            'primary target must be hit exactly once: ' + info.primaryDrop)
                        check(Math.abs(info.primaryDropLater - info.primaryDrop) < 0.01,
                            'primary target was damaged more than once: ' + info.primaryDrop + ' -> ' + info.primaryDropLater)
                        check(info.sideDrop > 0.5, 'secondary target missed by charged AoE: ' + info.sideDrop)
                    })
            })
    }

    function testFlagComboAndDeplete() {
        stage = 'flag-combo'
        let stages = []
        let charges = []
        let extraDrops = []
        let chain = setCamera('FIRST_PERSON')
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return resetFlagCombo() })
            .then(function () { return equipChargedSpear(6) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 -16', 220) })
            .then(function () { return summonDummy('pig', 'fs_cycle', -2.2, 150, 1.2) })
            .then(function () { return summonDummy('pig', 'fs_extra', 2.7, 150, 1.2) })
            .then(function () { return page.waitForTimeout(900) })
        for (let i = 0; i < 6; i++) {
            chain = chain.then(function (idx) {
                return function () {
                    return page.waitForTimeout(780)
                        .then(function () { return pressAttack() })
                        .then(function () { return page.waitForTimeout(120) })
                        .then(function () {
                            stages.push(flagStage())
                            charges.push(flagCharge())
                            return page.waitForTimeout(360)
                        })
                        .then(function () { extraDrops.push(dropOf('fs_extra')) })
                }
            }(i))
        }
        return chain.then(function () {
            let info = { stages: stages, charges: charges, extraDrops: extraDrops }
            results.flagCombo = info
            record('flag-combo-deplete', JSON.stringify(info))
            let expectedStages = [1, 2, 3, 4, 1, 2]
            let expectedCharges = [5, 4, 3, 2, 1, 0]
            for (let i = 0; i < 6; i++) {
                check(stages[i] === expectedStages[i], 'stage[' + i + '] expected ' + expectedStages[i] + ' got ' + stages[i])
                check(charges[i] === expectedCharges[i], 'charge[' + i + '] expected ' + expectedCharges[i] + ' got ' + charges[i])
            }
            // 零充能：对空气不再触发范围挥舞；直接命中实体仍是普通攻击且不波及旁边目标
            // 连续 6 次范围挥舞的击退会把目标推出近战距离/范围，先拉回原位再验证零充能行为
            return command('tp @e[tag=fs_cycle] 0.5 150 2.5', 180)
                .then(function () { return command('tp @e[tag=fs_extra] 2.7 150 1.2', 180) })
                .then(function () { return command('tp @s 0.5 150 0.5 0 -16', 220) })
                .then(function () { return page.waitForTimeout(850) })
                .then(function () {
                    let beforeExtra = dropOf('fs_extra')
                    return pressAttack().then(function () { return page.waitForTimeout(320) })
                        .then(function () {
                            let afterEmpty = { extraDrop: round2(dropOf('fs_extra') - beforeExtra), charge: flagCharge() }
                            record('flag-zero-charge-empty', JSON.stringify(afterEmpty))
                            check(afterEmpty.charge === 0, 'zero charge must stay zero: ' + afterEmpty.charge)
                            check(afterEmpty.extraDrop <= 0.01, 'zero charge empty swing must not deal AoE: ' + afterEmpty.extraDrop)
                            return command('tp @s 0.5 150 0.5 0 0', 200)
                                .then(function () { return lookAtPoint(0.5, 150.45, 2.5) })
                        })
                })
                .then(function () { return page.waitForTimeout(450) })
                .then(function () {
                    let cycleBefore = dropOf('fs_cycle')
                    let extraBefore = dropOf('fs_extra')
                    let ht = hitTypeNow()
                    results.zeroAim = entitySnapshot('fs_cycle')
                    return pressAttack().then(function () { return page.waitForTimeout(500) })
                        .then(function () {
                            let zeroHit = {
                                hitType: ht,
                                cycleDrop: round2(dropOf('fs_cycle') - cycleBefore),
                                extraDrop: round2(dropOf('fs_extra') - extraBefore),
                                charge: flagCharge()
                            }
                            results.flagZeroNormal = zeroHit
                            record('flag-zero-charge-normal-attack', JSON.stringify(zeroHit))
                            check(zeroHit.cycleDrop > 0.5, 'zero charge normal melee attack must damage primary: ' + zeroHit.cycleDrop)
                            check(zeroHit.extraDrop <= 0.01, 'zero charge normal attack must not cause AoE: ' + zeroHit.extraDrop)
                        })
                })
        })
    }

    function testFlagMiningHold() {
        stage = 'flag-mining'
        return command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return resetFlagCombo() })
            .then(function () { return equipChargedSpear(3) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 72', 250) })
            .then(function () { return summonDummy('pig', 'fs_mine', -2.4, 150, 1.0) })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () {
                let before = dropOf('fs_mine')
                return page.input().hold('attack', 1400)
                    .then(function () { return page.waitForTimeout(250) })
                    .then(function () {
                        let info = {
                            chargeAfterHold: flagCharge(),
                            mineDrop: round2(dropOf('fs_mine') - before),
                            stage: flagStage(),
                            hitType: hitTypeNow()
                        }
                        results.flagMining = info
                        record('flag-leftclick-block-hold', JSON.stringify(info))
                        check(info.chargeAfterHold === 2,
                            'holding left click on a block must consume exactly one charge, got ' + info.chargeAfterHold)
                        check(info.mineDrop > 0.5, 'left click block start must trigger AoE: ' + info.mineDrop)
                    })
            })
    }

    function testFlagVisualCycle() {
        stage = 'flag-visual'
        let chain = command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return resetFlagCombo() })
            .then(function () { return equipChargedSpear(6) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 -8', 220) })
            .then(function () { return page.waitForTimeout(800) })
        for (let i = 0; i < 4; i++) {
            chain = chain.then(function (idx) {
                return function () {
                    let cam = idx === 2 || idx === 3 ? 'THIRD_PERSON_FRONT' : 'THIRD_PERSON_BACK'
                    return page.waitForTimeout(400)
                        .then(function () { return setCamera('FIRST_PERSON') })
                        .then(function () { return page.waitForTimeout(60) })
                        .then(function () { return pressAttack() })
                        .then(function () { return page.waitForTimeout(90) })
                        .then(function () { return capture('flag-swing-s' + (idx + 1) + '-fp') })
                        .then(function () { return setCamera(cam) })
                        .then(function () { return page.waitForTimeout(70) })
                        .then(function () { return capture('flag-swing-s' + (idx + 1) + '-tp') })
                        .then(function () {
                            let st = flagStage()
                            record('flag-swing-stage-' + (idx + 1), 'stage=' + st + ' charge=' + flagCharge() + ' camera=' + cam)
                            check(st === idx + 1, 'visual cycle stage ' + (idx + 1) + ' expected ' + (idx + 1) + ', got ' + st)
                        })
                }
            }(i))
        }
        return chain.then(function () { return setCamera('FIRST_PERSON') })
    }

    function testFlagPlantedRegression() {
        stage = 'flag-planted'
        return command('kill @e[tag=' + TAG_ALL + ']', 120)
            .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 120) })
            .then(function () { return command('effect clear @s', 80) })
            .then(function () { return equipChargedSpear(0) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 28', 250) })
            .then(function () { return summonDummy('pig', 'pl_a', -1.6, 150, 3.0) })
            .then(function () { return summonDummy('pig', 'pl_b', 2.6, 150, 4.6) })
            .then(function () { return page.waitForTimeout(1200) })
            .then(function () { return page.input().hold('use', 140) })
            .then(function () { return page.waitForTimeout(1700) })
            .then(function () {
                let planted = null
                let it = serverLevel().getAllEntities().iterator()
                while (it.hasNext()) {
                    let e = it.next()
                    try {
                        if (String(e.getClass().getName()).indexOf('FlagSpearEntity') >= 0 && e.isPlanted()) {
                            planted = e
                            break
                        }
                    } catch (err) {
                    }
                }
                check(planted != null, 'thrown flag spear did not plant in ground')
                let info = { planted: true, x: round2(planted.getX()), y: round2(planted.getY()), z: round2(planted.getZ()) }
                let a0 = dropOf('pl_a')
                let b0 = dropOf('pl_b')
                return page.waitForTimeout(1500).then(function () {
                    info.earlyDrops = [round2(dropOf('pl_a') - a0), round2(dropOf('pl_b') - b0)]
                    return page.waitForTimeout(2400)
                }).then(function () {
                    info.lateDrops = [round2(dropOf('pl_a') - a0), round2(dropOf('pl_b') - b0)]
                    info.attackStage = planted.isAlive() ? Number(planted.getAttackStage()) : -1
                    results.flagPlanted = info
                    record('flag-planted-regression', JSON.stringify(info))
                    check(info.lateDrops[0] > 0.5 && info.lateDrops[1] > 0.5,
                        'planted spear burst must damage nearby targets: ' + JSON.stringify(info.lateDrops))
                    let grew = info.lateDrops[0] > info.earlyDrops[0] + 0.5 || info.lateDrops[1] > info.earlyDrops[1] + 0.5
                    check(grew, 'planted spear must keep periodic bursts: early=' + JSON.stringify(info.earlyDrops) + ' late=' + JSON.stringify(info.lateDrops))
                    check(info.attackStage >= 1, 'planted spear must advance attack stage: ' + info.attackStage)
                })
            })
            .then(function () { return command('kill @e[type=mysticartifacts:flag_spear]', 100) })
    }

    // ==================== B. 武士刀射程 ====================

    function testKatanaRange() {
        stage = 'katana-range'
        let info = {}
        return command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 80) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 80) })
            .then(function () {
                info.configRange = Number(ConfigClass.KatanaGhostSlashRange)
                info.defaultRange = Number(GeometryClass.DEFAULT_RANGE)
                info.maxRange = Number(GeometryClass.MAX_RANGE)
                info.clamp12 = Number(GeometryClass.effectiveGhostRange(12.0))
                info.clamp64 = Number(GeometryClass.effectiveGhostRange(64.0))
                info.clamp0 = Number(GeometryClass.effectiveGhostRange(0.0))
                info.clamp5 = Number(GeometryClass.effectiveGhostRange(5.0))
                record('katana-range-config', JSON.stringify(info))
                check(Math.abs(info.configRange - 7.0) < 1.0E-6,
                    'runtime KatanaGhostSlashRange must be 7.0 even with legacy 12.0 toml, got ' + info.configRange)
                check(Math.abs(info.clamp12 - 7.0) < 1.0E-6 && Math.abs(info.clamp64 - 7.0) < 1.0E-6,
                    'legacy range 12/64 must clamp to 7.0: ' + info.clamp12 + '/' + info.clamp64)
                check(Math.abs(info.clamp0 - 7.0) < 1.0E-6 && Math.abs(info.clamp5 - 5.0) < 1.0E-6,
                    'invalid/zero range must fall back to 7.0 and min stays 5.0: ' + info.clamp0 + '/' + info.clamp5)
            })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 220) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 220) })
            .then(function () { return summonDummy('pig', 'kat_near', 0.5, 150, 6.6) })
            .then(function () { return summonDummy('pig', 'kat_far', 0.5, 150, 9.6) })
            .then(function () { return page.waitForTimeout(300) })
            .then(function () { return command('ma137_trace start', 80) })
            .then(function () { return command('mag_probe fire', 80) })
            .then(function () { return page.waitForTimeout(1300) })
            .then(function () {
                info.nearDrop = dropOf('kat_near')
                info.farDrop = dropOf('kat_far')
                return page.waitForTimeout(700)
            })
            .then(function () {
                info.nearDropLater = dropOf('kat_near')
                return command('ma137_trace dump', 200)
            })
            .then(function () {
                results.katanaRange = info
                record('katana-range-damage', JSON.stringify(info))
                check(info.nearDrop > 0.5, 'target within 7 blocks must be damaged: ' + info.nearDrop)
                check(info.farDrop <= 0.01, 'target beyond 7 blocks must not be damaged: ' + info.farDrop)
                check(Math.abs(info.nearDropLater - info.nearDrop) < 0.01,
                    'target must not keep taking damage after reaching range: ' + info.nearDrop + ' -> ' + info.nearDropLater)
            })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
    }

    // ==================== C. 重斧 ====================

    function selectHeavyAxe() {
        return command('item replace entity @s hotbar.1 with mysticartifacts:heavy_axe 1', 200)
            .then(function () { return page.inventory().selectHotbar(1) })
            .then(function () { return page.waitForTimeout(220) })
            .then(function () {
                let held = String(serverPlayer().getMainHandItem().getItem())
                check(held.indexOf('heavy_axe') >= 0, 'heavy axe is not in main hand: ' + held)
            })
    }

    function waitForAxeSettle(tag, maxMs, minMs) {
        let waited = 0
        function step() {
            let e = findTagged(tag)
            let settled = e == null || !hasForgeTag(e, FALL_TAG)
            if (e != null && e.isAlive() && !settled && waited < maxMs) {
                waited += 100
                return page.waitForTimeout(100).then(step)
            }
            return page.waitForTimeout(1)
        }
        return page.waitForTimeout(minMs == null ? 900 : minMs).then(step)
    }

    function axeAttack(tag, verb, extraCommand, mode, waitMs, extraWait) {
        let extra = extraWait == null ? 800 : extraWait
        return page.waitForTimeout(3350)
            .then(function () { return commandFast('ma137_axe ' + verb + ' ' + tag) })
            .then(function () { return extraCommand ? page.waitForTimeout(60).then(function () { return commandFast(extraCommand) }) : page.waitForTimeout(1) })
            .then(function () { return page.waitForTimeout(120) })
            .then(function () {
                let snap = entitySnapshot(tag)
                let settlePromise = mode === 'poll'
                    ? waitForAxeSettle(tag, 6500, 900)
                    : page.waitForTimeout(waitMs == null ? 2900 : waitMs)
                return settlePromise.then(function () {
                    let landed = entitySnapshot(tag)
                    return page.waitForTimeout(extra).then(function () {
                        let after = entitySnapshot(tag)
                        return { afterHit: snap, landed: landed, afterWait: after }
                    })
                })
            })
    }

    function heavyCase(name, kind, tag, setupCommands, extraCommand, landWait, extraWait, checkBody, targetY, targetNbt) {
        stage = 'heavy-' + name
        let chain = command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return command('tp @s 0.5 150 0.5 0 10', 180) })
        for (let i = 0; i < setupCommands.length; i++) {
            chain = chain.then(function (cmd) { return function () { return command(cmd, 140) } }(setupCommands[i]))
        }
        chain = chain.then(function () { return summonDummy(kind, tag, 0.5, targetY == null ? 150 : targetY, 2.4, targetNbt) })
            .then(function () { return page.waitForTimeout(300) })
            .then(function () { return axeAttack(tag, 'hit', extraCommand, landWait, extraWait) })
            .then(function (snap) {
                let info = { target: kind, tag: tag, before: 10000.0, afterHit: snap.afterHit, landed: snap.landed, afterWait: snap.afterWait }
                if (snap.afterHit != null) {
                    info.hitDrop = round2(10000.0 - snap.afterHit.health)
                    if (snap.afterWait != null) {
                        info.impactDrop = round2(snap.afterHit.health - snap.afterWait.health)
                        info.totalDrop = round2(10000.0 - snap.afterWait.health)
                    } else if (snap.landed != null) {
                        info.impactDrop = round2(snap.afterHit.health - snap.landed.health)
                        info.totalDrop = round2(10000.0 - snap.landed.health)
                    }
                }
                results['heavy_' + name] = info
                record('heavy-' + name, JSON.stringify(info))
                checkBody(info, snap)
                return info
            })
        return chain
    }

    function testHeavyAxeAll() {
        stage = 'heavy-axe-setup'
        // 夜间避免僵尸在白天燃烧掉血干扰生命值对比（防火效果也同时保留）
        return command('time set midnight', 120)
            .then(function () { return selectHeavyAxe() })
            .then(function () { return heavyCase('zombie', 'zombie', 'axe_zombie', [], null, 'poll', null, function (info) {
                check(info.hitDrop > 4.0, 'zombie direct hit damage missing: ' + info.hitDrop)
                check(info.impactDrop > 8.0, 'zombie impact damage missing: ' + info.impactDrop)
                check(info.afterWait.hasMarker === false, 'zombie marker was not cleared')
                check(Math.abs(info.afterWait.health - info.landed.health) < 0.01, 'zombie impact settled more than once')
            }, null, 'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}]') })
            .then(function () { return heavyCase('chicken', 'chicken', 'axe_chicken', [], null, 'poll', null, function (info) {
                check(info.hitDrop > 4.0, 'chicken direct hit damage missing: ' + info.hitDrop)
                check(info.impactDrop > 8.0, 'FALL_DAMAGE_IMMUNE chicken must still take impact damage: ' + info.impactDrop)
                check(info.afterWait.hasMarker === false, 'chicken marker was not cleared')
                check(Math.abs(info.afterWait.health - info.landed.health) < 0.01, 'chicken impact settled more than once')
            }) })
            .then(function () { return heavyCase('tick_fallback', 'pig', 'axe_tick', [],
                'effect give @e[tag=axe_tick,limit=1] minecraft:slow_falling 12 0 true', 'poll', 900, function (info) {
                    check(info.hitDrop > 4.0, 'slow-fall pig direct hit damage missing: ' + info.hitDrop)
                    check(info.impactDrop > 8.0, 'slow-fall pig (no LivingFallEvent) must be settled by tick fallback: ' + info.impactDrop)
                    check(info.afterWait.hasMarker === false, 'slow-fall pig marker was not cleared')
                    check(Math.abs(info.afterWait.health - info.landed.health) < 0.01, 'tick fallback settled more than once')
                }) })
            .then(function () { return heavyCase('set_health_fallback', 'pig', 'axe_resist', [],
                'effect give @e[tag=axe_resist,limit=1] minecraft:resistance 10 4 true', 'poll', 800, function (info) {
                    check(info.hitDrop > 4.0, 'resistant pig direct hit damage missing: ' + info.hitDrop)
                    check(info.impactDrop > 8.0, 'generic-ineffective pig must receive direct health fallback damage: ' + info.impactDrop)
                    check(info.afterWait.hasMarker === false, 'resistant pig marker was not cleared')
                    check(Math.abs(info.afterWait.health - info.landed.health) < 0.01, 'fallback deducted health more than once')
                }) })
            .then(function () { return heavyCase('low_roof', 'cow', 'axe_roof',
                ['fill -2 152 2 3 152 10 minecraft:stone'], null, 'poll', 800, function (info) {
                    check(info.hitDrop > 4.0, 'roof cow direct hit damage missing: ' + info.hitDrop)
                    check(info.impactDrop > 8.0, 'low roof cow impact damage missing: ' + info.impactDrop)
                    check(info.afterWait.hasMarker === false, 'roof cow marker was not cleared')
                }) })
            .then(function () { return command('fill -2 152 2 3 152 10 minecraft:air', 120) })
            .then(function () { return heavyCase('high_fall', 'pig', 'axe_high',
                ['fill -1 154 0 2 154 3 minecraft:stone', 'tp @s 0.5 155 0.5 0 12'], 'fill -1 154 0 2 154 3 minecraft:air', 'poll', 800, function (info) {
                    check(info.hitDrop > 4.0, 'high fall pig direct hit damage missing: ' + info.hitDrop)
                    check(info.impactDrop > 18.0, 'high fall actual drop distance must increase impact damage: ' + info.impactDrop)
                }, 155) })
            .then(function () { return command('fill -1 154 0 2 154 3 minecraft:air', 120) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 10', 180) })
            .then(function () {
                stage = 'heavy-grounded'
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
                    .then(function () { return summonDummy('pig', 'axe_ground', 0.5, 150, 2.4) })
                    .then(function () { return page.waitForTimeout(450) })
                    .then(function () { return command('ma137_axe marktagged axe_ground', 180) })
                    .then(function () {
                        let e = findTagged('axe_ground')
                        return {
                            markerAfterMark: e == null ? false : hasForgeTag(e, FALL_TAG),
                            health: e == null ? -1 : round2(e.getHealth())
                        }
                    })
                    .then(function (initial) {
                        return page.waitForTimeout(1500).then(function () {
                            let e = findTagged('axe_ground')
                            let mid = {
                                health: e == null ? -1 : round2(e.getHealth()),
                                marker: e == null ? false : hasForgeTag(e, FALL_TAG),
                                onGround: e == null ? null : Boolean(e.onGround())
                            }
                            return page.waitForTimeout(4300).then(function () {
                                let e2 = findTagged('axe_ground')
                                let end = {
                                    health: e2 == null ? -1 : round2(e2.getHealth()),
                                    marker: e2 == null ? false : hasForgeTag(e2, FALL_TAG)
                                }
                                let info = { initial: initial, mid: mid, end: end }
                                results.heavy_grounded = info
                                record('heavy-grounded', JSON.stringify(info))
                                check(initial.markerAfterMark === true, 'grounded target should be marked for tracking')
                                check(Math.abs(mid.health - 10000.0) < 0.01 && Math.abs(end.health - 10000.0) < 0.01,
                                    'target that never left ground must not take impact damage: ' + mid.health + '/' + end.health)
                                check(mid.marker === true, 'grounded target marker must remain while not airborne')
                                check(end.marker === false, 'grounded target marker must expire and be cleaned')
                            })
                        })
                    })
            })
            .then(function () { return heavyCase('water', 'pig', 'axe_water',
                [], 'fill 0 150 2 2 150 8 minecraft:water', 'poll', 700, function (info) {
                    check(info.hitDrop > 4.0, 'water pig direct damage missing: ' + info.hitDrop)
                    check(Math.abs(info.impactDrop) < 0.01, 'water landing must clear state without impact damage: ' + info.impactDrop)
                    check(info.afterWait.hasMarker === false, 'water landing marker was not cleared')
                }) })
            .then(function () { return command('fill 0 150 2 2 150 8 minecraft:air', 150) })
            .then(function () {
                stage = 'heavy-relaunch'
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
                    .then(function () { return summonDummy('pig', 'axe_re', 0.5, 150, 2.4) })
                    .then(function () { return page.waitForTimeout(300) })
                    .then(function () { return axeAttack('axe_re', 'hit', null, 'poll', null, 800) })
                    .then(function (first) {
                        let firstTotal = round2(10000.0 - first.afterWait.health)
                        return page.waitForTimeout(200).then(function () { return axeAttack('axe_re', 'hit', null, 'poll', null, 800) })
                            .then(function (second) {
                                let info = {
                                    firstTotal: firstTotal,
                                    secondAfterHit: second.afterHit,
                                    secondLanded: second.landed,
                                    secondAfterWait: second.afterWait
                                }
                                info.secondImpact = round2(second.afterHit.health - second.afterWait.health)
                                info.secondTotal = round2(10000.0 - second.afterWait.health)
                                results.heavy_relaunch = info
                                record('heavy-relaunch', JSON.stringify(info))
                                check(firstTotal > 15.0, 'first launch did not settle: ' + firstTotal)
                                check(info.secondImpact > 8.0, 'second launch impact missing: ' + info.secondImpact)
                                check(info.secondTotal > firstTotal + 15.0, 'second launch did not settle independently: ' + firstTotal + ' -> ' + info.secondTotal)
                                check(second.afterWait.hasMarker === false, 'relaunch marker was not cleared')
                            })
                    })
            })
            .then(function () {
                stage = 'heavy-death'
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
                    .then(function () { return command('summon minecraft:zombie 0.5 150 2.4 {Silent:1b,NoAI:0b,PersistenceRequired:1b,Tags:["' + TAG_ALL + '","axe_dying"],' +
                        'ActiveEffects:[{Id:12b,Amplifier:0b,Duration:1200}],' +
                        'Attributes:[{Name:"minecraft:generic.max_health",Base:20.0d},{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:20.0f}', 200) })
                    .then(function () { return page.waitForTimeout(300) })
                    .then(function () { return page.waitForTimeout(3350) })
                    .then(function () { return command('ma137_axe hit axe_dying', 250) })
                    .then(function () { return page.waitForTimeout(3200) })
                    .then(function () {
                        let e = findTagged('axe_dying')
                        let alive = e != null && e.isAlive()
                        let info = { aliveAfterLanding: alive, removed: e == null }
                        results.heavy_death = info
                        record('heavy-death', JSON.stringify(info))
                        check(!alive, 'zombie should die from heavy axe direct + impact damage')
                    })
            })
            .then(function () {
                stage = 'heavy-creative'
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
                    .then(function () { return command('gamemode creative @s', 140) })
                    .then(function () {
                        let p = serverPlayer()
                        let before = round2(p.getHealth())
                        return command('ma137_axe markplayer', 160).then(function () {
                            let info = {
                                creativeBefore: before,
                                creativeAfter: round2(p.getHealth()),
                                creativeMarker: hasForgeTag(p, FALL_TAG),
                                creative: Boolean(p.isCreative())
                            }
                            return command('gamemode spectator @s', 140).then(function () {
                                let beforeS = round2(p.getHealth())
                                return command('ma137_axe markplayer', 160).then(function () {
                                    info.spectatorBefore = beforeS
                                    info.spectatorAfter = round2(p.getHealth())
                                    info.spectatorMarker = hasForgeTag(p, FALL_TAG)
                                    info.spectator = Boolean(p.isSpectator())
                                    results.heavy_creative_spectator = info
                                    record('heavy-creative-spectator', JSON.stringify(info))
                                    check(info.creativeMarker === false, 'creative target must not be marked')
                                    check(Math.abs(info.creativeAfter - info.creativeBefore) < 0.01,
                                        'creative target must not lose health: ' + info.creativeBefore + ' -> ' + info.creativeAfter)
                                    check(info.spectatorMarker === false, 'spectator target must not be marked')
                                    check(Math.abs(info.spectatorAfter - info.spectatorBefore) < 0.01,
                                        'spectator target must not lose health: ' + info.spectatorBefore + ' -> ' + info.spectatorAfter)
                                    return command('gamemode survival @s', 140)
                                })
                            })
                        })
                    })
            })
            .then(function () {
                stage = 'heavy-natural'
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
                    .then(function () { return command('summon minecraft:pig 0.5 156 6.0 {Silent:1b,NoAI:0b,PersistenceRequired:1b,Tags:["' + TAG_ALL + '","axe_natural"],' +
                        'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f}', 180) })
                    .then(function () { return page.waitForTimeout(2600) })
                    .then(function () {
                        let e = findTagged('axe_natural')
                        let info = {
                            naturalDrop: dropOf('axe_natural'),
                            hasMarker: e == null ? null : hasForgeTag(e, FALL_TAG),
                            y: e == null ? -1 : round2(e.getY())
                        }
                        results.heavy_natural = info
                        record('heavy-natural-fall', JSON.stringify(info))
                        check(info.naturalDrop > 0.5 && info.naturalDrop < 8.0,
                            'natural fall must keep vanilla damage: ' + info.naturalDrop)
                        check(info.hasMarker === false, 'unattacked entity must not receive heavy axe marker')
                    })
            })
    }

    function runScenario() {
        return setupArena()
            .then(function () { return testFlagEmptySwing() })
            .then(function () { return testFlagEntityAttack() })
            .then(function () { return testFlagComboAndDeplete() })
            .then(function () { return testFlagMiningHold() })
            .then(function () { return testFlagVisualCycle() })
            .then(function () { return testFlagPlantedRegression() })
            .then(function () { return testKatanaRange() })
            .then(function () { return testHeavyAxeAll() })
            .then(function () {
                stage = 'cleanup'
                return setCamera('FIRST_PERSON')
                    .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
                    .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 80) })
                    .then(function () { return command('fill -2 152 2 3 152 10 minecraft:air', 100) })
                    .then(function () { return command('fill 0 150 2 2 150 8 minecraft:air', 100) })
                    .then(function () { return command('gamemode survival @s', 100) })
                    .then(function () { return command('effect clear @s', 80) })
                    .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 80) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            })
            .then(function () {
                record('ma137-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'MysticArtifacts 1.1.37 acceptance probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma137-probe-started', 'PASS', 'isolated MysticArtifacts 1.1.37 acceptance probe')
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
