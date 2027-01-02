/*
 * Wildscapes 史莱姆外观修复隔离实机探针。
 * 仅当 Playwright run id 以 pwsp-slime- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 *
 *   pwsp-slime-before* : 修复前基线（记录 Redesigned 分支观察值 + 截图）
 *   pwsp-slime-after*  : 修复后回归（严格断言语义：史莱姆走原版分支）
 *
 * 覆盖：
 *   - 渲染器分支（vanilla 字段、innerModels、layers、贴图路径）
 *   - Size 0 / 1 / 3 外观截图、岩浆怪截图
 *   - 女巫 / 掠夺者 / 卫道士 / 幻术师渲染器始终保留 Wildscapes 外观
 *   - 跳跃与挤压动画驱动字段（Y 位移、squish/oSquish）
 *   - SlimeMerging 合并玩法（两只 Size=1 合并为 Size=2 并带生长缩放）
 *   - 资源重载（等价 F3+T 的 Minecraft.reloadResourcePacks）后仍生效
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-slime-') !== 0) {
        return
    }

    const strict = probeRunId.indexOf('-after') >= 0

    const SlimeClass = Java.loadClass('net.minecraft.world.entity.monster.Slime')
    const EntityClass = Java.loadClass('net.minecraft.world.entity.Entity')
    const ResourceLocationClass = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const WildscapesConfig = Java.loadClass('com.wildscapes.WildscapesConfig')

    const ARENA_X = 300
    const ARENA_Y = 150
    const ARENA_Z = 300
    const VIS_X = 300.5
    const VIS_Z = 307.5

    let page = null
    let stage = 'startup'
    let summary = { runId: probeRunId, strict: strict }
    let observations = {}
    let failures = []

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-SLIME] ' + name + ' ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) {
            failures.push(message)
            throw new Error(message)
        }
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-SLIME] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('slime-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function wait(ms) {
        return page.waitForTimeout(ms)
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 120 : waitMs)
        })
    }

    function commandSeries(list, waitMs) {
        function next(i) {
            if (i >= list.length) return null
            let r = command(list[i], waitMs)
            if (r != null && typeof r.then === 'function') {
                return r.then(function () {
                    return next(i + 1)
                })
            }
            return next(i + 1)
        }
        return next(0)
    }

    function mc() {
        return Minecraft.getInstance()
    }

    function serverLevel() {
        let server = mc().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        return server.overworld()
    }

    function capture(name, preWaitMs) {
        stage = 'capture-' + name
        clearChat()
        return wait(preWaitMs == null ? 0 : preWaitMs).then(function () {
            clearChat()
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function className(value) {
        if (value == null) return 'null'
        try {
            return String(value.getClass().getName())
        } catch (error) {
            return 'err:' + String(error)
        }
    }

    function findFieldValue(obj, targetName) {
        let cls = null
        try {
            cls = obj.getClass()
        } catch (error) {
            return { found: false, value: null }
        }
        while (cls != null) {
            let fs = null
            try {
                fs = cls.getDeclaredFields()
            } catch (error) {
                fs = null
            }
            if (fs != null) {
                for (let i = 0; i < fs.length; i++) {
                    try {
                        if (String(fs[i].getName()) === targetName) {
                            fs[i].setAccessible(true)
                            return { found: true, value: fs[i].get(obj) }
                        }
                    } catch (error) {
                        // keep looking
                    }
                }
            }
            try {
                cls = cls.getSuperclass()
            } catch (error) {
                cls = null
            }
        }
        return { found: false, value: null }
    }

    function listFieldValues(obj) {
        let out = []
        let cls = null
        try {
            cls = obj.getClass()
        } catch (error) {
            return out
        }
        let guard = 0
        while (cls != null && guard++ < 12) {
            let fs = null
            try {
                fs = cls.getDeclaredFields()
            } catch (error) {
                fs = null
            }
            if (fs != null) {
                for (let i = 0; i < fs.length; i++) {
                    try {
                        fs[i].setAccessible(true)
                        out.push({ name: String(fs[i].getName()), value: fs[i].get(obj) })
                    } catch (error) {
                        // ignore
                    }
                }
            }
            try {
                cls = cls.getSuperclass()
            } catch (error) {
                cls = null
            }
        }
        return out
    }

    function layerClasses(renderer) {
        let found = []
        let fields = listFieldValues(renderer)
        for (let i = 0; i < fields.length; i++) {
            let v = fields[i].value
            if (v == null) continue
            let vc = className(v)
            if (vc.indexOf('java.util.') < 0 || vc.indexOf('List') < 0) continue
            try {
                let size = Number(v.size())
                let names = []
                for (let j = 0; j < size; j++) {
                    let el = v.get(j)
                    if (el != null) names.push(className(el))
                }
                if (names.length > 0 && names.join(',').indexOf('Layer') >= 0) {
                    found = names
                    break
                }
            } catch (error) {
                // ignore
            }
        }
        return found
    }

    function resourceInfo(namespace, path) {
        try {
            let rm = mc().getResourceManager()
            let rl = new ResourceLocationClass(namespace, path)
            let opt = rm.getResource(rl)
            if (!opt.isPresent()) {
                return { present: false, packId: '' }
            }
            let res = opt.get()
            let packId = ''
            try {
                packId = String(res.sourcePackId())
            } catch (error) {
                try {
                    packId = String(res.getSourcePackId())
                } catch (error2) {
                    packId = 'err:' + String(error2)
                }
            }
            return { present: true, packId: packId }
        } catch (error) {
            return { present: false, packId: '', error: String(error) }
        }
    }

    function serverEntities() {
        let list = []
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            list.push(iterator.next())
        }
        return list
    }

    function serverEntityByTag(tag) {
        let list = serverEntities()
        for (let i = 0; i < list.length; i++) {
            let e = list[i]
            if (!e.isAlive()) continue
            if (Math.abs(Number(e.getX()) - 300.5) > 40 || Math.abs(Number(e.getY()) - 150) > 20 ||
                Math.abs(Number(e.getZ()) - 300) > 40) continue
            try {
                if (e.getTags().contains(tag)) return e
            } catch (error) {
                // ignore
            }
        }
        return null
    }

    function clientEntityById(id) {
        try {
            let e = mc().level.getEntity(Number(id))
            return e == null ? null : e
        } catch (error) {
            return null
        }
    }

    function clientEntityByUuid(serverEntity) {
        let uuid = String(serverEntity.uuid)
        try {
            let it = mc().level.entitiesForRendering().iterator()
            while (it.hasNext()) {
                let e = it.next()
                if (e != null && String(e.uuid) === uuid) return e
            }
        } catch (error) {
            // fall through
        }
        return clientEntityById(serverEntity.getId())
    }

    function inspectRenderer(entity) {
        let dispatcher = mc().getEntityRenderDispatcher()
        let renderer = dispatcher.getRenderer(entity)
        let info = {
            rendererClass: className(renderer),
            vanillaField: null,
            innerModelsSame: null,
            innerModelCount: null,
            layers: layerClasses(renderer),
            texture: ''
        }
        let v = findFieldValue(renderer, 'vanilla')
        if (v.found) {
            info.vanillaField = Boolean(v.value)
        }
        let im = findFieldValue(renderer, 'innerModels')
        if (im.found && im.value != null) {
            try {
                let count = Number(im.value.length)
                info.innerModelCount = count
                if (count > 0) {
                    let same = true
                    for (let i = 1; i < count; i++) {
                        if (im.value[i] !== im.value[0]) same = false
                    }
                    info.innerModelsSame = same
                }
            } catch (error) {
                info.innerModelsSame = 'err:' + String(error)
            }
        }
        try {
            info.texture = String(renderer.getTextureLocation(entity))
        } catch (error) {
            info.texture = 'err:' + String(error)
        }
        return info
    }

    function assertSlimeRenderer(label, info) {
        let cl = info.rendererClass
        check(cl.indexOf('RedesignedSlimeRenderer') >= 0, label + ' renderer class unexpected: ' + cl)
        let hasOuter = false
        let hasRedesignedOuter = false
        let hasMirage = false
        let hasBubble = false
        for (let i = 0; i < info.layers.length; i++) {
            let n = info.layers[i]
            if (n === 'net.minecraft.client.renderer.entity.layers.SlimeOuterLayer') hasOuter = true
            if (n === 'com.wildscapes.entity.client.RedesignedSlimeOuterLayer') hasRedesignedOuter = true
            if (n.indexOf('MirageLayer') >= 0) hasMirage = true
            if (n.indexOf('SlimeBubbleLayer') >= 0) hasBubble = true
        }
        check(hasOuter || hasRedesignedOuter, label + ' outer layer missing: ' + JSON.stringify(info.layers))
        check(hasMirage, label + ' MirageLayer missing: ' + JSON.stringify(info.layers))
        check(hasBubble, label + ' SlimeBubbleLayer missing: ' + JSON.stringify(info.layers))
        if (strict) {
            check(info.vanillaField === true, label + ' vanilla branch expected true, got ' + info.vanillaField)
            check(info.innerModelsSame === true, label + ' innerModels expected same vanilla model, got ' + info.innerModelsSame)
            check(hasOuter && !hasRedesignedOuter, label + ' expected vanilla SlimeOuterLayer, got ' + JSON.stringify(info.layers))
            check(info.texture === 'minecraft:textures/entity/slime/slime.png',
                label + ' texture expected vanilla, got ' + info.texture)
        } else {
            check(info.vanillaField === false, label + ' baseline expected redesigned branch, got ' + info.vanillaField)
            check(hasRedesignedOuter && !hasOuter,
                label + ' baseline expected RedesignedSlimeOuterLayer, got ' + JSON.stringify(info.layers))
            check(info.texture.indexOf('wildscapes:textures/entity/slime/') === 0,
                label + ' baseline texture expected wildscapes, got ' + info.texture)
        }
    }

    function slimeSquish(entity) {
        let sq = findFieldValue(entity, 'squish')
        if (!sq.found) sq = findFieldValue(entity, 'f_33584_')
        let osq = findFieldValue(entity, 'oSquish')
        if (!osq.found) osq = findFieldValue(entity, 'f_33585_')
        return {
            squish: sq.found ? Number(sq.value) : null,
            oSquish: osq.found ? Number(osq.value) : null
        }
    }

    function settleInitialScreen(attempts) {
        return wait(1000).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'DeathScreen') {
                return wait(1500).then(function () {
                    return page.locator('translation=deathScreen.respawn').click()
                }).then(function () {
                    return wait(1500)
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

    function killProbeSlimes() {
        return command('kill @e[type=minecraft:slime,tag=slime_probe]', 150)
    }

    function clearArenaSlimes() {
        return command('execute in minecraft:overworld positioned 300 150 300 run kill @e[type=minecraft:slime,distance=..20]', 180)
    }

    function clearArenaEntities() {
        return command('execute in minecraft:overworld positioned 300 150 300 run kill @e[distance=..30,type=!player]', 220)
    }

    function clearChat() {
        try {
            mc().gui.getChat().clearMessages(true)
        } catch (error) {
            // ignore
        }
    }

    function clearPlayerHands() {
        try {
            mc().player.getInventory().clearContent()
        } catch (error) {
            // ignore
        }
    }

    function setupArena() {
        stage = 'setup-arena'
        let cmds = [
            'gamerule sendCommandFeedback false',
            'gamerule doDaylightCycle false',
            'gamerule doWeatherCycle false',
            'gamerule doMobSpawning false',
            'gamerule mobGriefing false',
            'gamerule doEntityDrops false',
            'execute in minecraft:overworld positioned 300 150 300 run kill @e[distance=..30,type=!player]',
            'execute in minecraft:overworld run kill @e[tag=slime_probe]',
            'execute in minecraft:overworld run kill @e[tag=probe_witch]',
            'execute in minecraft:overworld run kill @e[tag=probe_pillager]',
            'execute in minecraft:overworld run kill @e[tag=probe_vindicator]',
            'execute in minecraft:overworld run kill @e[tag=probe_illusioner]',
            'execute in minecraft:overworld run fill ' + (ARENA_X - 16) + ' ' + (ARENA_Y - 1) + ' ' + (ARENA_Z - 16) + ' ' +
                (ARENA_X + 16) + ' ' + (ARENA_Y - 1) + ' ' + (ARENA_Z + 16) + ' minecraft:stone',
            'execute in minecraft:overworld run fill ' + (ARENA_X - 16) + ' ' + ARENA_Y + ' ' + (ARENA_Z - 16) + ' ' +
                (ARENA_X + 16) + ' ' + (ARENA_Y + 12) + ' ' + (ARENA_Z + 16) + ' minecraft:air',
            'time set 6000',
            'weather clear',
            'gamemode creative @s'
        ]
        return command('execute in minecraft:overworld run tp @s 300.5 150 294.5 0 0', 350)
            .then(function () {
                return command('execute in minecraft:overworld run forceload add 280 280 320 320', 1800)
            })
            .then(function () {
                return commandSeries(cmds, 130)
            })
            .then(function () { return wait(3000) })
    }

    function tpCamera(x, y, z, yaw, pitch) {
        return command('tp @s ' + fmt(x) + ' ' + fmt(y) + ' ' + fmt(z) + ' ' + fmt(yaw) + ' ' + fmt(pitch), 220)
    }

    function fmt(v) {
        return String(Math.round(Number(v) * 1000) / 1000)
    }

    const SLIME_CAMERAS = {
        '0': { z: 305.8, pitch: 38 },
        '1': { z: 305.4, pitch: 27 },
        '3': { z: 304.3, pitch: 10 },
        'magma': { z: 305.4, pitch: 27 },
        'reload': { z: 305.4, pitch: 27 }
    }

    function fixedSlimeCamera(key) {
        let c = SLIME_CAMERAS[String(key)]
        return tpCamera(ARENA_X + 0.5, ARENA_Y, c.z, 0, c.pitch)
    }

    function setHideGui(hidden) {
        try {
            mc().options.hideGui = Boolean(hidden)
            return true
        } catch (error) {
            return false
        }
    }

    function testSlimeSizes() {
        stage = 'slime-sizes'
        let sizes = [0, 1, 3]
        let results = []
        function step(i) {
            if (i >= sizes.length) {
                summary.slimes = results
                return clearArenaSlimes()
            }
            let size = sizes[i]
            let tag = 'slime_vis_' + size
            let cmd = 'summon minecraft:slime ' + fmt(VIS_X) + ' ' + ARENA_Y + ' ' + fmt(VIS_Z) +
                ' {Size:' + size + ',NoAI:1b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,' +
                'Rotation:[180.0f,0.0f],Tags:["slime_probe","' + tag + '"]}'
            let srv = null
            let cli = null
            let info = null
            return clearArenaEntities().then(function () {
                clearPlayerHands()
                return wait(3000)
            }).then(function () {
                return command(cmd, 500)
            }).then(function () {
                srv = serverEntityByTag(tag)
                check(srv != null, 'summoned slime missing: size=' + size)
                cli = clientEntityByUuid(srv)
                check(cli != null, 'client slime missing: size=' + size)
                info = inspectRenderer(cli)
                results.push({
                    size: size,
                    serverSize: Number(srv.getSize()),
                    bbWidth: Number(cli.getBbWidth()),
                    bbHeight: Number(cli.getBbHeight()),
                    renderer: info
                })
                record('slime-renderer-size-' + size, JSON.stringify(info))
                record('slime-entity-size-' + size, JSON.stringify(results[results.length - 1]))
                assertSlimeRenderer('size-' + size, info)
                return fixedSlimeCamera(size)
            }).then(function () {
                return capture('slime-size' + size + '-front', 350)
            }).then(function () {
                if (size === 1) {
                    return command('effect give @e[type=minecraft:slime,tag=' + tag + '] wildscapes:slimebound 100 0 false', 350)
                        .then(function () {
                            return tpCamera(ARENA_X + 0.5, ARENA_Y, 301.6, 0, 16)
                        })
                        .then(function () {
                            return capture('slime-size1-slimebound', 300)
                        })
                        .then(function () {
                            return command('effect clear @e[type=minecraft:slime,tag=' + tag + ']', 150)
                        }).then(function () {
                            return command('effect clear @e[x=300,y=150,z=300,distance=..30]', 150)
                        })
                }
                return null
            }).then(function () {
                return command('kill @e[type=minecraft:slime,tag=' + tag + ']', 250)
            }).then(function () {
                return step(i + 1)
            })
        }
        return step(0)
    }

    function testMagmaCube() {
        stage = 'magma-cube'
        return clearArenaEntities().then(function () {
            return wait(3000)
        }).then(function () {
            return command('summon minecraft:magma_cube ' + fmt(VIS_X) + ' ' + ARENA_Y + ' ' + fmt(VIS_Z) +
            ' {Size:1,NoAI:1b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,Rotation:[180.0f,0.0f],Tags:["slime_probe","magma_probe"]}', 500)
        }).then(function () {
                let srv = serverEntityByTag('magma_probe')
                check(srv != null, 'summoned magma cube missing')
                let cli = clientEntityByUuid(srv)
                check(cli != null, 'client magma cube missing')
                let info = inspectRenderer(cli)
                summary.magmaCube = info
                record('magma-renderer', JSON.stringify(info))
                check(info.rendererClass.indexOf('MagmaCubeRenderer') >= 0,
                    'magma cube renderer changed: ' + info.rendererClass)
                check(info.rendererClass.indexOf('wildscapes') < 0,
                    'magma cube should not use wildscapes renderer: ' + info.rendererClass)
                check(info.texture.indexOf('magmacube') >= 0,
                    'magma cube texture unexpected: ' + info.texture)
                return fixedSlimeCamera('magma')
            }).then(function () {
                return capture('magmacube', 350)
            }).then(function () {
                return command('kill @e[type=minecraft:magma_cube,tag=magma_probe]', 200)
            })
    }

    function testWitchAndIllagers() {
        stage = 'witch-illagers'
        let defs = [
            { tag: 'probe_witch', type: 'minecraft:witch', x: 296.5, cls: 'RedesignedWitchRenderer' },
            { tag: 'probe_pillager', type: 'minecraft:pillager', x: 300.5, cls: 'SwampPillagerRenderer' },
            { tag: 'probe_vindicator', type: 'minecraft:vindicator', x: 304.5, cls: 'SwampVindicatorRenderer' },
            { tag: 'probe_illusioner', type: 'minecraft:illusioner', x: 308.5, cls: 'RedesignedIllusionerRenderer' }
        ]
        let cmds = []
        for (let i = 0; i < defs.length; i++) {
            let extra = defs[i].tag === 'probe_pillager' || defs[i].tag === 'probe_vindicator'
                ? ',ForgeData:{"wildscapes:swamp_born":1b}'
                : ''
            cmds.push('summon ' + defs[i].type + ' ' + fmt(defs[i].x) + ' ' + ARENA_Y + ' 308.5' +
                ' {NoAI:1b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,Rotation:[180.0f,0.0f]' + extra +
                ',Tags:["slime_probe","' + defs[i].tag + '"]}')
        }
        let results = {}
        function step(i) {
            if (i >= defs.length) {
                summary.witchIllagers = results
                return tpCamera(301.5, ARENA_Y, 300.0, 0, 8)
                    .then(function () { return capture('witch-illagers', 400) })
                    .then(function () { return command('kill @e[tag=probe_witch]', 100) })
                    .then(function () { return command('kill @e[tag=probe_pillager]', 100) })
                    .then(function () { return command('kill @e[tag=probe_vindicator]', 100) })
                    .then(function () { return command('kill @e[tag=probe_illusioner]', 150) })
            }
            let d = defs[i]
            return wait(120).then(function () {
                let srv = serverEntityByTag(d.tag)
                check(srv != null, 'summoned mob missing: ' + d.tag)
                let cli = clientEntityByUuid(srv)
                check(cli != null, 'client mob missing: ' + d.tag)
                let inf = inspectRenderer(cli)
                results[d.tag] = inf
                record(d.tag + '-renderer', JSON.stringify(inf))
                check(inf.rendererClass.indexOf(d.cls) >= 0, d.tag + ' renderer class unexpected: ' + inf.rendererClass)
                check(inf.vanillaField === false, d.tag + ' must stay redesigned, vanilla=' + inf.vanillaField)
                check(inf.texture.indexOf('.png') > 0, d.tag + ' texture missing: ' + inf.texture)
                if (d.tag !== 'probe_pillager') {
                    check(inf.texture.indexOf('wildscapes:') === 0, d.tag + ' must keep wildscapes texture: ' + inf.texture)
                }
                return step(i + 1)
            })
        }
        return clearArenaEntities().then(function () {
            clearPlayerHands()
            return wait(3000)
        }).then(function () {
            return commandSeries(cmds, 150)
        }).then(function () { return step(0) })
    }

    function testJumpAnimation() {
        stage = 'jump-animation'
        let tag = 'slime_jump'
        let jumpServerEntity = null
        let startY = 0
        return clearArenaEntities().then(function () {
            return wait(2500)
        }).then(function () {
            return command('summon minecraft:slime ' + fmt(VIS_X) + ' ' + ARENA_Y + ' ' + fmt(VIS_Z) +
            ' {Size:2,NoAI:0b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,Rotation:[180.0f,0.0f],Tags:["slime_probe","' + tag + '"]}', 350)
        }).then(function () {
                let srv = serverEntityByTag(tag)
                check(srv != null, 'jump slime missing')
                jumpServerEntity = srv
                return command('gamemode survival @s', 120)
                    .then(function () { return command('effect give @s minecraft:resistance infinite 255 true', 120) })
                    .then(function () { return tpCamera(300.5, ARENA_Y, 300.5, 0, 4) })
            }).then(function () {
                let deadline = Date.now() + 6500
                let samples = []
                let maxY = -999
                let minSquish = 999
                let maxSquish = -999
                let minOSquish = 999
                let maxOSquish = -999
                let squishFound = false
                function sample() {
                    let e = clientEntityByUuid(jumpServerEntity)
                    if (e != null) {
                        let y = Number(e.getY())
                        if (samples.length === 0) startY = y
                        if (y > maxY) maxY = y
                        let sq = slimeSquish(e)
                        if (sq.squish != null) {
                            squishFound = true
                            if (sq.squish < minSquish) minSquish = sq.squish
                            if (sq.squish > maxSquish) maxSquish = sq.squish
                        }
                        if (sq.oSquish != null) {
                            if (sq.oSquish < minOSquish) minOSquish = sq.oSquish
                            if (sq.oSquish > maxOSquish) maxOSquish = sq.oSquish
                        }
                        samples.push({ t: Date.now(), y: y, squish: sq.squish, oSquish: sq.oSquish })
                    }
                    if (Date.now() >= deadline) return page.waitForTimeout(1)
                    return wait(40).then(sample)
                }
                return wait(1).then(sample).then(function () {
                    let lifted = maxY - startY
                    let squishRange = squishFound ? (maxSquish - minSquish) : 0
                    let osquishRange = (minOSquish < 999) ? (maxOSquish - minOSquish) : 0
                    let result = {
                        samples: samples.length,
                        startY: startY,
                        maxY: maxY,
                        lifted: lifted,
                        squishFound: squishFound,
                        squishRange: squishRange,
                        oSquishRange: osquishRange
                    }
                    summary.jump = result
                    record('jump-animation', JSON.stringify(result))
                    check(result.samples > 20, 'too few animation samples: ' + result.samples)
                    check(lifted > 0.15, 'slime did not jump (max lift=' + lifted + ')')
                    check(squishFound, 'squish field not accessible on Slime')
                    check(squishRange > 0.005, 'squish animation values did not vary: ' + squishRange)
                    return capture('slime-jump', 50)
                })
            }).then(function () {
                return command('kill @e[type=minecraft:slime,tag=' + tag + ']', 200)
            })
    }

    function readMergeState() {
        let list = serverEntities()
        let result = { tagged: 0, merged: false, mergedSize: -1, growingScale: null, growingSeen: false, pdKeys: '' }
        for (let i = 0; i < list.length; i++) {
            let e = list[i]
            if (!e.isAlive()) continue
            let cls = className(e)
            if (cls.indexOf('monster.Slime') < 0) continue
            let tx = Number(e.getX())
            let ty = Number(e.getY())
            let tz = Number(e.getZ())
            if (Math.abs(tx - 311.0) > 4 || Math.abs(ty - ARENA_Y) > 3 || Math.abs(tz - 309.5) > 4) continue
            let tags = []
            try {
                let it = e.getTags().iterator()
                while (it.hasNext()) tags.push(String(it.next()))
            } catch (error) {
                // ignore
            }
            let tagged = false
            for (let j = 0; j < tags.length; j++) {
                if (tags[j].indexOf('merge_') === 0) tagged = true
            }
            if (tagged) result.tagged++
            let sz = Number(e.getSize())
            if (sz === 2 && !tagged) {
                result.merged = true
                result.mergedSize = sz
                try {
                    let pd = e.getPersistentData()
                    if (pd.contains('WildscapesMergeGrowing')) result.growingSeen = true
                    if (pd.contains('wildscapes:merge_scale')) {
                        let v = Number(pd.getFloat('wildscapes:merge_scale'))
                        if (result.growingScale == null || v < result.growingScale) result.growingScale = v
                    }
                    let keys = []
                    let kit = pd.getAllKeys().iterator()
                    while (kit.hasNext()) keys.push(String(kit.next()))
                    result.pdKeys = keys.join(',')
                } catch (error) {
                    result.pdKeys = 'err:' + String(error)
                }
            }
        }
        return result
    }

    function testSlimeMerging() {
        stage = 'slime-merging'
        let cmds = [
            'kill @e[type=minecraft:slime,tag=merge_a]',
            'kill @e[type=minecraft:slime,tag=merge_b]',
            'summon minecraft:slime 310.5 ' + ARENA_Y + ' 309.5 {Size:0,NoAI:0b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,ForgeData:{WildscapesMergeDelay:0},Tags:["slime_probe","merge_a"]}',
            'summon minecraft:slime 311.2 ' + ARENA_Y + ' 309.5 {Size:0,NoAI:0b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,ForgeData:{WildscapesMergeDelay:0},Tags:["slime_probe","merge_b"]}'
        ]
        let timeline = []
        return clearArenaEntities().then(function () {
            return command('gamemode creative @s', 120)
        }).then(function () {
            return tpCamera(300.5, ARENA_Y, 288.5, 0, 0)
        }).then(function () {
            return wait(2500)
        }).then(function () {
            return commandSeries(cmds, 140)
        }).then(function () {
            let deadline = Date.now() + 6000
            let mergedFound = false
            let growingSeen = false
            let minScale = null
            let firstPdKeys = ''
            function poll() {
                let st = readMergeState()
                timeline.push(st)
                if (st.merged) {
                    mergedFound = true
                    if (firstPdKeys === '') firstPdKeys = st.pdKeys
                }
                if (st.growingSeen) growingSeen = true
                if (st.growingScale != null && (minScale == null || st.growingScale < minScale)) minScale = st.growingScale
                if (Date.now() >= deadline) return page.waitForTimeout(1)
                return wait(80).then(poll)
            }
            return wait(1).then(poll).then(function () {
                let result = {
                    polls: timeline.length,
                    mergedFound: mergedFound,
                    growingSeen: growingSeen,
                    minMergeScale: minScale,
                    firstMergedPdKeys: firstPdKeys,
                    last: timeline.length > 0 ? timeline[timeline.length - 1] : null
                }
                summary.merging = result
                record('slime-merging', JSON.stringify(result))
                check(mergedFound, 'slime merge did not produce Size=2 slime')
                check(result.last != null && result.last.mergedSize === 2,
                    'merged slime size unexpected: ' + JSON.stringify(result.last))
                check(result.last != null && result.last.tagged === 0,
                    'source slimes were not consumed by merge: ' + JSON.stringify(result.last))
                return clearArenaSlimes()
            })
        })
    }

    function waitForReload(timeoutMs) {
        let start = Date.now()
        let sawLoading = false
        let overlaySeen = []
        function poll() {
            let overlayClass = ''
            try {
                let ov = mc().getOverlay()
                overlayClass = ov == null ? '' : String(ov.getClass().getName())
            } catch (error) {
                overlayClass = 'err:' + String(error)
            }
            let overlayOk = overlayClass.indexOf('err:') !== 0
            let loading = overlayClass.indexOf('Loading') >= 0
            if (loading) sawLoading = true
            if (overlaySeen.length < 6 && overlayClass !== '') overlaySeen.push(overlayClass)
            let elapsed = Date.now() - start
            if (elapsed >= timeoutMs || (!overlayOk && elapsed > 18000)) {
                return page.waitForTimeout(1).then(function () {
                    return { timedOut: elapsed >= timeoutMs, elapsed: elapsed, sawLoading: sawLoading, overlayOk: overlayOk, overlays: overlaySeen.join(',') }
                })
            }
            if (loading) return page.waitForTimeout(250).then(poll)
            if (overlayOk && (sawLoading || elapsed > 2500)) {
                return page.waitForTimeout(1500).then(function () {
                    return { timedOut: false, elapsed: Date.now() - start, sawLoading: sawLoading, overlays: overlaySeen.join(',') }
                })
            }
            return page.waitForTimeout(250).then(poll)
        }
        return page.waitForTimeout(250).then(poll)
    }

    function testReloadAndRecheck() {
        stage = 'reload'
        let tag = 'slime_reload'
        let before = null
        return clearArenaEntities().then(function () {
            return wait(3000)
        }).then(function () {
            return command('gamemode creative @s', 120)
        }).then(function () {
            return command('summon minecraft:slime ' + fmt(VIS_X) + ' ' + ARENA_Y + ' ' + fmt(VIS_Z) +
                ' {Size:1,NoAI:1b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,Rotation:[180.0f,0.0f],Tags:["slime_probe","' + tag + '"]}', 400)
        }).then(function () {
            let srv = serverEntityByTag(tag)
            check(srv != null, 'reload slime missing before reload')
            let cli = clientEntityByUuid(srv)
            check(cli != null, 'reload client slime missing before reload')
            before = inspectRenderer(cli)
            record('reload-before', JSON.stringify(before))
            mc().reloadResourcePacks()
            record('reload-triggered', 'Minecraft.reloadResourcePacks()')
            return waitForReload(60000)
        }).then(function (reloadInfo) {
            summary.reloadWait = reloadInfo
            record('reload-wait', JSON.stringify(reloadInfo))
            let res = resourceInfo('minecraft', 'textures/entity/slime/slime.png')
            summary.resourceAfterReload = res
            record('reload-resource', JSON.stringify(res))
            let srv = serverEntityByTag(tag)
            check(srv != null, 'reload slime missing after reload')
            let cli = clientEntityByUuid(srv)
            check(cli != null, 'reload client slime missing after reload')
            let after = inspectRenderer(cli)
            summary.reloadAfter = after
            record('reload-after', JSON.stringify(after))
            assertSlimeRenderer('after-reload', after)
            return fixedSlimeCamera('reload')
        }).then(function () {
            return capture('slime-after-reload', 500)
        }).then(function () {
            return command('kill @e[type=minecraft:slime,tag=' + tag + ']', 150)
        })
    }

    function finish() {
        stage = 'finish'
        setHideGui(false)
        return clearArenaEntities().then(function () {
            return command('kill @e[tag=probe_witch]', 80)
        }).then(function () {
            return command('kill @e[tag=probe_pillager]', 80)
        }).then(function () {
            return command('kill @e[tag=probe_vindicator]', 80)
        }).then(function () {
            return command('kill @e[tag=probe_illusioner]', 80)
        }).then(function () {
            record('summary', JSON.stringify(summary))
            let detail = 'strict=' + strict + ', failures=' + failures.length
            console.info('[PW-SLIME] COMPLETE ' + detail)
            PlaywrightTest.finish('PASS', detail)
        })
    }

    try {
        if (typeof PlaywrightTest === 'undefined') return
        page = Playwright.client().page()
        PlaywrightTest.record('script-started', 'PASS', 'slime vanilla probe ' + probeRunId)
        enterWorld(String(PlaywrightTest.worldName()))
            .then(function () {
                stage = 'read-env'
                let cfg = String(WildscapesConfig.MOB_MODELS.get())
                let res = resourceInfo('minecraft', 'textures/entity/slime/slime.png')
                let cem1 = resourceInfo('minecraft', 'optifine/cem/slime.jem')
                let cem2 = resourceInfo('minecraft', 'emf/cem/slime.jem')
                let packTest = resourceInfo('alexsmobs', 'textures/entity/warped_toad.png')
                summary.config = cfg
                summary.resource = res
                summary.cem = { optifine: cem1, emf: cem2 }
                summary.packPriorityProbe = packTest
                record('config-mobModels', cfg)
                record('resource-slime-texture', JSON.stringify(res))
                record('resource-cem-slime', JSON.stringify({ optifine: cem1, emf: cem2 }))
                record('resource-warped-toad', JSON.stringify(packTest))
                check(cfg === 'AUTO', 'mobModels must stay AUTO, got ' + cfg)
                let hidden = setHideGui(true)
                record('hide-gui', String(hidden))
                return setupArena()
            })
            .then(function () { return testWitchAndIllagers() })
            .then(function () { return testSlimeSizes() })
            .then(function () { return testMagmaCube() })
            .then(function () { return testJumpAnimation() })
            .then(function () { return testSlimeMerging() })
            .then(function () { return testReloadAndRecheck() })
            .then(function () { return finish() })
            .catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
