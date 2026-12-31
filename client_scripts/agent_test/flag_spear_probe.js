/*
 * 旗枪（mysticartifacts:flag_spear）赤红鎏金材质 + 动态旗布 + 攻击特效实机探针。
 * 仅当 Playwright run id 以 pwsp-fs- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 * 验证并截图：资源加载、第三人称/第一人称手持、移动旗布拖曳、右键投掷飞行、插地、
 * 空目标持续飘扬与周期插地挥舞、多把插地旗枪、充能发光、四段充能攻击挥舞与收势。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-fs-') !== 0) {
        return
    }

    const CameraType = Java.loadClass('net.minecraft.client.CameraType')
    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-FS] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-FS] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('fs-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function wait(ms) {
        return page.waitForTimeout(ms == null ? 120 : ms)
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 130 : waitMs)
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

    function setCamera(type) {
        try {
            mc().options.setCameraType(type)
        } catch (error) {
            console.error('[PW-FS] setCamera failed: ' + error)
        }
        return wait(350)
    }

    function giveSpear(charge) {
        return command('item replace entity @s weapon.mainhand with mysticartifacts:flag_spear' +
            '{FlagSpearCharge:' + charge + '} 1', 220)
    }

    function readCharge() {
        try {
            let stack = mc().player.getMainHandItem()
            if (stack.isEmpty()) return -1
            let tag = stack.nbt
            return tag == null ? 0 : Number(tag.getInt('FlagSpearCharge'))
        } catch (error) {
            return -2
        }
    }

    function settleInitialScreen(attempts) {
        return page.waitForTimeout(1000).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'DeathScreen') {
                return wait(1500).then(function () {
                    return page.locator('translation=deathScreen.respawn').click()
                }).then(function () { return wait(1500) })
            }
            if ((type === '' || type === 'LevelLoadingScreen' || type === 'ReceivingLevelScreen') && attempts > 1) {
                return settleInitialScreen(attempts - 1)
            }
            return null
        }).catchError(function () {
            return attempts > 1 ? settleInitialScreen(attempts - 1) : null
        })
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return wait(3000)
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
            return wait(2500)
        })
    }

    function verifyTextures() {
        stage = 'verify-textures'
        let paths = [
            'textures/item/flag_spear.png', 'textures/item/flag_spear_held.png', 'textures/item/flag_spear_thrown.png',
            'textures/entity/flag_spear/pole.png', 'textures/entity/flag_spear/blade.png',
            'textures/entity/flag_spear/banner.png', 'textures/entity/flag_spear/banner_emissive.png',
            'textures/entity/flag_spear/ribbon.png',
            'textures/effect/flag_spear/slash_red.png', 'textures/effect/flag_spear/slash_gold.png',
            'textures/effect/flag_spear/slash_core.png', 'textures/effect/flag_spear/slash_noise.png',
            'textures/effect/flag_spear/rune_atlas.png', 'textures/effect/flag_spear/sparkle.png',
            'textures/effect/flag_spear/fragment.png', 'textures/effect/flag_spear/ground_wave.png',
            'textures/effect/flag_spear/energy_line.png'
        ]
        let missing = []
        for (let i = 0; i < paths.length; i++) {
            try {
                let present = mc().getResourceManager().getResource(
                    new ResourceLocation('mysticartifacts', paths[i])).isPresent()
                if (!present) missing.push(paths[i])
            } catch (error) {
                missing.push(paths[i] + ':' + String(error))
            }
        }
        results.textures = { checked: paths.length, missing: missing }
        record('textures-loaded', JSON.stringify(results.textures))
        check(missing.length === 0, 'missing flag spear textures: ' + JSON.stringify(missing))
        return wait(1)
    }

    function dumpPlanted(tag) {
        try {
            let FlagSpearEntity = Java.loadClass('com.uniye.mysticartifacts.entity.FlagSpearEntity')
            let list = mc().level.getEntitiesOfClass(FlagSpearEntity, mc().player.getBoundingBox().inflate(60.0))
            let arr = []
            for (let i = 0; i < list.size(); i++) {
                let e = list.get(i)
                arr.push('pos=' + Number(e.getX()).toFixed(2) + ',' + Number(e.getY()).toFixed(2) + ',' + Number(e.getZ()).toFixed(2) + ' planted=' + e.isPlanted() + ' normal=' + String(e.getPlantNormal()) + ' pose=' + String(e.getPlantPose()))
            }
            record('entities-' + tag, JSON.stringify(arr))
        } catch (error) {
            record('entities-' + tag + '-err', String(error))
        }
        return wait(1)
    }

    function resetPosition() {
        return command('tp @s 0.5 151 0.5 0 0', 180)
            .then(function () { return command('effect clear @s', 60) })
    }

    function swingAndCapture(stageName, waitMs, captureName) {
        stage = stageName
        return command('fs_probe swing', 0)
            .then(function () { return wait(waitMs) })
            .then(function () { return capture(captureName) })
    }

    function swingFrames(prefix) {
        return command('kill @e[type=minecraft:cow]', 80)
            .then(function () { return command('summon minecraft:cow 0.5 151 3.5 {NoAI:1b,PersistenceRequired:1b}', 160) })
            .then(function () { return command('fs_probe swing', 0) })
            .then(function () { return wait(130) })
            .then(function () { return capture(prefix + '-a') })
            .then(function () { return capture(prefix + '-b', 85) })
            .then(function () { return capture(prefix + '-c', 95) })
            .then(function () { return capture(prefix + '-d', 120) })
    }

    function runScenario() {
        return verifyTextures()
            .then(function () { return command('gamerule doMobSpawning false', 80) })
            .then(function () { return command('gamemode creative @s', 150) })
            .then(function () { return command('time set noon', 200) })
            .then(function () { return command('weather clear', 150) })
            .then(function () { return command('tp @s 0.5 151 0.5 0 0', 250) })
            .then(function () { return command('fs_probe clear', 150) })
            .then(function () { return command('kill @e[type=minecraft:cow]', 100) })

            // 1. 第三人称静止手持
            .then(function () { return giveSpear(0) })
            .then(function () { return setCamera(CameraType.THIRD_PERSON_BACK) })
            .then(function () { return wait(700) })
            .then(function () { return capture('third-person-idle') })
            .then(function () { return capture('third-person-idle-b', 160) })

            // 2. 第一人称静止手持
            .then(function () { return setCamera(CameraType.FIRST_PERSON) })
            .then(function () { return wait(600) })
            .then(function () { return capture('first-person-idle') })

            // 3. 移动时旗面向后飘动
            .then(function () { return setCamera(CameraType.THIRD_PERSON_BACK) })
            .then(function () {
                stage = 'move-forward'
                let p = page.input().down ? page.input().down('forward') : Promise.resolve()
                return p.catchError(function (error) {
                    record('move-down-note', String(error))
                }).then(function () { return wait(300) })
                    .then(function () { return capture('third-person-moving') })
                    .then(function () {
                        return page.input().up ? page.input().up('forward').catchError(function () { }) : null
                    })
            })
            .then(function () { return resetPosition() })

            // 4. 右键投掷飞行（真实 use 触发）
            .then(function () {
                stage = 'throw'
                return command('tp @s 0.5 151 0.5 0 18', 220)
            })
            .then(function () {
                return page.input().hold('use', 80).catchError(function (error) {
                    record('use-hold-note', String(error))
                })
            })
            .then(function () { return capture('throw-flight', 55) })
            .then(function () { return wait(1100) })
            .then(function () { return command('fs_probe clear', 150) })

            // 5/6/7. 固定插地：持续飘扬 + 周期性挥旗（无敌人）
            .then(function () {
                stage = 'planted'
                return command('tp @s 0.5 151 0.5 0 8', 220)
            })
            .then(function () { return command('summon mysticartifacts:flag_spear 0.5 152.2 4.5 {Motion:[0.0d,-1.6d,0.0d]}', 100) })
            .then(function () { return wait(250) })
            .then(function () { return command('tp @s -3.0 151 6.5 -117 3', 220) })
            .then(function () { return wait(180) })
            .then(function () { return dumpPlanted('single') })
            .then(function () { return capture('planted-idle-a') })
            .then(function () { return capture('planted-idle-b', 130) })
            .then(function () { return capture('planted-idle-c', 130) })
            .then(function () { stage = 'planted-burst-frames'; return wait(90) })
            .then(function () { return capture('planted-burst-1') })
            .then(function () { return capture('planted-burst-2', 100) })
            .then(function () { return capture('planted-burst-3', 100) })
            .then(function () { return capture('planted-burst-4', 100) })
            .then(function () { return capture('planted-burst-5', 100) })
            .then(function () { return capture('planted-burst-6', 100) })
            .then(function () { return capture('planted-burst-7', 100) })
            .then(function () { return capture('planted-burst-8', 100) })
            .then(function () { return capture('planted-burst-9', 100) })
            .then(function () { return capture('planted-burst-10', 100) })

            // 8. 多把插地旗枪同时存在
            .then(function () { stage = 'multi-planted'; return command('fs_probe clear', 120) })
            .then(function () { return command('tp @s 0.5 151 -7.0 0 8', 200) })
            .then(function () { return command('summon mysticartifacts:flag_spear -1.6 152.2 -3.0 {Motion:[0.0d,-1.6d,0.0d]}', 70) })
            .then(function () { return command('summon mysticartifacts:flag_spear 0.5 152.2 -3.0 {Motion:[0.0d,-1.6d,0.0d]}', 70) })
            .then(function () { return command('summon mysticartifacts:flag_spear 2.6 152.2 -3.0 {Motion:[0.0d,-1.6d,0.0d]}', 100) })
            .then(function () { return wait(260) })
            .then(function () { return command('tp @s -2.0 151 -8.5 -24 4', 220) })
            .then(function () { return wait(260) })
            .then(function () { return dumpPlanted('multi') })
            .then(function () { return capture('multi-planted-1') })
            .then(function () { return capture('multi-planted-2', 220) })
            .then(function () { return capture('multi-planted-3', 220) })
            .then(function () { return capture('multi-planted-4', 220) })
            .then(function () { return command('fs_probe clear', 150) })

            // 9. 充能发光状态
            .then(function () {
                stage = 'charge-glow'
                return command('tp @s 0.5 151 0.5 0 0', 200)
            })
            .then(function () { return giveSpear(6) })
            .then(function () { return wait(700) })
            .then(function () { return capture('charge-glow-first') })
            .then(function () { return setCamera(CameraType.THIRD_PERSON_BACK) })
            .then(function () { return capture('charge-glow-third') })

            // 10-13. 四段充能攻击（真实 player.attack 触发 AttackEntityEvent）
            .then(function () {
                stage = 'charge-attacks'
                return command('summon minecraft:cow 0.5 151 3.5 {NoAI:1b,PersistenceRequired:1b}', 260)
            })
            .then(function () { return wait(450) })
            .then(function () { return capture('stage0-before') })
            .then(function () { return swingFrames('stage1-sweep-left') })
            .then(function () { return wait(780) })
            .then(function () { return swingFrames('stage2-sweep-right') })
            .then(function () { return wait(780) })
            .then(function () { return swingFrames('stage3-rising-slash') })
            .then(function () { return wait(820) })
            .then(function () { return swingFrames('stage4-finisher') })
            .then(function () { return wait(780) })
            // 14. 收势余辉消散
            .then(function () { return capture('recovery-afterglow') })
            .then(function () { return capture('recovery-afterglow-b', 450) })
            // 第五次回卷到第一段，补第一人称挥舞
            .then(function () { return setCamera(CameraType.FIRST_PERSON) })
            .then(function () { return swingFrames('stage1-first-person') })
            .then(function () { return wait(600) })
            .then(function () {
                let charge = readCharge()
                results.afterFiveSwings = { charge: charge }
                record('charge-consumed', 'charge after 5 charged swings from 6 = ' + charge)
                check(charge === 1, 'expected 1 charge left after 5 charged swings from 6, got ' + charge)
                return wait(1)
            })
            .then(function () {
                stage = 'done'
                record('fs-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'Flag spear visuals + effect probe passed')
            }).catchError(fail)
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('fs-probe-started', 'PASS', 'isolated flag spear visual probe')
            enterWorld(String(PlaywrightTest.worldName())).then(function () {
                return runScenario()
            }).then(function () {
                return wait(300)
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
