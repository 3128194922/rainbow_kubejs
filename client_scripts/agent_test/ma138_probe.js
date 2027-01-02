/*
 * MysticArtifacts 1.1.38 + 悬赏系统验收探针：
 * 1. 鬼刀剑气取消射程限制、寿命改为 3 秒：飞过 20/80 格目标并命中，~3s 后淡出消失；
 * 2. 悬赏目标按实际坐标距离限制在 500~2000 且随机落点为安全地形。
 * runId 前缀：pwsp-ma-port-m138-（main.js 与旧探针守卫已跳过）。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-m138-') !== 0) {
        return
    }

    const TAG_ALL = 'ma138'
    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-138] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-138] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma138-failure')).then(function () {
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

    function dropOf(tag) {
        let entity = findTagged(tag)
        if (entity == null) return -1
        return round2(10000.0 - Number(entity.getHealth()))
    }

    function ghostWaveCount() {
        let count = 0
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (String(entity.getClass().getName()).indexOf('KatanaSlashEntity') >= 0
                    && Number(entity.getStyle()) === 1) {
                    count++
                }
            } catch (err) {
            }
        }
        return count
    }

    function summonDummy(kind, tag, x, y, z) {
        let nbt = '{Silent:1b,NoAI:0b,PersistenceRequired:1b,Invulnerable:0b,Tags:["' + TAG_ALL + '","' + tag + '"],' +
            'Attributes:[{Name:"minecraft:generic.max_health",Base:10000.0d},{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:10000.0f}'
        return command('summon minecraft:' + kind + ' ' + x + ' ' + y + ' ' + z + ' ' + nbt, 180)
    }

    function capture(name) {
        stage = 'capture-' + name
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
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
            .then(function () { return command('fill -4 148 -8 5 148 140 minecraft:stone', 200) })
            .then(function () { return command('fill -4 149 -8 5 149 140 minecraft:stone', 200) })
            .then(function () { return command('fill -4 150 -8 5 165 140 minecraft:air', 250) })
            .then(function () { return command('time set day', 80) })
            .then(function () { return command('weather clear', 80) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 250) })
    }

    function testKatanaLifetime() {
        stage = 'katana-lifetime'
        let info = {}
        return command('item replace entity @s weapon.mainhand with minecraft:air 1', 100)
            .then(function () { return command('item replace entity @s weapon.mainhand with mysticartifacts:blood_demon_sword{KatanaEnergy:15,KatanaOpenUntil:999999999L,KatanaAutoParryLeft:3} 1', 220) })
            .then(function () { return command('tp @s 0.5 150 0.5 0 0', 200) })
            .then(function () { return summonDummy('pig', 'k20', 0.5, 150, 20.0) })
            .then(function () { return summonDummy('pig', 'k80', 0.5, 150, 80.0) })
            .then(function () { return page.waitForTimeout(400) })
            .then(function () { return command('ma137_trace start', 80) })
            .then(function () { return command('mag_probe fire', 120) })
            .then(function () { return page.waitForTimeout(300) })
            .then(function () { return capture('katana-lifetime-flight') })
            .then(function () { return page.waitForTimeout(1000) })
            .then(function () {
                info.aliveAt1400ms = ghostWaveCount()
                return page.waitForTimeout(1100)
            })
            .then(function () {
                info.aliveAt2500ms = ghostWaveCount()
                return page.waitForTimeout(1500)
            })
            .then(function () {
                info.aliveAt3800ms = ghostWaveCount()
                info.k20Drop = dropOf('k20')
                info.k80Drop = dropOf('k80')
                return page.waitForTimeout(700)
            })
            .then(function () {
                info.k20DropLater = dropOf('k20')
                info.k80DropLater = dropOf('k80')
                return command('ma137_trace dump', 200)
            })
            .then(function () {
                results.katanaLifetime = info
                record('katana-lifetime', JSON.stringify(info))
                check(info.aliveAt1400ms >= 1, 'wave should still exist at 1.4s: ' + info.aliveAt1400ms)
                check(info.aliveAt3800ms === 0, 'wave should be gone after 3s lifetime + fade: ' + info.aliveAt3800ms)
                check(info.k20Drop > 0.5, 'target at 20 blocks (beyond old 7 limit) was not damaged: ' + info.k20Drop)
                check(info.k80Drop > 0.5, 'target at 80 blocks was not damaged: ' + info.k80Drop)
                check(Math.abs(info.k20DropLater - info.k20Drop) < 0.01 && Math.abs(info.k80DropLater - info.k80Drop) < 0.01,
                    'targets damaged again during fade/after lifetime: ' + JSON.stringify(info))
            })
            .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
    }

    function waitBountyResult(attempts) {
        let raw = String(serverPlayer().persistentData.getString('Ma138BountyResult'))
        if (raw !== '') {
            return page.waitForTimeout(50).then(function () { return raw })
        }
        check(attempts > 0, 'bounty target generation timed out')
        return page.waitForTimeout(350).then(function () {
            return waitBountyResult(attempts - 1)
        })
    }

    function testBountyTargets() {
        stage = 'bounty-targets'
        return command('tp @s 0.5 150 0.5 0 0', 200)
            .then(function () { return command('ma138_bounty check', 120) })
            .then(function () { return waitBountyResult(120) })
            .then(function (raw) {
                let parsed = JSON.parse(raw)
                let p = serverPlayer()
                let targets = parsed.targets || []
                let checks = []
                for (let i = 0; i < targets.length; i++) {
                    let t = targets[i]
                    if (t == null) {
                        checks.push(null)
                        continue
                    }
                    let dx = Number(p.getX()) - Number(t.x)
                    let dy = Number(p.getY()) - Number(t.y)
                    let dz = Number(p.getZ()) - Number(t.z)
                    let actual = Math.sqrt(dx * dx + dy * dy + dz * dz)
                    checks.push({
                        x: t.x, y: t.y, z: t.z, dimension: t.dimension,
                        distance: t.distance, actualDistance: round2(actual), safe: t.safe
                    })
                }
                let info = { configMin: parsed.min, configMax: parsed.max, targets: checks }
                results.bountyTargets = info
                record('bounty-targets', JSON.stringify(info))
                check(Number(parsed.min) === 500 && Number(parsed.max) === 2000,
                    'bounty distance limit must be 500-2000: ' + parsed.min + '-' + parsed.max)
                check(checks.length === 2, 'expected 2 bounty targets, got ' + checks.length)
                for (let i = 0; i < checks.length; i++) {
                    let c = checks[i]
                    check(c != null, 'bounty target ' + i + ' was null')
                    check(c.safe === true, 'bounty target ' + i + ' is not safe: ' + JSON.stringify(c))
                    check(c.actualDistance >= 500 && c.actualDistance <= 2000,
                        'bounty target ' + i + ' coordinate distance out of 500-2000: ' + c.actualDistance)
                    check(Math.abs(c.actualDistance - Number(c.distance)) <= 0.2,
                        'bounty target distance log mismatch: ' + c.actualDistance + ' vs ' + c.distance)
                    check(String(c.dimension) === 'minecraft:overworld', 'unexpected dimension: ' + c.dimension)
                }
            })
    }

    function runScenario() {
        return setupArena()
            .then(function () { return testKatanaLifetime() })
            .then(function () { return testBountyTargets() })
            .then(function () {
                stage = 'cleanup'
                return command('item replace entity @s weapon.mainhand with minecraft:air 1', 100)
                    .then(function () { return command('kill @e[tag=' + TAG_ALL + ']', 100) })
                    .then(function () { return command('kill @e[type=mysticartifacts:katana_slash]', 100) })
                    .then(function () { return command('tp @s 0.5 150 0.5 0 0', 150) })
            })
            .then(function () {
                record('ma138-summary', JSON.stringify(results))
                PlaywrightTest.finish('PASS', 'katana 3s lifetime + bounty 500-2000 safe target probe passed')
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma138-probe-started', 'PASS', 'isolated 1.1.38 + bounty probe')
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
