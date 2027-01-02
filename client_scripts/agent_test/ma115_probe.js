/*
 * MysticArtifacts 1.1.35 隔离实机验收探针（旗枪 / 鬼刀剑气 / 重斧）。
 * runId 前缀：pwsp-ma-port-ma115-（由 main.js 的 pwsp-ma-port- 排除；旧移植探针已加守卫跳过本前缀）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-ma115-') !== 0) {
        return
    }
    if (probeRunId.indexOf('-diag') > 0) {
        return
    }

    const TAG_ALL = 'ma115'
    const CAM_TAG = 'ma115_cam'
    const FALL_TAG = 'mysticartifacts:heavy_axe_fall_until'
    const TRACE_FILE = 'E:/MinecraftProject/Docs/Evidence/20261231-2132-MysticWeapons115/rapid-trace.json'

    let page = null
    let stage = 'startup'
    let results = {}
    let vis = {}
    let visActive = false
    let visError = null
    let clientTick = 0

    // 客户端逐 tick 采样：记录剑气实体在客户端实际被创建/渲染的帧数（验证客户端可见性）
    ClientEvents.tick(function () {
        if (!visActive) {
            return
        }
        try {
            clientTick++
            let level = mc().level
            if (level == null) {
                return
            }
            let it = level.entitiesForRendering().iterator()
            while (it.hasNext()) {
                let e = it.next()
                try {
                    if (String(e.getClass().getName()).indexOf('KatanaSlashEntity') >= 0 && e.getStyle() === 1) {
                        let id = String(Number(e.getId()))
                        let rec = vis[id]
                        if (rec == null) {
                            rec = { frames: 0, firstTick: -1, lastTick: -1, fadeFrames: 0, samples: [] }
                            vis[id] = rec
                        }
                        rec.frames++
                        let tick = clientTick
                        if (rec.firstTick < 0) rec.firstTick = tick
                        rec.lastTick = tick
                        let fade = -1
                        try { fade = Number(e.getFadeAge()) } catch (err) { fade = -1 }
                        if (fade >= 0) rec.fadeFrames++
                        if (rec.samples.length < 12) {
                            rec.samples.push({
                                t: tick,
                                x: Math.round(Number(e.getX()) * 100) / 100,
                                y: Math.round(Number(e.getY()) * 100) / 100,
                                z: Math.round(Number(e.getZ()) * 100) / 100,
                                fade: fade
                            })
                        }
                    }
                } catch (err) {
                }
            }
        } catch (err) {
            if (visError == null) { visError = String(err) }
        }
    })

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-115] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-115] FAILED ' + detail)
        try {
            console.error('[PW-MA-115] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (stackError) {
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma115-failure')).then(function () {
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

    function findTagged(tag) {
        let level = serverLevel()
        let iterator = level.getAllEntities().iterator()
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

    function entityInfo(tag) {
        let entity = findTagged(tag)
        if (entity == null) {
            return null
        }
        return {
            id: Number(entity.getId()),
            health: Number(entity.getHealth()),
            x: Number(entity.getX()),
            y: Number(entity.getY()),
            z: Number(entity.getZ()),
            onGround: Boolean(entity.onGround()),
            hasMarker: Boolean(entity.persistentData.contains(FALL_TAG))
        }
    }

    function allWaves() {
        let list = []
        let it = serverLevel().getAllEntities().iterator()
        while (it.hasNext()) {
            let e = it.next()
            try {
                if (String(e.getClass().getName()).indexOf('KatanaSlashEntity') >= 0) {
                    list.push(e)
                }
            } catch (err) {
            }
        }
        return list
    }

    function clearWavesAsync() {
        stage = 'clear-waves'
        return command('kill @e[type=mysticartifacts:katana_slash]', 90)
    }

    function prepareGhostKatana() {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword' +
            '{KatanaEnergy:15,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 220)
    }

    function cameraDiag(tag) {
        results['cam_' + tag] = 'skipped'
    }

    function waveDiag(tag) {
        let list = allWaves()
        if (list.length === 0) {
            results['wave_' + tag] = 'none'
            return
        }
        let w = list[0]
        let o = w.getWaveOrientation()
        results['wave_' + tag] = {
            pos: [Math.round(Number(w.getX()) * 100) / 100, Math.round(Number(w.getY()) * 100) / 100, Math.round(Number(w.getZ()) * 100) / 100],
            roll: Number(w.getRotationRoll()),
            dir: [Number(w.getWaveDirectionX()), Number(w.getWaveDirectionY()), Number(w.getWaveDirectionZ())],
            normal: [Number(o.getForwardX()), Number(o.getForwardY()), Number(o.getForwardZ())],
            localX: [Number(o.getRightX()), Number(o.getRightY()), Number(o.getRightZ())],
            localY: [Number(o.getUpX()), Number(o.getUpY()), Number(o.getUpZ())]
        }
    }

    function capture(name, preWaitMs) {
        stage = 'capture-' + name
        return page.waitForTimeout(preWaitMs == null ? 0 : preWaitMs).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function burstCapture(prefix, count, intervalMs) {
        let chain = page.waitForTimeout(1)
        for (let i = 0; i < count; i++) {
            chain = chain.then(function (idx) {
                return function () {
                    return page.waitForTimeout(intervalMs == null ? 35 : intervalMs).then(function () {
                        return page.screenshot().capture(screenshotPath(prefix + '-' + (idx + 1)))
                    })
                }
            }(i))
        }
        return chain.then(function () {
            record('screenshot:' + prefix, prefix + '-1..' + count)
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
            return page.waitForTimeout(1800)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'DeathScreen') {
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
        return command('gamerule doDaylightCycle false', 80)
            .then(function () { return command('gamerule doWeatherCycle false', 80) })
            .then(function () { return command('gamerule doMobSpawning false', 80) })
            .then(function () { return command('gamerule mobGriefing false', 80) })
            .then(function () { return command('gamemode survival @s', 120) })
            .then(function () { return command('effect clear @s', 100) })
            .then(function () { return command('clear @s', 100) })
            .then(function () { return command('kill @e[type=minecraft:item]', 100) })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return command('kill @e[type=minecraft:armor_stand,tag=' + CAM_TAG + ']', 100) })
            .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 100) })
            .then(function () { return command('fill -12 148 -8 12 148 28 minecraft:stone', 200) })
            .then(function () { return command('fill -12 149 -8 12 149 28 minecraft:stone', 200) })
            .then(function () { return command('fill -12 150 -8 12 165 28 minecraft:air', 200) })
            .then(function () { return command('time set day', 100) })
            .then(function () { return command('weather clear', 100) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            .then(function () { return command('summon minecraft:armor_stand 0.5 151.6 0.5 {Invisible:1b,NoGravity:1b,Marker:1b,Silent:1b,Invulnerable:1b,Tags:["' + CAM_TAG + '","' + TAG_ALL + '"]}', 200) })
    }

    // ---------- 摄像机辅助：用隐形盔甲架作为自由相机实体 ----------
    function lookFrom(px, py, pz, tx, ty, tz) {
        // 使用第三人称相机（避免第一人称手持物品叠加进自由相机画面）：
        // 将隐形盔甲架放在期望机位沿视线后退 4 格，第三人称相机位于其后方 4 格 = 期望机位。
        let dx = tx - px
        let dy = ty - py
        let dz = tz - pz
        let len = Math.sqrt(dx * dx + dy * dy + dz * dz)
        check(len > 0.001, 'camera target equals position')
        let sx = px + dx / len * 4.0
        let sy = py + dy / len * 4.0
        let sz = pz + dz / len * 4.0
        let fx = px + dx / len * 10.0
        let fy = py + dy / len * 10.0
        let fz = pz + dz / len * 10.0
        stage = 'lookFrom-tp'
        return command('tp @e[type=minecraft:armor_stand,tag=' + CAM_TAG + ',limit=1] ' +
            sx + ' ' + sy + ' ' + sz + ' facing ' + fx + ' ' + fy + ' ' + fz, 180)
            .then(function () {
                stage = 'lookFrom-stand'
                let stand = findTagged(CAM_TAG)
                if (stand == null) {
                    throw new Error('camera armor stand missing')
                }
                let standId = Number(stand.getId())
                stage = 'lookFrom-client-entity'
                let clientEntity = mc().level.getEntity(standId)
                if (clientEntity == null) {
                    throw new Error('camera armor stand not present on client: id=' + standId)
                }
                stage = 'lookFrom-camera-type'
                mc().options.setCameraType(Java.loadClass('net.minecraft.client.CameraType').THIRD_PERSON_BACK)
                stage = 'lookFrom-set-camera-entity'
                mc().setCameraEntity(clientEntity)
                stage = 'lookFrom-wait'
                return page.waitForTimeout(200)
            })
    }

    function resetCamera() {
        try {
            mc().options.setCameraType(Java.loadClass('net.minecraft.client.CameraType').FIRST_PERSON)
            mc().setCameraEntity(mc().player)
        } catch (err) {
        }
        return page.waitForTimeout(80)
    }

    function freezeGame() {
        stage = 'freeze'
        try {
            mc().pauseGame(true)
            return page.waitForTimeout(120)
        } catch (err) {
            results.pauseError = String(err)
            return page.waitForTimeout(30)
        }
    }

    function unfreezeGame() {
        stage = 'unfreeze'
        try {
            let scr = mc().screen
            if (scr != null) {
                mc().setScreen(null)
            } else {
                mc().pauseGame(false)
            }
        } catch (err) {
            results.unpauseError = String(err)
        }
        return page.waitForTimeout(120)
    }

    function frozenCapture(name) {
        return freezeGame()
            .then(function () { return capture(name) })
            .then(function () { return unfreezeGame() })
    }

    // ---------- 旗枪 ----------
    function testFlagPose() {
        stage = 'flag-pose'
        let info = {}
        return resetCamera()
            .then(function () { return command('gamemode survival @s', 100) })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:flag_spear 1', 200) })
            .then(function () { return command('item replace entity @s weapon.offhand with minecraft:air 1', 150) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            // 正面（相机在玩家面向 +Z 的正前方）
            .then(function () { return lookFrom(0.5, 151.6, 4.2, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-front') })
            // 右侧面（右手持旗，相机在 -X 侧）
            .then(function () { return lookFrom(-4.2, 151.6, 0.5, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-side-right') })
            // 左侧面
            .then(function () { return lookFrom(5.2, 151.6, 0.5, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-side-left') })
            // 背面
            .then(function () { return lookFrom(0.5, 151.6, -3.4, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-back') })
            // 双持（左右手各一把）
            .then(function () { return command('item replace entity @s weapon.offhand with mysticartifacts:flag_spear 1', 200) })
            .then(function () { return lookFrom(0.5, 151.6, 4.4, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-dual-front') })
            .then(function () { return lookFrom(-4.4, 151.6, 0.5, 0.5, 151.15, 0.5) })
            .then(function () { return capture('flag-dual-side') })
            .then(function () { return command('item replace entity @s weapon.offhand with minecraft:air 1', 150) })
            // 第一人称
            .then(function () { return resetCamera() })
            .then(function () { return page.waitForTimeout(200) })
            .then(function () { return capture('flag-first-person') })
            // 原版剑对照（同一相机机位）
            .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:iron_sword 1', 200) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 220) })
            .then(function () { return lookFrom(-4.2, 151.6, 0.5, 0.5, 151.15, 0.5) })
            .then(function () { return capture('sword-side-right') })
            .then(function () { return lookFrom(0.5, 151.6, 4.2, 0.5, 151.15, 0.5) })
            .then(function () { return capture('sword-front') })
            .then(function () {
                results.flagPose = info
                return resetCamera()
            })
    }

    // ---------- 鬼刀剑气视觉 ----------
    function testKatanaVisuals() {
        function frozenShot(name) {
            return freezeGame()
                .then(function () { waveDiag(name) })
                .then(function () { return capture(name) })
                .then(function () { return unfreezeGame() })
        }
        return resetCamera()
            .then(function () { return command('kill @e[type=minecraft:armor_stand,tag=' + CAM_TAG + ']', 100) })
            .then(function () { return command('summon minecraft:armor_stand 0.5 151.6 0.5 {Invisible:1b,NoGravity:1b,Marker:1b,Silent:1b,Invulnerable:1b,Tags:[' + String.fromCharCode(34) + CAM_TAG + String.fromCharCode(34) + ',' + String.fromCharCode(34) + TAG_ALL + String.fromCharCode(34) + ']}', 200) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            .then(function () { return prepareGhostKatana() })
            .then(function () { return clearWavesAsync() })
            // 第一人称真实发射（冻结帧）
            .then(function () { stage = 'katana-fp-fire'; return command('mag_probe fire', 40) })
            .then(function () {
                let waves = allWaves()
                check(waves.length >= 1, 'first person fire did not create wave')
                let w = waves[0]
                let info = {
                    count: waves.length,
                    speed: Number(w.getDeltaMovement().length()),
                    roll: Number(w.getRotationRoll()),
                    offset: Number(w.getRotationOffset()),
                    dir: [Number(w.getWaveDirectionX()), Number(w.getWaveDirectionY()), Number(w.getWaveDirectionZ())]
                }
                results.firstPersonFire = info
                record('katana-first-person-fire', JSON.stringify(info))
                check(Math.abs(info.speed - 2.5) < 0.01, 'ghost speed must be 2.5, got ' + info.speed)
                return frozenShot('katana-first-person')
            }).then(function () { return clearWavesAsync() })
            // 静态波形截图期间隐藏玩家模型并收起手持物，避免遮挡/名牌干扰
            .then(function () { return command('kill @e[type=minecraft:item]', 100) })
            .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 120) })
            .then(function () { return command('effect give @s minecraft:invisibility 9999 0 true', 120) })
            // 侧视（相机 +X 侧，与飞行同高，正对平面）
            .then(function () { return lookFrom(5.5, 151.62, 4.5, 0.5, 151.62, 4.5) })
            .then(function () { cameraDiag('side') })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-side'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 0', 40)
                    .then(function () { return frozenShot('katana-side') })
            }).then(function () { return clearWavesAsync() })
            // 侧上视角
            .then(function () { return lookFrom(4.5, 153.2, 5.0, 0.5, 151.6, 4.5) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-side-elevated'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 0', 40)
                    .then(function () { return frozenShot('katana-side-elevated') })
            }).then(function () { return clearWavesAsync() })
            // 俯视
            .then(function () { return lookFrom(0.5, 157.0, 4.5, 0.5, 151.62, 4.5) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-top'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 0', 40)
                    .then(function () { return frozenShot('katana-top') })
            }).then(function () { return clearWavesAsync() })
            // 正面观察（相机迎向飞行方向）
            .then(function () { return lookFrom(0.5, 151.62, 10.5, 0.5, 151.62, 4.5) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-front'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 0', 40)
                    .then(function () { return frozenShot('katana-front') })
            }).then(function () { return clearWavesAsync() })
            // 背面观察（相机在飞行起点后方）
            .then(function () { return lookFrom(0.5, 151.62, -1.0, 0.5, 151.62, 4.5) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-back'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 0', 40)
                    .then(function () { return frozenShot('katana-back') })
            }).then(function () { return clearWavesAsync() })
            // 滚转 30 度侧视
            .then(function () { return lookFrom(5.5, 151.62, 4.5, 0.5, 151.62, 4.5) })
            .then(function () { return clearWavesAsync() })
            .then(function () {
                stage = 'katana-roll'
                return command('mag_probe spawn 0.5 151.62 2.0 0 0 1 30', 40)
                    .then(function () { return frozenShot('katana-roll30') })
            }).then(function () { return clearWavesAsync() })
            // 居合冲刺（第一人称冻结帧）
            .then(function () { return resetCamera() })
            .then(function () { return command('effect clear @s', 120) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 220) })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:0L} 1', 200) })
            .then(function () {
                stage = 'katana-dash'
                return command('mag_probe dash', 35).then(function () { return frozenShot('dash-first-person') })
            }).then(function () { return clearWavesAsync() })
            .then(function () { return resetCamera() })
    }

    function setStaticPlayerPose() {
        return command('tp @s 0.5 150 0.5 0 0', 200)
    }

    // ---------- 鬼刀剑气功能：伤害 / 穿透 / 墙 / 射程 / 终点不续伤 ----------
    function summonDummy(kind, tag, x, y, z, ai) {
        let noAi = ai ? '' : 'NoAI:1b,'
        return command(
            'summon minecraft:' + kind + ' ' + x + ' ' + y + ' ' + z + ' ' +
            '{Silent:1b,' + noAi + 'PersistenceRequired:1b,Invulnerable:0b,Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},' +
            '{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f}',
            220
        )
    }

    function testKatanaDamage() {
        stage = 'katana-damage-setup'
        return resetCamera()
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 150) })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 200) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            .then(function () { return clearWavesAsync() })
            // 多目标穿透
            .then(function () { return summonDummy('pig', 'kat_p1', 0.5, 150, 3.2) })
            .then(function () { return summonDummy('pig', 'kat_p2', 0.5, 150, 5.6) })
            .then(function () { return summonDummy('pig', 'kat_p3', 0.5, 150, 8.0) })
            .then(function () { return page.waitForTimeout(250) })
            .then(function () { return command('mag_probe fire', 100) })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () {
                let drops = []
                let tags = ['kat_p1', 'kat_p2', 'kat_p3']
                for (let i = 0; i < tags.length; i++) {
                    drops.push(10000.0 - healthOf(tags[i]))
                }
                results.pierce = { drops: drops, after900ms: true }
                record('katana-pierce', JSON.stringify(results.pierce))
                for (let i = 0; i < drops.length; i++) {
                    check(drops[i] > 0.5, 'pierce target ' + i + ' was not damaged: ' + drops[i])
                }
                return page.waitForTimeout(700)
            }).then(function () {
                let drops2 = []
                let tags = ['kat_p1', 'kat_p2', 'kat_p3']
                for (let i = 0; i < tags.length; i++) {
                    drops2.push(10000.0 - healthOf(tags[i]))
                }
                results.pierceAfterExtraWait = { drops: drops2 }
                record('katana-pierce-no-repeat', JSON.stringify(results.pierceAfterExtraWait))
                check(Math.abs(drops2[0] - results.pierce.drops[0]) < 0.01
                    && Math.abs(drops2[1] - results.pierce.drops[1]) < 0.01
                    && Math.abs(drops2[2] - results.pierce.drops[2]) < 0.01, 'pierce damage applied more than once')
                return command('kill @e[tag=kat_p1]', 100)
                    .then(function () { return command('kill @e[tag=kat_p2]', 100) })
                    .then(function () { return command('kill @e[tag=kat_p3]', 100) })
            })
            // 墙前/墙后
            .then(function () { return command('fill -3 150 6 3 154 6 minecraft:stone', 180) })
            .then(function () { return summonDummy('pig', 'kat_front', 0.5, 150, 4.0) })
            .then(function () { return summonDummy('pig', 'kat_back', 0.5, 150, 9.0) })
            .then(function () { return page.waitForTimeout(200) })
            .then(function () { return command('mag_probe fire', 100) })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () {
                let front = 10000.0 - healthOf('kat_front')
                let back = 10000.0 - healthOf('kat_back')
                results.wall = { frontDamage: front, behindDamage: back, wavesLeft: allWaves().length }
                record('katana-wall', JSON.stringify(results.wall))
                check(front > 0.5, 'target before wall was not damaged: ' + front)
                check(back <= 0.01, 'target behind wall was damaged through wall: ' + back)
                check(allWaves().length === 0, 'wave should be in fade/gone after wall impact')
                return command('fill -3 150 6 3 154 6 minecraft:air', 150)
                    .then(function () { return command('kill @e[tag=kat_front]', 80) })
                    .then(function () { return command('kill @e[tag=kat_back]', 80) })
            })
            // 射程与终点不续伤：近端 13.5 命中一次，远端 17 不命中
            .then(function () { return summonDummy('pig', 'kat_near', 0.5, 150, 13.5) })
            .then(function () { return summonDummy('pig', 'kat_far', 0.5, 150, 17.0) })
            .then(function () { return page.waitForTimeout(200) })
            .then(function () { return command('mag_probe fire', 100) })
            .then(function () { return page.waitForTimeout(1200) })
            .then(function () {
                let near1 = 10000.0 - healthOf('kat_near')
                let far1 = 10000.0 - healthOf('kat_far')
                results.range = { nearDamage: near1, farDamage: far1, wavesLeft: allWaves().length }
                record('katana-range', JSON.stringify(results.range))
                check(near1 > 0.5, 'target within range was not damaged: ' + near1)
                check(far1 <= 0.01, 'target beyond range was damaged: ' + far1)
                return page.waitForTimeout(700)
            }).then(function () {
                let near2 = 10000.0 - healthOf('kat_near')
                results.rangeAfterWait = { nearDamage: near2 }
                record('katana-range-no-linger', JSON.stringify(results.rangeAfterWait))
                check(Math.abs(near2 - results.range.nearDamage) < 0.01,
                    'damage continued during fade / after reaching range')
                return command('kill @e[tag=kat_near]', 80)
                    .then(function () { return command('kill @e[tag=kat_far]', 80) })
            })
            // 贴地/向下发射：不穿地、不崩溃、有可见存活
            .then(function () { return command('tp @s 0.5 150 0.5 0 55', 200) })
            .then(function () { return command('mag_probe fire', 50) })
            .then(function () {
                let w = allWaves()
                let entry = { created: w.length, ghosts: 0, y: -1, dirY: 0 }
                for (let i = 0; i < w.length; i++) {
                    if (w[i].getStyle() === 1) {
                        entry.ghosts++
                        entry.y = Math.round(Number(w[i].getY()) * 100) / 100
                        entry.dirY = Math.round(Number(w[i].getWaveDirectionY()) * 1000) / 1000
                    }
                }
                results.downward = entry
                return page.waitForTimeout(200)
            }).then(function () {
                results.downward.after250ms = allWaves().length
                record('katana-downward', JSON.stringify(results.downward))
                check(results.downward.ghosts >= 1, 'downward fire created no ghost wave')
                check(results.downward.dirY < -0.5, 'downward direction mismatch: ' + results.downward.dirY)
                return clearWavesAsync()
            })
            // 向上发射：沿准星上升、姿态有限、可见
            .then(function () { return command('tp @s 0.5 150 0.5 0 -55', 200) })
            .then(function () { return command('mag_probe fire', 50) })
            .then(function () {
                let w = allWaves()
                let entry = { created: w.length, ghosts: 0, y: -1, dirY: 0, finite: false }
                for (let i = 0; i < w.length; i++) {
                    if (w[i].getStyle() === 1) {
                        entry.ghosts++
                        entry.y = Math.round(Number(w[i].getY()) * 100) / 100
                        entry.dirY = Math.round(Number(w[i].getWaveDirectionY()) * 1000) / 1000
                        entry.finite = Boolean(w[i].getWaveOrientation().isFinite())
                    }
                }
                results.upward = entry
                return page.waitForTimeout(300)
            }).then(function () {
                results.upward.after300msCount = allWaves().length
                record('katana-upward', JSON.stringify(results.upward))
                check(results.upward.ghosts >= 1, 'upward fire created no ghost wave')
                check(results.upward.dirY > 0.5, 'upward direction mismatch: ' + results.upward.dirY)
                check(results.upward.finite, 'upward orientation not finite')
                check(results.upward.y > 152.0, 'upward wave did not rise: y=' + results.upward.y)
                return clearWavesAsync()
            })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
    }

    // ---------- 快速连续发射（真实冷却 20 次） ----------
    function testRapidFire() {
        stage = 'rapid-fire'
        return clearWavesAsync()
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 200) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
            .then(function () {
                vis = {}
                visActive = true
                return command('ma115_trace start', 150)
            })
            // 发射过程中抓取连续帧
            .then(function () { return page.waitForTimeout(900) })
            .then(function () { return capture('rapid-firing-1') })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () { return capture('rapid-firing-2') })
            .then(function () { return page.waitForTimeout(900) })
            .then(function () { return capture('rapid-firing-3') })
            .then(function () { return page.waitForTimeout(5200) })
            .then(function () { return command('ma115_trace dump', 300) })
            .then(function () {
                visActive = false
                let ids = Object.keys(vis)
                let visibleCount = 0
                let framesTotal = 0
                let fadeCount = 0
                let perWave = []
                for (let i = 0; i < ids.length; i++) {
                    let c = vis[ids[i]]
                    if (c.frames > 0) visibleCount++
                    framesTotal += c.frames
                    if (c.fadeFrames > 0) fadeCount++
                    perWave.push({
                        id: Number(ids[i]),
                        clientFrames: c.frames,
                        clientFadeFrames: c.fadeFrames,
                        firstTick: c.firstTick,
                        lastTick: c.lastTick,
                        samples: c.samples
                    })
                }
                results.rapidFireClient = {
                    distinctWavesSeenOnClient: ids.length,
                    visibleCount: visibleCount,
                    framesTotal: framesTotal,
                    fadeObservedWaves: fadeCount,
                    perWave: perWave
                }
                record('katana-rapid-fire-client', JSON.stringify({
                    distinctWavesSeenOnClient: ids.length,
                    visibleCount: visibleCount,
                    framesTotal: framesTotal,
                    fadeObservedWaves: fadeCount,
                    visError: visError
                }))
                record('vis-error', String(visError))
                record('katana-rapid-fire-client-waves', JSON.stringify(perWave))
                check(ids.length === 20, 'expected exactly 20 distinct waves on client, got ' + ids.length)
                check(visibleCount === ids.length, 'some waves had 0 client frames')
                check(framesTotal / ids.length >= 8, 'client visible lifetime too short: avgFrames=' + (framesTotal / ids.length))
                return page.waitForTimeout(200)
            })
    }

    // ---------- 重斧 ----------
    function attackOnce(kind, tag, x, y, z) {
        let state = {}
        return command('kill @e[tag=' + TAG_ALL + ']', 100)
            .then(function () { return command('item replace entity @s hotbar.1 with mysticartifacts:heavy_axe 1', 200) })
            .then(function () { return page.inventory().selectHotbar(1) })
            .then(function () { return command('item replace entity @s weapon.offhand with minecraft:air 1', 80) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 15', 200) })
            .then(function () { return page.waitForTimeout(3300) })
            .then(function () { return summonDummy(kind, tag, x, y, z, true) })
            .then(function () { return page.waitForTimeout(300) })
            .then(function () {
                let held = String(serverPlayer().getMainHandItem().getItem())
                state.held = held
                record('heavy-axe-held', held + ' attackStrength=' + String(mc().player.getAttackStrengthScale(0.5)))
                return command('ma115_axe hit ' + tag, 80)
            })
            .then(function () { return page.waitForTimeout(60) })
            .then(function () {
                let e = findTagged(tag)
                if (e != null && Math.abs(10000.0 - Number(e.getHealth())) < 0.01) {
                    return page.waitForTimeout(1200).then(function () {
                        return command('ma115_axe hit ' + tag, 80)
                    })
                }
                return page.waitForTimeout(1)
            })
            .then(function () {
                let e = findTagged(tag)
                check(e != null, 'axe target missing after hit: ' + tag)
                state.afterHit = Number(e.getHealth())
                state.airY = Number(e.getY())
                state.airMarker = Boolean(e.persistentData.contains(FALL_TAG))
                return page.waitForTimeout(2600)
            })
            .then(function () {
                let e = findTagged(tag)
                check(e != null, 'axe target missing after landing: ' + tag)
                state.landed = Number(e.getHealth())
                state.landedY = Number(e.getY())
                state.landedOnGround = Boolean(e.onGround())
                state.landedMarker = Boolean(e.persistentData.contains(FALL_TAG))
                return page.waitForTimeout(600)
            })
            .then(function () {
                let e = findTagged(tag)
                state.afterExtraWait = e == null ? -1 : Number(e.getHealth())
                state.before = 10000.0
                state.hitDrop = Math.round((state.before - state.afterHit) * 100) / 100
                state.fallDrop = Math.round((state.afterHit - state.landed) * 100) / 100
                state.totalDrop = Math.round((state.before - state.afterExtraWait) * 100) / 100
                state.extraDrop = Math.round((state.landed - state.afterExtraWait) * 100) / 100
                return state
            })
    }

    function testHeavyAxe() {
        stage = 'heavy-axe'
        let table = {}
        return command('gamemode survival @s', 100)
            .then(function () { return command('effect clear @s', 80) })
            .then(function () { return command('setblock 0 151 2 minecraft:air replace', 100) })
            // 普通猪
            .then(function () { return attackOnce('pig', 'axe_pig', 0.5, 150, 2.4) })
            .then(function (s) {
                table.pig = s
                record('heavy-axe-pig', JSON.stringify(s))
                check(s.hitDrop > 0.5, 'pig direct hit damage missing')
                check(s.fallDrop > 3.0, 'pig extra fall damage missing: ' + s.fallDrop)
                check(Math.abs(s.extraDrop) < 0.01, 'pig damage applied more than once: ' + s.extraDrop)
                check(!s.landedMarker, 'pig fall marker not cleared after landing')
                return command('kill @e[tag=axe_pig]', 100)
            })
            // 普通牛
            .then(function () { return attackOnce('cow', 'axe_cow', 0.5, 150, 2.4) })
            .then(function (s) {
                table.cow = s
                record('heavy-axe-cow', JSON.stringify(s))
                check(s.hitDrop > 0.5, 'cow direct hit damage missing')
                check(s.fallDrop > 3.0, 'cow extra fall damage missing: ' + s.fallDrop)
                check(Math.abs(s.extraDrop) < 0.01, 'cow damage applied more than once')
                return command('kill @e[tag=axe_cow]', 100)
            })
            // 低顶棚普通牛（2 格高顶棚）
            .then(function () { return command('fill -1 152 2 2 152 15 minecraft:stone', 150) })
            .then(function () { return attackOnce('cow', 'axe_cow_roof', 0.5, 150, 2.4) })
            .then(function (s) {
                table.cowRoof = s
                record('heavy-axe-cow-roof', JSON.stringify(s))
                check(s.hitDrop + s.fallDrop > 9.5, 'roof cow extra fall damage missing: total=' + s.totalDrop + ' hit=' + s.hitDrop)
                check(s.totalDrop > 9.5, 'roof cow total damage should include fall: ' + s.totalDrop)
                check(Math.abs(s.extraDrop) < 0.01, 'roof cow damage applied more than once')
                check(!s.landedMarker, 'roof cow fall marker not cleared after landing')
                return command('kill @e[tag=axe_cow_roof]', 100)
                    .then(function () { return command('fill -1 152 2 2 152 15 minecraft:air', 120) })
            })
            // 鸡（原版免摔生物）：受直接伤害 + 击飞，落地不扣血
            .then(function () { return attackOnce('chicken', 'axe_chicken', 0.5, 150, 2.4) })
            .then(function (s) {
                table.chicken = s
                record('heavy-axe-chicken', JSON.stringify(s))
                check(s.hitDrop > 0.5, 'chicken direct hit damage missing')
                check(Math.abs(s.fallDrop) < 0.05, 'fall-immune chicken must not take extra fall damage: ' + s.fallDrop)
                check(Math.abs(s.extraDrop) < 0.01, 'chicken damage applied more than once')
                check(!s.landedMarker, 'chicken fall marker not cleared after landing')
                return command('kill @e[tag=axe_chicken]', 100)
            })
            // 未被攻击的实体：保持原版摔落伤害
            .then(function () {
                stage = 'heavy-axe-untouched'
                return command('item replace entity @s weapon.mainhand with minecraft:air 1', 120)
                    .then(function () { return summonDummy('pig', 'axe_untouched', 4.5, 160, 4.5, true) })
                    .then(function () { return page.waitForTimeout(2600) })
                    .then(function () {
                        let e = findTagged('axe_untouched')
                        check(e != null, 'untouched pig missing')
                        let drop = 10000.0 - Number(e.getHealth())
                        let marker = Boolean(e.persistentData.contains(FALL_TAG))
                        let info = { fallDamage: Math.round(drop * 100) / 100, marker: marker, onGround: Boolean(e.onGround()) }
                        table.untouched = info
                        record('heavy-axe-untouched', JSON.stringify(info))
                        check(drop > 4.0 && drop < 9.5, 'vanilla fall damage baseline unexpected: ' + drop)
                        check(!marker, 'untouched entity must not receive heavy axe marker')
                        return command('kill @e[tag=axe_untouched]', 100)
                    })
            })
            // 创造模式玩家：不受额外伤害、不残留标记
            .then(function () {
                stage = 'heavy-axe-creative'
                return command('gamemode creative @s', 150)
                    .then(function () { return command('effect clear @s', 80) })
                    .then(function () { return command('kill @e[tag=axe_zombie]', 80) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
                    .then(function () { return command('summon minecraft:zombie 0.5 150 1.8 {Silent:1b,PersistenceRequired:1b,Tags:["' + TAG_ALL + '","axe_zombie"],HandItems:[{id:"mysticartifacts:heavy_axe",Count:1b},{}],Attributes:[{Name:"minecraft:generic.movement_speed",Base:0.0d}]}', 200) })
                    .then(function () { return page.waitForTimeout(3000) })
                    .then(function () {
                        let p = serverPlayer()
                        let info = {
                            health: Number(p.getHealth()),
                            maxHealth: Number(p.getMaxHealth()),
                            marker: Boolean(p.persistentData.contains(FALL_TAG)),
                            creative: Boolean(mc().player.isCreative())
                        }
                        table.creative = info
                        record('heavy-axe-creative', JSON.stringify(info))
                        check(info.marker === false, 'creative player must not carry fall marker')
                        check(info.health >= info.maxHealth - 0.01, 'creative player lost health: ' + info.health)
                        return command('kill @e[tag=axe_zombie]', 80)
                            .then(function () { return command('gamemode survival @s', 120) })
                    })
            })
            .then(function () {
                results.heavyAxe = table
                return command('kill @e[tag=' + TAG_ALL + ']', 100)
            })
    }

    function runScenario() {
        return setupArena()
            .then(function () { return testFlagPose() })
            .then(function () { return testKatanaVisuals() })
            .then(function () { return testKatanaDamage() })
            .then(function () { return testRapidFire() })
            .then(function () { return testHeavyAxe() })
            .then(function () {
                stage = 'cleanup'
                return resetCamera()
                    .then(function () { return command('kill @e[type=minecraft:armor_stand,tag=' + CAM_TAG + ']', 100) })
                    .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
                    .then(function () { return clearWavesAsync() })
                    .then(function () { return command('gamemode survival @s', 100) })
                    .then(function () { return command('item replace entity @s weapon.mainhand with minecraft:air 1', 100) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            })
            .then(function () {
                record('ma115-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'MysticArtifacts 1.1.35 acceptance probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma115-probe-started', 'PASS', 'isolated MysticArtifacts 1.1.35 acceptance probe')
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
