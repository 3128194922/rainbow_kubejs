/*
 * 末影火（endergetic:ender_fire）被第三方火焰替换/干扰问题的隔离实机探针（客户端驱动部分）。
 * 仅当 Playwright run id 以 pwsp-enderfire- 开头时运行（前缀已在 agent_test/main.js 排除）。
 *   pwsp-enderfire-b* : 修复前基线（只记录观察值，不按修复后期望断言）
 *   pwsp-enderfire-a* : 修复后回归（对期望值做严格断言）
 *
 * 覆盖：主世界 + 末地维度；打火石点火（末地石 / 末地石砖 / 其他 ender_fire_base_blocks）、
 * 邻居更新、200 ticks 存活、Wildscapes 燃烧瓶 / 燃烧效果 / spread 对已有末影火、
 * Resonant End 虚空方块与虚空流体点火、普通火与各模组火焰回归、水/雨、实体火属性、区块重载。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-enderfire-') !== 0) {
        return
    }

    const BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const VoidFlameBlock = Java.loadClass('com.ratrod.resonantend.common.block.VoidFlameBlock')
    const MoreFireRegistry = Java.loadClass('com.morefire.MoreFireRegistry')

    const mpMode = probeRunId.indexOf('pwsp-enderfire-mp-') === 0
    const strict = probeRunId.indexOf('pwsp-enderfire-a') === 0 || mpMode

    let page = null
    let stage = 'startup'
    let checks = []
    let failures = []
    let observations = {}

    // 主世界平台：floor y=199，火格 y=200
    const O = { dim: 'minecraft:overworld', floorY: 199, fireY: 200, sbx: 120, sby: 200, sbz: 102 }
    // 末地平台：floor y=99，火格 y=100
    const E = { dim: 'minecraft:the_end', floorY: 99, fireY: 100, sbx: 120, sby: 100, sbz: 102 }

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-ENDERFIRE] ' + name + ' ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-ENDERFIRE] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('enderfire-failure')).then(function () {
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

    function mc() {
        return Minecraft.getInstance()
    }

    function idAt(x, y, z) {
        try {
            let level = mc().level
            if (level == null) return 'no-level'
            let state = level.getBlockState(new BlockPos(x, y, z))
            let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
            let id = key == null ? 'unknown' : String(key)
            if (id === 'resonantend:void_flame') {
                try {
                    id = id + '[liquid=' + String(state.getValue(VoidFlameBlock.LIQUID)) + ']'
                } catch (error) {
                    id = id + '[liquidErr:' + String(error) + ']'
                }
            }
            return id
        } catch (error) {
            return 'error:' + String(error)
        }
    }

    function setBlock(x, y, z, block) {
        return command('setblock ' + x + ' ' + y + ' ' + z + ' ' + block, 110)
    }

    function useOn(b, baseX, baseZ, face, baseY) {
        // baseY: 被点击基底的 y（火格在其上方 +1）；face 指定点击面
        return command('enderfire use ' + baseX + ' ' + baseY + ' ' + baseZ + ' ' + face + ' ' +
            b.sbx + ' ' + b.sby + ' ' + b.sbz, 260)
    }

    function sideEastSteps(steps, b, bx, bz, fireY) {
        // 客户端真实 tp 到方块东侧，视线水平向西（yaw 90）点击东面；再回到待命点
        steps.push(function () {
            return command('tp @s ' + fmtNum(bx + 3.0) + ' ' + fmtNum(fireY - 1.07) + ' ' + fmtNum(bz + 0.55) + ' 90 0', 260)
        })
        steps.push(function () { return command('enderfire click', 340) })
        steps.push(function () {
            return command('tp @s ' + (b.sbx + 0.5) + ' ' + b.sby + ' ' + (b.sbz + 0.5) + ' 0 0', 220)
        })
    }

    // 观察一个格并记录；expectedAfter 为 null 时不检查
    function observe(label, x, y, z, expectedAfter) {
        return function () {
            let actual = idAt(x, y, z)
            observations[label] = actual
            record('obs:' + label, actual)
            if (expectedAfter != null) {
                checks.push({ label: label, actual: actual, expected: expectedAfter, ok: actual === expectedAfter })
                if (actual !== expectedAfter) {
                    failures.push(label + ' got=' + actual + ' expect=' + expectedAfter)
                }
            }
        }
    }

    function series(steps) {
        function next(i) {
            if (i >= steps.length) return null
            let r = steps[i]()
            if (r != null && typeof r.then === 'function') {
                return r.then(function () {
                    return next(i + 1)
                })
            }
            return next(i + 1)
        }
        return next(0)
    }

    function fmtNum(v) {
        return String(Math.round(Number(v) * 10000) / 10000)
    }

    function aimYawPitch(eyeX, eyeY, eyeZ, tx, ty, tz) {
        let dx = tx - eyeX
        let dy = ty - eyeY
        let dz = tz - eyeZ
        let horiz = Math.sqrt(dx * dx + dz * dz)
        let yaw = Math.atan2(-dx, dz) * 180 / Math.PI
        let pitch = -Math.atan2(dy, horiz) * 180 / Math.PI
        return { yaw: yaw, pitch: pitch }
    }

    function expectFor(actualAfter, expected) {
        return strict ? expected : null
    }

    function defInfo(id) {
        try {
            let def = MoreFireRegistry.get(new ResourceLocation(id))
            if (def == null) return null
            return {
                color: Number(def.definitionColor()),
                entityColor: Number(def.entityFireColor()),
                autoColor: Boolean(def.autoEntityFireColor()),
                damage: Number(def.fireDamage()),
                ticks: Number(def.defaultFireTicks()),
                blockWater: Boolean(def.blockWaterExtinguish()),
                blockRain: Boolean(def.blockRainExtinguish()),
                entityWater: Boolean(def.entityWaterExtinguish()),
                entityRain: Boolean(def.entityRainExtinguish()),
                damageType: String(def.damageTypeId()),
                attrs: Number(def.attributeModifiers().size()),
                dynAttrs: Number(def.dynamicAttributeModifiers().size()),
                vanillaAnim: Boolean(def.useVanillaEntityFireAnimation())
            }
        } catch (error) {
            return { error: String(error) }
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
            return wait(1500)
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
            return wait(1500)
        })
    }

    function enterDedicatedServer() {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return wait(2000)
        }).then(function () {
            stage = 'mp-open-multiplayer'
            return page.locator('translation=menu.multiplayer').click()
        }).then(function () {
            return wait(900)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'SafetyScreen') {
                stage = 'mp-accept-warning'
                return page.locator('translation=gui.proceed').click()
            }
            return null
        }).then(function () {
            return page.gui().waitFor('JoinMultiplayerScreen', 30000)
        }).then(function () {
            return wait(800)
        }).then(function () {
            stage = 'mp-direct-connect'
            return page.locator('translation=selectServer.direct').click()
        }).then(function () {
            stage = 'mp-fill-address'
            return page.locator('translation=addServer.enterIp').snapshot().then(function (result) {
                let matches = result.get('matches')
                let textbox = null
                for (let i = 0; i < matches.size(); i++) {
                    let node = matches.get(i)
                    if (String(node.get('role')) === 'textbox') {
                        if (textbox !== null) throw new Error('Multiple textboxes matched addServer.enterIp')
                        textbox = node
                    }
                }
                if (textbox === null) throw new Error('No textbox matched addServer.enterIp')
                return page.locator('widget=' + String(textbox.get('id'))).fill('127.0.0.1:25565')
            })
        }).then(function () {
            stage = 'mp-join'
            return page.locator('translation=selectServer.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return wait(2500)
        }).then(function () {
            record('mp-joined-dedicated', 'connected to 127.0.0.1:25565')
        })
    }

    function shot(name) {
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function buildPlatform(b) {
        let x1 = 105
        let x2 = 135
        let z1 = 105
        let z2 = 135
        stage = 'build-platform-' + b.dim
        return command('execute in ' + b.dim + ' run fill ' + x1 + ' ' + b.floorY + ' ' + z1 + ' ' + x2 + ' ' + b.floorY + ' ' + z2 + ' minecraft:stone', 400)
            .then(function () {
                return command('execute in ' + b.dim + ' run fill ' + x1 + ' ' + (b.floorY + 1) + ' ' + z1 + ' ' + x2 + ' ' + (b.floorY + 6) + ' ' + z2 + ' minecraft:air', 400)
            })
            .then(function () {
                return command('execute in ' + b.dim + ' run tp @s ' + (b.sbx + 0.5) + ' ' + b.sby + ' ' + (b.sbz + 0.5) + ' 0 0', 1500)
            })
    }

    function overworldSteps() {
        let b = O
        let y = b.floorY
        let f = b.fireY
        let steps = []

        steps.push(function () { stage = 'overworld-prep'; return wait(800) })
        steps.push(function () { stage = 'overworld-def'; let def = defInfo('endergetic:ender_fire'); observations.defEnderFire = def; record('def:endergetic:ender_fire', JSON.stringify(def)) })
        steps.push(function () { let def = defInfo('wildscapes:incendiary_fire'); observations.defIncendiary = def; record('def:wildscapes:incendiary_fire', JSON.stringify(def)) })
        steps.push(function () { let def = defInfo('resonantend:void_flame'); record('def:resonantend:void_flame', JSON.stringify(def)) })
        steps.push(function () { return command('enderfire def', 200) })

        // ---- 1. 打火石点火：原版 + Endergetic 基底 ----
        let bases = [
            ['end_stone', 110, 110, 'minecraft:end_stone'],
            ['end_stone_bricks', 113, 110, 'minecraft:end_stone_bricks'],
            ['eumus', 116, 110, 'endergetic:eumus'],
            ['poismoss', 119, 110, 'endergetic:poismoss'],
            ['end_stone_brick_slab', 122, 110, 'minecraft:end_stone_brick_slab'],
            ['mystical_obsidian', 125, 110, 'endergetic:mystical_obsidian']
        ]
        for (let i = 0; i < bases.length; i++) {
            let base = bases[i]
            let label = base[0]
            let bx = base[1]
            let bz = base[2]
            let block = base[3]
            steps.push(function () { stage = 'ignite-' + label; return setBlock(bx, y, bz, block) })
            steps.push(function () { return setBlock(bx, f, bz, 'minecraft:air') })
            steps.push(function () { return useOn(b, bx, bz, 'up', y) })
            steps.push(observe('ow.ignite.' + label, bx, f, bz, expectFor(null, 'endergetic:ender_fire')))
        }

        // ---- 2. 邻居更新 ----
        steps.push(function () { stage = 'neighbor-update'; return setBlock(128, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(128, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 128, 110, 'up', y) })
        steps.push(observe('ow.neighbor.initial', 128, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(129, f, 110, 'minecraft:stone') })
        steps.push(function () { return wait(300) })
        steps.push(observe('ow.neighbor.side-placed', 128, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(129, f, 110, 'minecraft:air') })
        steps.push(function () { return wait(300) })
        steps.push(observe('ow.neighbor.side-removed', 128, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // ---- 3. 基底被移除后原生熄灭 ----
        steps.push(function () { stage = 'base-removed'; return setBlock(131, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(131, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 131, 110, 'up', y) })
        steps.push(observe('ow.base-removed.before', 131, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(131, y, 110, 'minecraft:stone') })
        steps.push(function () { return wait(350) })
        steps.push(observe('ow.base-removed.after', 131, f, 110, expectFor(null, 'minecraft:air')))

        // ---- 4. 200 ticks 存活（先点燃，最后再查） ----
        steps.push(function () { stage = 'long-live-ignite'; return setBlock(134, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(134, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 134, 110, 'up', y) })
        steps.push(function () { observations.owLongLiveStart = Date.now() })
        steps.push(observe('ow.long-live.initial', 134, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // ---- 5. Wildscapes spread：末地石 3x3（含已有末影火）----
        steps.push(function () { stage = 'ws-spread-endstone'; return command('fill 109 ' + y + ' 114 111 ' + y + ' 116 minecraft:end_stone', 200) })
        steps.push(function () { return command('fill 109 ' + f + ' 114 111 ' + (f + 2) + ' 116 minecraft:air', 200) })
        steps.push(function () { return setBlock(110, f, 115, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(109, f, 115, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(111, f, 116, 'endergetic:ender_fire') })
        steps.push(function () { return command('enderfire state 110 ' + f + ' 115 ws-w1-existing-center', 120) })
        steps.push(function () { return command('enderfire spread 110 ' + f + ' 115', 450) })
        steps.push(observe('ow.ws-spread-endstone.existing-center', 110, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-spread-endstone.existing-west', 109, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-spread-endstone.existing-se', 111, f, 116, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-spread-endstone.east', 111, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-spread-endstone.north', 110, f, 114, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-spread-endstone.sw', 109, f, 116, expectFor(null, 'endergetic:ender_fire')))

        // ---- 6. Wildscapes spread：普通石头 3x3（正常玩法保持燃烧火）----
        steps.push(function () { stage = 'ws-spread-stone'; return command('fill 116 ' + y + ' 114 118 ' + y + ' 116 minecraft:stone', 200) })
        steps.push(function () { return command('fill 116 ' + f + ' 114 118 ' + (f + 2) + ' 116 minecraft:air', 200) })
        steps.push(function () { return command('enderfire spread 117 ' + f + ' 115', 450) })
        steps.push(observe('ow.ws-spread-stone.center', 117, f, 115, expectFor(null, 'wildscapes:incendiary_fire')))
        steps.push(observe('ow.ws-spread-stone.west', 116, f, 115, expectFor(null, 'wildscapes:incendiary_fire')))
        steps.push(observe('ow.ws-spread-stone.se', 118, f, 116, expectFor(null, 'wildscapes:incendiary_fire')))

        // ---- 7. Wildscapes 燃烧瓶：末地石 3x3（含已有末影火）----
        steps.push(function () { stage = 'ws-bottle'; return command('fill 120 ' + y + ' 114 122 ' + y + ' 116 minecraft:end_stone', 200) })
        steps.push(function () { return command('fill 120 ' + f + ' 114 122 ' + (f + 2) + ' 116 minecraft:air', 200) })
        steps.push(function () { return setBlock(121, f, 115, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(120, f, 114, 'endergetic:ender_fire') })
        steps.push(function () { return command('summon wildscapes:incendiary_bottle 121.5 ' + (f + 0.35) + ' 115.5 {Motion:[0.0d,-0.05d,0.0d]}', 1800) })
        steps.push(observe('ow.ws-bottle.existing-center', 121, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-bottle.existing-nw', 120, f, 114, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-bottle.east', 122, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-bottle.south', 121, f, 116, expectFor(null, 'endergetic:ender_fire')))

        // ---- 8. Wildscapes 燃烧效果：末地石 3x3（含已有末影火）----
        steps.push(function () { stage = 'ws-effect'; return command('fill 124 ' + y + ' 114 126 ' + y + ' 116 minecraft:end_stone', 200) })
        steps.push(function () { return command('fill 124 ' + f + ' 114 126 ' + (f + 2) + ' 116 minecraft:air', 200) })
        steps.push(function () { return setBlock(125, f, 115, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(124, f, 116, 'endergetic:ender_fire') })
        steps.push(function () { return command('summon minecraft:zombie 125.5 ' + f + ' 115.5 {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Invulnerable:1b,Tags:["ef_dummy"]}', 350) })
        steps.push(function () { return command('effect give @e[tag=ef_dummy,limit=1] wildscapes:incendiary 1 0', 900) })
        steps.push(function () { return command('kill @e[tag=ef_dummy]', 150) })
        steps.push(observe('ow.ws-effect.existing-center', 125, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-effect.existing-sw', 124, f, 116, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.ws-effect.east', 126, f, 115, expectFor(null, 'endergetic:ender_fire')))

        // ---- 9. Resonant End 虚空方块 / 虚空流体原始点火 ----
        steps.push(function () { stage = 're-void-top'; return setBlock(110, y, 120, 'resonantend:void_block') })
        steps.push(function () { return setBlock(110, f, 120, 'minecraft:air') })
        steps.push(function () { return useOn(b, 110, 120, 'up', y) })
        steps.push(observe('ow.re-void-top', 110, f, 120, expectFor(null, 'resonantend:void_flame[liquid=false]')))

        steps.push(function () { stage = 're-void-liquid'; return setBlock(113, y - 1, 120, 'minecraft:stone') })
        steps.push(function () { return setBlock(113, y, 120, 'resonantend:void') })
        steps.push(function () { return setBlock(113, f, 120, 'minecraft:air') })
        steps.push(function () { return command('enderfire state 113 ' + y + ' 120 re-base-liquid', 120) })
        steps.push(function () { return useOn(b, 113, 120, 'up', y) })
        steps.push(observe('ow.re-void-liquid', 113, f, 120, expectFor(null, 'resonantend:void_flame[liquid=true]')))

        // ---- 10. Resonant 虚空方块侧面：下方为末地石基底（空气格）----
        steps.push(function () { stage = 're-side-endbase'; return setBlock(117, y, 120, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(117, f, 120, 'minecraft:air') })
        steps.push(function () { return setBlock(116, f, 120, 'resonantend:void_block') })
        sideEastSteps(steps, b, 116, 120, f)
        steps.push(observe('ow.re-side-endbase', 117, f, 120, expectFor(null, 'endergetic:ender_fire')))

        // ---- 11. Resonant 虚空方块侧面：目标格已有末影火 ----
        steps.push(function () { stage = 're-side-existing'; return setBlock(121, y, 120, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(121, f, 120, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(120, f, 120, 'resonantend:void_block') })
        sideEastSteps(steps, b, 120, 120, f)
        steps.push(observe('ow.re-side-existing', 121, f, 120, expectFor(null, 'endergetic:ender_fire')))

        // ---- 12. Resonant 虚空方块侧面：下方为普通石头（正常虚空火保持）----
        steps.push(function () { stage = 're-side-stone'; return setBlock(125, y, 120, 'minecraft:stone') })
        steps.push(function () { return setBlock(125, f, 120, 'minecraft:air') })
        steps.push(function () { return setBlock(124, f, 120, 'resonantend:void_block') })
        sideEastSteps(steps, b, 124, 120, f)
        steps.push(observe('ow.re-side-stone', 125, f, 120, expectFor(null, 'resonantend:void_flame[liquid=false]')))

        // ---- 13. 其他火焰回归 ----
        let regs = [
            ['stone', 110, 125, 'minecraft:stone', 'minecraft:fire'],
            ['soul_sand', 113, 125, 'minecraft:soul_sand', 'minecraft:soul_fire'],
            ['copper_block', 116, 125, 'minecraft:copper_block', 'caverns_and_chasms:cupric_fire'],
            ['spawner', 119, 125, 'minecraft:spawner', 'dungeonsdelight:living_fire'],
            ['ancient_wax', 122, 125, 'netherexp:ancient_wax_block', 'netherexp:ancient_fire'],
            ['netherrack', 125, 125, 'minecraft:netherrack', 'minecraft:fire']
        ]
        for (let i = 0; i < regs.length; i++) {
            let r = regs[i]
            let label = r[0]
            let bx = r[1]
            let bz = r[2]
            let block = r[3]
            let expected = r[4]
            steps.push(function () { stage = 'reg-' + label; return setBlock(bx, y, bz, block) })
            steps.push(function () { return setBlock(bx, f, bz, 'minecraft:air') })
            steps.push(function () { return useOn(b, bx, bz, 'up', y) })
            steps.push(observe('ow.reg.' + label, bx, f, bz, expectFor(null, expected)))
        }

        // ---- 14. 水不冲灭末影火 ----
        steps.push(function () { stage = 'water'; return setBlock(128, y, 125, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(128, f, 125, 'minecraft:air') })
        steps.push(function () { return useOn(b, 128, 125, 'up', y) })
        steps.push(observe('ow.water.before', 128, f, 125, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(129, f, 125, 'minecraft:water') })
        steps.push(function () { return wait(1300) })
        steps.push(observe('ow.water.fire-after', 128, f, 125, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(129, f, 125, 'minecraft:air') })
        steps.push(function () { return command('fill 120 ' + f + ' 116 135 ' + (f + 1) + ' 134 minecraft:air', 300) })
        steps.push(function () { return wait(200) })

        // ---- 15. 实体火（末影火）：放在玩家待命点同区块旁确保实体 tick ----
        steps.push(function () { stage = 'entity-fire'; return setBlock(121, y, 108, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(121, f, 108, 'minecraft:air') })
        steps.push(function () { return useOn(b, 121, 108, 'up', y) })
        steps.push(observe('ow.entity.fire-block', 121, f, 108, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return command('enderfire state 121 ' + f + ' 108 before-zombie', 120) })
        steps.push(function () { return command('summon minecraft:zombie 121.5 ' + f + ' 108.5 {NoAI:0b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,Tags:["ef_zombie"],Attributes:[{Name:"minecraft:generic.movement_speed",Base:0.0d}]}', 480) })
        steps.push(function () { return command('enderfire zombieinfo in-fire-early', 120) })
        steps.push(function () { return shot('entity-fire') })
        steps.push(function () { return wait(700) })
        steps.push(function () { return command('enderfire zombieinfo in-fire-late', 120) })
        steps.push(function () { return command('weather rain 600', 1300) })
        steps.push(function () { return command('enderfire zombieinfo in-rain', 120) })
        steps.push(function () { return command('weather clear', 200) })
        steps.push(function () { return setBlock(123, f, 108, 'minecraft:water') })
        steps.push(function () { return command('tp @e[tag=ef_zombie,limit=1] 123.5 ' + f + ' 108.5', 950) })
        steps.push(function () { return command('enderfire zombieinfo in-water', 150) })
        steps.push(function () { return command('enderfire zombieclear', 120) })
        steps.push(function () { return command('fill 119 ' + f + ' 106 126 ' + (f + 3) + ' 113 minecraft:air', 200) })
        steps.push(function () { return command('enderfire extinguishplayer', 120) })

        // ---- 15.5 眼中在虚空流体里点末地石 / 虚空方块（客户端命中忽略流体）----
        steps.push(function () { stage = 'eye-in-void-endstone'; return setBlock(132, y, 130, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(132, f, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f + 1, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f + 2, 130, 'minecraft:air') })
        steps.push(function () {
            return command('tp @s 130.5 ' + f + ' 130.5 -90 41.9015', 260)
        })
        steps.push(function () { return setBlock(130, f + 1, 130, 'resonantend:void') })
        steps.push(function () { return command('enderfire click', 340) })
        steps.push(function () { return command('tp @s ' + (O.sbx + 0.5) + ' ' + O.sby + ' ' + (O.sbz + 0.5) + ' 0 0', 220) })
        steps.push(observe('ow.eye-in-void.endstone.target', 132, f, 130, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.eye-in-void.endstone.above-head', 130, f + 2, 130, expectFor(null, 'minecraft:air')))
        steps.push(function () { return command('fill 130 ' + f + ' 130 130 ' + (f + 2) + ' 130 minecraft:air', 200) })
        steps.push(function () { return command('effect clear @s', 150) })

        steps.push(function () { stage = 'eye-in-void-voidblock'; return setBlock(132, y, 130, 'minecraft:stone') })
        steps.push(function () { return setBlock(131, f, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(132, f, 130, 'resonantend:void_block') })
        steps.push(function () {
            return command('tp @s 130.5 ' + f + ' 130.5 -90 37.0469', 260)
        })
        steps.push(function () { return setBlock(130, f + 1, 130, 'resonantend:void') })
        steps.push(function () { return command('enderfire click', 340) })
        steps.push(function () { return command('tp @s ' + (O.sbx + 0.5) + ' ' + O.sby + ' ' + (O.sbz + 0.5) + ' 0 0', 220) })
        steps.push(observe('ow.eye-in-void.voidblock.flame', 131, f, 130, expectFor(null, 'resonantend:void_flame[liquid=false]')))
        steps.push(observe('ow.eye-in-void.voidblock.above-head', 130, f + 2, 130, expectFor(null, 'minecraft:air')))
        steps.push(function () { return command('fill 130 ' + f + ' 130 130 ' + (f + 2) + ' 130 minecraft:air', 200) })
        steps.push(function () { return setBlock(132, f, 130, 'minecraft:air') })
        steps.push(function () { return command('effect clear @s', 150) })

        // ---- 16. 200 ticks 后检查 + 区块卸载重载 ----
        steps.push(function () {
            stage = 'long-live-check'
            let elapsed = Date.now() - Number(observations.owLongLiveStart)
            observations.owLongLiveElapsedMs = elapsed
            record('ow-long-live-elapsed', String(elapsed))
            return wait(elapsed < 12300 ? (12300 - elapsed) : 200)
        })
        steps.push(observe('ow.long-live.after-200t', 134, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { stage = 'chunk-reload'; return command('tp @s 2500 150 2500 0 0', 1800) })
        steps.push(function () { return command('tp @s ' + (O.sbx + 0.5) + ' ' + O.sby + ' ' + (O.sbz + 0.5) + ' 0 0', 1600) })
        steps.push(observe('ow.chunk-reload.end-stone', 110, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('ow.chunk-reload.long-live', 134, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 截图
        steps.push(function () { stage = 'overworld-shot'; return command('tp @s 120.5 204 104.5 180 22', 900) })
        steps.push(function () { return shot('overworld-arena') })
        steps.push(function () { return command('tp @s ' + (O.sbx + 0.5) + ' ' + O.sby + ' ' + (O.sbz + 0.5) + ' 0 0', 300) })
        return steps
    }

    function endSteps() {
        let b = E
        let y = b.floorY
        let f = b.fireY
        let steps = []

        steps.push(function () { stage = 'end-build'; return buildPlatform(E) })
        steps.push(function () { stage = 'end-tp'; return command('execute in minecraft:the_end run tp @s ' + (E.sbx + 0.5) + ' ' + E.sby + ' ' + (E.sbz + 0.5) + ' 0 0', 3000) })

        // 1. 末地石点火
        steps.push(function () { stage = 'end-ignite-endstone'; return setBlock(110, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(110, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 110, 110, 'up', y) })
        steps.push(observe('end.ignite.end_stone', 110, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 2. 末地石砖点火
        steps.push(function () { stage = 'end-ignite-bricks'; return setBlock(113, y, 110, 'minecraft:end_stone_bricks') })
        steps.push(function () { return setBlock(113, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 113, 110, 'up', y) })
        steps.push(observe('end.ignite.end_stone_bricks', 113, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 3. Endergetic eumus
        steps.push(function () { stage = 'end-ignite-eumus'; return setBlock(116, y, 110, 'endergetic:eumus') })
        steps.push(function () { return setBlock(116, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 116, 110, 'up', y) })
        steps.push(observe('end.ignite.eumus', 116, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 4. 邻居更新 + 200 ticks 存活
        steps.push(function () { stage = 'end-neighbor'; return setBlock(119, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(119, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 119, 110, 'up', y) })
        steps.push(observe('end.neighbor.initial', 119, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(120, f, 110, 'minecraft:stone') })
        steps.push(function () { return wait(300) })
        steps.push(observe('end.neighbor.side-placed', 119, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(function () { return setBlock(120, f, 110, 'minecraft:air') })
        steps.push(function () { return wait(300) })
        steps.push(observe('end.neighbor.side-removed', 119, f, 110, expectFor(null, 'endergetic:ender_fire')))

        steps.push(function () { stage = 'end-long-live-ignite'; return setBlock(122, y, 110, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(122, f, 110, 'minecraft:air') })
        steps.push(function () { return useOn(b, 122, 110, 'up', y) })
        steps.push(function () { observations.endLongLiveStart = Date.now() })
        steps.push(observe('end.long-live.initial', 122, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 5. 末地 Wildscapes spread（含已有末影火）
        steps.push(function () { stage = 'end-ws-spread'; return command('fill 124 ' + y + ' 114 126 ' + y + ' 116 minecraft:end_stone', 200) })
        steps.push(function () { return command('fill 124 ' + f + ' 114 126 ' + (f + 2) + ' 116 minecraft:air', 200) })
        steps.push(function () { return setBlock(125, f, 115, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(124, f, 116, 'endergetic:ender_fire') })
        steps.push(function () { return command('enderfire spread 125 ' + f + ' 115', 450) })
        steps.push(observe('end.ws-spread.existing-center', 125, f, 115, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.ws-spread.existing-sw', 124, f, 116, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.ws-spread.east', 126, f, 115, expectFor(null, 'endergetic:ender_fire')))

        // 6. 末地 Resonant 虚空方块侧面（下方末地石）
        steps.push(function () { stage = 'end-re-side-endbase'; return setBlock(117, y, 120, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(117, f, 120, 'minecraft:air') })
        steps.push(function () { return setBlock(116, f, 120, 'resonantend:void_block') })
        sideEastSteps(steps, b, 116, 120, f)
        steps.push(observe('end.re-side-endbase', 117, f, 120, expectFor(null, 'endergetic:ender_fire')))

        // 7. 末地 Resonant 虚空方块顶面（原有点火行为）
        steps.push(function () { stage = 'end-re-void-top'; return setBlock(110, y, 120, 'resonantend:void_block') })
        steps.push(function () { return setBlock(110, f, 120, 'minecraft:air') })
        steps.push(function () { return useOn(b, 110, 120, 'up', y) })
        steps.push(observe('end.re-void-top', 110, f, 120, expectFor(null, 'resonantend:void_flame[liquid=false]')))

        // 8. 末地 Resonant 虚空方块侧面：目标格已有末影火
        steps.push(function () { stage = 'end-re-side-existing'; return setBlock(121, y, 120, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(121, f, 120, 'endergetic:ender_fire') })
        steps.push(function () { return setBlock(120, f, 120, 'resonantend:void_block') })
        sideEastSteps(steps, b, 120, 120, f)
        steps.push(observe('end.re-side-existing', 121, f, 120, expectFor(null, 'endergetic:ender_fire')))

        // 9. 末地 Resonant 虚空流体点火
        steps.push(function () { stage = 'end-re-void-liquid'; return setBlock(113, y - 1, 120, 'minecraft:stone') })
        steps.push(function () { return setBlock(113, y, 120, 'resonantend:void') })
        steps.push(function () { return setBlock(113, f, 120, 'minecraft:air') })
        steps.push(function () { return useOn(b, 113, 120, 'up', y) })
        steps.push(observe('end.re-void-liquid', 113, f, 120, expectFor(null, 'resonantend:void_flame[liquid=true]')))

        // 10. 末地普通火回归
        steps.push(function () { stage = 'end-reg-stone'; return setBlock(128, y, 125, 'minecraft:stone') })
        steps.push(function () { return setBlock(128, f, 125, 'minecraft:air') })
        steps.push(function () { return useOn(b, 128, 125, 'up', y) })
        steps.push(observe('end.reg.stone', 128, f, 125, expectFor(null, 'minecraft:fire')))

        // 10.5 末地：眼中在虚空流体里点末地石
        steps.push(function () { stage = 'end-eye-in-void-endstone'; return setBlock(132, y, 130, 'minecraft:end_stone') })
        steps.push(function () { return setBlock(132, f, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f + 1, 130, 'minecraft:air') })
        steps.push(function () { return setBlock(130, f + 2, 130, 'minecraft:air') })
        steps.push(function () {
            return command('tp @s 130.5 ' + f + ' 130.5 -90 41.9015', 300)
        })
        steps.push(function () { return setBlock(130, f + 1, 130, 'resonantend:void') })
        steps.push(function () { return command('enderfire click', 340) })
        steps.push(function () { return command('execute in minecraft:the_end run tp @s ' + (E.sbx + 0.5) + ' ' + E.sby + ' ' + (E.sbz + 0.5) + ' 0 0', 260) })
        steps.push(observe('end.eye-in-void.endstone.target', 132, f, 130, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.eye-in-void.endstone.above-head', 130, f + 2, 130, expectFor(null, 'minecraft:air')))
        steps.push(function () { return command('execute in minecraft:the_end run fill 130 ' + f + ' 130 130 ' + (f + 2) + ' 130 minecraft:air', 200) })
        steps.push(function () { return command('effect clear @s', 150) })

        // 11. 200 ticks 检查
        steps.push(function () {
            stage = 'end-long-live-check'
            let elapsed = Date.now() - Number(observations.endLongLiveStart)
            observations.endLongLiveElapsedMs = elapsed
            record('end-long-live-elapsed', String(elapsed))
            return wait(elapsed < 12300 ? (12300 - elapsed) : 200)
        })
        steps.push(observe('end.long-live.after-200t', 122, f, 110, expectFor(null, 'endergetic:ender_fire')))

        // 10.8 末地实际卸载（离开维度）后重进，火焰状态持久化
        steps.push(function () { stage = 'end-leave-dimension'; return command('execute in minecraft:overworld run tp @s 120.5 200 102.5 0 0', 1600) })
        steps.push(function () { return wait(1200) })
        steps.push(function () { return command('execute in minecraft:the_end run tp @s 120.5 100 102.5 0 0', 2800) })
        steps.push(observe('end.chunk-reload.end-stone', 110, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.chunk-reload.bricks', 113, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.chunk-reload.long-live', 122, f, 110, expectFor(null, 'endergetic:ender_fire')))
        steps.push(observe('end.chunk-reload.ws-existing', 125, f, 115, expectFor(null, 'endergetic:ender_fire')))

        // 截图
        steps.push(function () { stage = 'end-shot'; return command('execute in minecraft:the_end run tp @s 120.5 104 104.5 180 22', 1100) })
        steps.push(function () { return shot('end-arena') })
        steps.push(function () { return command('execute in minecraft:the_end run tp @s ' + (E.sbx + 0.5) + ' ' + E.sby + ' ' + (E.sbz + 0.5) + ' 0 0', 400) })
        return steps
    }

    function runScenario() {
        let steps = []
        steps.push(function () {
            if (mpMode) {
                return enterDedicatedServer()
            }
            return enterWorld(String(PlaywrightTest.worldName()))
        })
        steps.push(function () { stage = 'setup'; return command('gamemode creative @s', 250) })
        steps.push(function () { return command('effect clear @s', 150) })
        steps.push(function () { return command('gamerule sendCommandFeedback false', 120) })
        steps.push(function () { return command('gamerule commandBlockOutput false', 120) })
        steps.push(function () { return command('gamerule doMobSpawning false', 120) })
        steps.push(function () { return command('gamerule doWeatherCycle false', 120) })
        steps.push(function () { return command('weather clear', 200) })
        steps.push(function () { return command('time set midnight', 150) })
        steps.push(function () { return command('kill @e[type=minecraft:zombie,tag=ef_zombie]', 120) })
        steps.push(function () { return command('kill @e[type=minecraft:zombie,tag=ef_dummy]', 120) })
        steps.push(function () { return buildPlatform(O) })

        let ow = overworldSteps()
        for (let i = 0; i < ow.length; i++) steps.push(ow[i])
        let end = endSteps()
        for (let i = 0; i < end.length; i++) steps.push(end[i])

        steps.push(function () { stage = 'final-kubejs-errors'; return command('kubejs errors', 500) })
        steps.push(function () {
            stage = 'finish'
            let status = (strict && failures.length > 0) ? 'FAIL' : 'PASS'
            let summary = {
                runId: probeRunId,
                strict: strict,
                checkCount: checks.length,
                failureCount: failures.length,
                failures: failures,
                observations: observations
            }
            console.info('[PW-ENDERFIRE] SUMMARY ' + JSON.stringify(summary))
            PlaywrightTest.finish(status, 'enderfire probe checks=' + checks.length + ' failures=' + failures.length +
                (failures.length > 0 ? ' :: ' + failures.join(' | ') : ''))
        })
        return series(steps)
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('enderfire-probe-started', 'PASS', 'isolated Playwright TestClient strict=' + strict)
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
