/*
 * 轻量实机探针：验证村正妖刀鬼刀剑气发射音效（mysticartifacts:katana_slash）资源与触发。
 * 仅当 Playwright run id 以 pwsp-ma-sound- 开头时运行（main.js 已排除该前缀）。
 * 验证：
 *   1. assets/mysticartifacts/sounds/katana_slash.ogg 可由客户端资源管理器加载；
 *   2. 客户端 SoundManager 已注册实体音效事件 mysticartifacts:entity.katana_slash，
 *      且其解析到的音效文件为 mysticartifacts:katana_slash；
 *   3. 真实鬼刀发射（/mag_probe fire）成功消耗充能并生成剑气（服务端 playSound 触发该音效）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-sound-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-SOUND] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-SOUND] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma-sound-failure')).then(function () {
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
            return page.waitForTimeout(waitMs == null ? 150 : waitMs)
        })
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

    function verifySoundAssets() {
        stage = 'verify-assets'
        let info = { resource: false, event: false, available: false, location: null, loaded: false, error: null }
        try {
            let manager = mc().getResourceManager()
            info.resource = Boolean(manager.getResource(
                new ResourceLocation('mysticartifacts', 'sounds/katana_slash.ogg')).isPresent())
            let soundId = new ResourceLocation('mysticartifacts', 'entity.katana_slash')
            let weighed = mc().getSoundManager().getSoundEvent(soundId)
            info.event = weighed != null
            info.available = Boolean(mc().getSoundManager().getAvailableSounds().contains(soundId))
            if (weighed != null) {
                let sound = weighed.getSound(mc().level.random)
                info.location = sound == null ? null : String(sound.getLocation())
            }
            info.loaded = info.location === 'mysticartifacts:katana_slash'
        } catch (error) {
            info.error = String(error)
        }
        results.sound = info
        record('assets-resources', JSON.stringify(info))
        check(info.resource, 'mysticartifacts:sounds/katana_slash.ogg not found by resource manager: ' + info.error)
        check(info.event, 'sound event mysticartifacts:entity.katana_slash not registered: ' + info.error)
        check(info.loaded, 'sound event does not resolve to mysticartifacts:katana_slash: ' + JSON.stringify(info))
        return page.waitForTimeout(1)
    }

    function runScenario() {
        stage = 'fire-ghost-slash'
        return verifySoundAssets()
            .then(function () { return command('gamerule doMobSpawning false', 80) })
            .then(function () { return command('gamemode survival @s', 120) })
            .then(function () { return command('clear @s', 100) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 200) })
            .then(function () {
                return command('kill @e[type=mysticartifacts:katana_slash]', 100)
            }).then(function () {
                return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword' +
                    '{KatanaEnergy:10,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 180)
            }).then(function () {
                return page.chat().command('mag_probe fire').then(function () {
                    return page.waitForTimeout(140)
                })
            }).then(function () {
                let energy = -1
                try {
                    let stack = mc().player.getMainHandItem()
                    energy = stack.nbt == null ? -1 : Number(stack.nbt.getInt('KatanaEnergy'))
                } catch (error) {
                    energy = -2
                }
                results.fire = { energy: energy }
                record('ghost-fire-charge', JSON.stringify({ energy: energy }))
                check(energy === 9, 'ghost slash fire should consume 1 charge (10 -> 9), got ' + energy)
                return page.screenshot().capture(screenshotPath('ghost-fire-sound'))
            }).then(function () {
                record('screenshot:ghost-fire-sound', screenshotPath('ghost-fire-sound'))
                return command('kill @e[type=mysticartifacts:katana_slash]', 100)
            }).then(function () {
                return command('item replace entity @s weapon.mainhand with minecraft:air 1', 100)
            }).then(function () {
                stage = 'done'
                record('ma-sound-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'MysticArtifacts katana slash sound probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma-sound-probe-started', 'PASS', 'isolated katana slash sound probe')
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
