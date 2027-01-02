/*
 * 魂火喷火器 × MoreFire 原生 Mixin 隔离实机探针（runId 前缀 pwsp-soulflame-）。
 * 覆盖：普通/魂火喷火器地面与实体、灵魂沙基底、悬空回退、凝固汽油加成、燃料爆发（含强制双附魔）、
 * 副手使用、喷射期间打火石火焰不被误替换、MoreFire 替换事件取消回退、/reload 后定义仍有效。
 * 所有物品使用均通过真实 player.startUsingItem（持续喷射）或 gameMode.useItem（燃料爆发）触发原版模组调用链。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') return
    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-soulflame-') !== 0) return

    const BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const MoreFireRuntime = Java.loadClass('com.morefire.MoreFireRuntime')
    const MoreFireRegistry = Java.loadClass('com.morefire.MoreFireRegistry')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

    const FLOOR_Y = 150
    const FEET_Y = 151
    const PX = 103.5
    const PZ = 100.5
    const FLOOR_AIM = [106.5, 151.0, 100.5]
    const GOLEM_POS = [106.5, 151.0, 100.5]
    const GOLEM_AIM = [106.5, 152.35, 100.5]
    const FLOAT_POS = [106, 156, 100]

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-SOULFLAME] ' + name + ' PASS ' + String(detail == null ? '' : detail))
    }

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-SOULFLAME] FAILED ' + detail)
        try {
            console.error('[PW-SOULFLAME] STACK ' + (error != null && error.stack != null ? String(error.stack) : 'none'))
        } catch (ignored) {
        }
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('soulflame-failure')).then(function () {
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

    function server() {
        let integrated = mc().getSingleplayerServer()
        if (integrated == null) throw new Error('integrated server is null')
        return integrated
    }

    function serverLevel() {
        return server().overworld()
    }

    function blockIdAt(x, y, z) {
        let level = mc().level
        if (level == null) return 'no-level'
        let state = level.getBlockState(new BlockPos(x, y, z))
        let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
        return key == null ? 'unknown' : String(key)
    }

    function blockIdAtInDim(dimId, x, y, z) {
        let levels = server().getAllLevels()
        for (let level of levels) {
            try {
                if (String(level.dimension) === dimId) {
                    let state = level.getBlockState(new BlockPos(x, y, z))
                    let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
                    return key == null ? 'unknown' : String(key)
                }
            } catch (error) {
                return 'error:' + String(error)
            }
        }
        return 'missing-dim:' + dimId
    }

    function countBlocks(x1, y1, z1, x2, y2, z2, id) {
        let n = 0
        for (let x = x1; x <= x2; x++) {
            for (let y = y1; y <= y2; y++) {
                for (let z = z1; z <= z2; z++) {
                    if (blockIdAt(x, y, z) === id) n++
                }
            }
        }
        return n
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

    function aimFloor() {
        return command('tp @s 103.5 151 100.5 -90 28.37', 240)
    }

    function aimGolem() {
        return command('tp @s 103.5 151 100.5 -90 5.14', 240)
    }

    function aimFloat() {
        return command('tp @s 103.5 151 100.5 -90 -48.41', 240)
    }

    function clearField() {
        return command('fill 102 151 97 110 157 103 minecraft:air', 120).then(function () {
            return command('fill 104 150 98 109 150 103 minecraft:stone', 120)
        })
    }

    function give(hand, soul, napalm, burst) {
        return command('soulflame give ' + hand + ' ' + soul + ' ' + napalm + ' ' + burst, 220)
    }

    function stream(hand, ms) {
        return command('soulflame stream start ' + hand, 30).then(function () {
            return wait(ms == null ? 300 : ms)
        }).then(function () {
            return command('soulflame stream stop', 220)
        })
    }

    function findTagged(tag) {
        let iterator = serverLevel().getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity != null && entity.isAlive() && entity.getTags().contains(tag)) return entity
            } catch (ignored) {
            }
        }
        return null
    }

    function entityInfo(tag) {
        let entity = findTagged(tag)
        if (entity == null) return null
        let fireId = null
        let fireTime = -1
        try {
            let current = MoreFireRuntime.currentFire(entity)
            fireId = current == null ? null : String(current)
            fireTime = Number(MoreFireRuntime.fireTime(entity))
        } catch (error) {
            fireId = 'ERROR:' + String(error)
        }
        return {
            health: Number(entity.getHealth()),
            remainingFireTicks: Number(entity.getRemainingFireTicks()),
            fireId: fireId,
            fireTime: fireTime,
            x: Number(entity.getX()),
            y: Number(entity.getY()),
            z: Number(entity.getZ())
        }
    }

    function killTargets() {
        return command('kill @e[tag=sf_target]', 160)
    }

    function spawnGolem(extraTag) {
        let tags = '"sf_target"' + (extraTag ? ',"' + extraTag + '"' : '')
        return command('summon minecraft:iron_golem ' + GOLEM_POS[0] + ' ' + GOLEM_POS[1] + ' ' + GOLEM_POS[2] +
            ' {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:[' + tags + ']}', 350)
    }

    function shot(name) {
        return page.screenshot().capture(screenshotPath(name)).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function groundBoxCount(id) {
        return countBlocks(104, 151, 99, 109, 151, 101, id)
    }

    function recordInfo(name, info) {
        results[name] = info
        record(name, JSON.stringify(info))
    }

    const steps = []

    steps.push(function () {
        stage = 'defs'
        let soul = MoreFireRegistry.get(new ResourceLocation('rainbow', 'soul_flame'))
        check(soul != null, 'rainbow:soul_flame definition missing')
        let def = {
            damage: Number(soul.fireDamage()),
            blockWater: Boolean(soul.blockWaterExtinguish()),
            blockRain: Boolean(soul.blockRainExtinguish()),
            entityWater: Boolean(soul.entityWaterExtinguish()),
            entityRain: Boolean(soul.entityRainExtinguish())
        }
        results.def = def
        record('def:soul_flame', JSON.stringify(def))
        check(def.damage === 2.0, 'soul flame damage expected 2.0, got ' + def.damage)
        check(!def.blockWater && !def.blockRain && !def.entityWater && !def.entityRain,
            'soul flame extinguisher flags expected all false')
        return command('soulflame def', 200)
    })

    steps.push(function () {
        stage = 'setup'
        let commands = [
            'gamerule sendCommandFeedback false',
            'gamerule doMobSpawning false',
            'gamerule doWeatherCycle false',
            'gamerule doDaylightCycle false',
            'weather clear 1000000',
            'time set 6000',
            'gamemode survival @s',
            'effect clear @s',
            'attribute @s minecraft:generic.max_health base set 1024',
            'effect give @s minecraft:instant_health 1 4 true',
            'kill @e[tag=sf_target]',
            'fill 100 150 95 112 150 105 minecraft:stone',
            'fill 100 151 95 112 157 105 minecraft:air',
            'setworldspawn 103 151 100'
        ]
        function runCommands(index) {
            if (index >= commands.length) return wait(0)
            return command(commands[index], 90).then(function () {
                return runCommands(index + 1)
            })
        }
        return runCommands(0)
    })

    // 1. 普通喷火器喷射地面 -> 原版火，不产生 rainbow:soul_flame
    steps.push(function () {
        stage = 'normal-ground'
        return clearField().then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 0, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let soul = groundBoxCount('rainbow:soul_flame')
            let fire = groundBoxCount('minecraft:fire')
            recordInfo('normal-ground', { soul: soul, fire: fire })
            check(soul === 0, 'normal flamethrower must not place soul flame, count=' + soul)
            check(fire > 0, 'normal flamethrower must place vanilla fire, count=' + fire)
            return killTargets()
        })
    })

    // 2. 魂火喷火器喷射普通石头 -> rainbow:soul_flame
    steps.push(function () {
        stage = 'soul-ground-stone'
        return clearField().then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let soul = groundBoxCount('rainbow:soul_flame')
            let fire = groundBoxCount('minecraft:fire')
            recordInfo('soul-ground-stone', { soul: soul, fire: fire })
            check(soul > 0, 'soul flamethrower must place rainbow:soul_flame on stone')
            check(fire === 0, 'soul flamethrower must not leave vanilla fire on stone, count=' + fire)
            return shot('soul-ground')
        })
    })

    // 3. 魂火喷火器喷射灵魂沙 -> rainbow:soul_flame（原版 BaseFireBlock.getState 会得到 soul_fire）
    steps.push(function () {
        stage = 'soul-ground-soulsand'
        return clearField().then(function () {
            return command('setblock 106 150 100 minecraft:soul_sand', 120)
        }).then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let soul = groundBoxCount('rainbow:soul_flame')
            let soulFire = groundBoxCount('minecraft:soul_fire')
            recordInfo('soul-ground-soulsand', { soul: soul, soulFire: soulFire })
            check(soul > 0, 'soul flamethrower must place rainbow:soul_flame on soul sand')
            check(soulFire === 0, 'soul flamethrower must not leave minecraft:soul_fire on soul sand')
            return clearField()
        })
    })

    // 3b. 不同维度相同坐标互不影响
    steps.push(function () {
        stage = 'dimension-isolation'
        return clearField().then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let overworldBefore = blockIdAt(106, 151, 100)
            check(overworldBefore === 'rainbow:soul_flame', 'overworld soul flame missing before dimension check: ' + overworldBefore)
            return command('execute in minecraft:the_nether run forceload add 106 100', 1500)
        }).then(function () {
            return command('execute in minecraft:the_nether run setblock 106 150 100 minecraft:stone', 450)
        }).then(function () {
            return command('execute in minecraft:the_nether run setblock 106 151 100 minecraft:fire', 450)
        }).then(function () {
            function pollNether(attemptsLeft) {
                let netherNow = blockIdAtInDim('minecraft:the_nether', 106, 151, 100)
                if (netherNow === 'minecraft:fire' || attemptsLeft <= 0) return wait(0)
                return wait(400).then(function () {
                    return pollNether(attemptsLeft - 1)
                })
            }
            return pollNether(10)
        }).then(function () {
            let overworld = blockIdAt(106, 151, 100)
            let nether = blockIdAtInDim('minecraft:the_nether', 106, 151, 100)
            recordInfo('dimension-isolation', { overworld: overworld, nether: nether })
            check(overworld === 'rainbow:soul_flame', 'overworld soul flame changed by nether fire: ' + overworld)
            check(nether === 'minecraft:fire', 'nether fire at same coordinates changed: ' + nether)
            return command('execute in minecraft:the_nether run setblock 106 151 100 minecraft:air', 250)
        }).then(function () {
            return command('execute in minecraft:the_nether run setblock 106 150 100 minecraft:air', 250)
        }).then(function () {
            return command('execute in minecraft:the_nether run forceload remove 106 100', 300)
        }).then(function () {
            return clearField()
        })
    })

    // 4. 魂火喷火器喷射悬空位置 -> 遵循原版回退逻辑（不放置魂火，也不放置普通火）
    steps.push(function () {
        stage = 'soul-ground-suspended'
        return clearField().then(function () {
            return command('setblock ' + FLOAT_POS[0] + ' ' + FLOAT_POS[1] + ' ' + FLOAT_POS[2] + ' minecraft:stone', 120)
        }).then(function () {
            return aimFloat()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let soul = countBlocks(104, 153, 99, 109, 155, 101, 'rainbow:soul_flame')
            let fire = countBlocks(104, 153, 99, 109, 155, 101, 'minecraft:fire')
            recordInfo('soul-ground-suspended', { soul: soul, fire: fire })
            check(soul === 0 && fire === 0, 'suspended placement must not place soul flame or vanilla fire')
            return clearField()
        })
    })

    // 5. 普通喷火器攻击生物 -> 原版燃烧，无 MoreFire 追踪
    steps.push(function () {
        stage = 'normal-entity'
        return killTargets().then(function () {
            return clearField()
        }).then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('main', 0, 0, 0)
        }).then(function () {
            let before = entityInfo('sf_target')
            check(before != null, 'normal entity target missing')
            return stream('main', 300).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('normal-entity', { before: before, after: after, damage: before.health - after.health })
                check(after != null, 'normal entity target disappeared')
                check(after.fireId === null || after.fireId === 'null', 'normal flamethrower must not attach MoreFire fire, got ' + after.fireId)
                check(after.remainingFireTicks > 120 && after.remainingFireTicks <= 200,
                    'normal flamethrower vanilla burn ticks unexpected: ' + after.remainingFireTicks)
                check(after.health < before.health, 'normal flamethrower must deal damage')
                return killTargets()
            })
        })
    })

    // 6. 魂火喷火器攻击生物 -> MoreFire rainbow:soul_flame，燃烧时长 300 tick 基准
    steps.push(function () {
        stage = 'soul-entity'
        return killTargets().then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            let before = entityInfo('sf_target')
            return stream('main', 300).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('soul-entity', { before: before, after: after, damage: before.health - after.health })
                check(after != null, 'soul entity target disappeared')
                check(after.fireId === 'rainbow:soul_flame', 'soul flamethrower must attach rainbow:soul_flame, got ' + after.fireId)
                check(after.fireTime > 220 && after.fireTime <= 300, 'soul entity fireTime expected ~300, got ' + after.fireTime)
                check(after.remainingFireTicks > 220 && after.remainingFireTicks <= 300,
                    'soul entity remainingFireTicks expected ~300, got ' + after.remainingFireTicks)
                check(after.health < before.health, 'soul flamethrower must deal damage')
                return shot('soul-entity')
            })
        })
    })

    // 7. 魂火喷火器 + 凝固汽油 III -> 原生加成保留：(10 + (3+1)*5)*20 = 600 tick
    steps.push(function () {
        stage = 'napalm-entity'
        return killTargets().then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('main', 1, 3, 0)
        }).then(function () {
            let before = entityInfo('sf_target')
            return stream('main', 300).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('napalm-entity', { before: before, after: after, damage: before.health - after.health })
                check(after.fireId === 'rainbow:soul_flame', 'napalm soul flame id mismatch: ' + after.fireId)
                check(after.fireTime > 500 && after.fireTime <= 600,
                    'napalm III soul fireTime expected ~600, got ' + after.fireTime)
                check(after.remainingFireTicks > 500 && after.remainingFireTicks <= 600,
                    'napalm III remainingFireTicks expected ~600, got ' + after.remainingFireTicks)
                return killTargets()
            })
        })
    })

    // 7b. 火焰保护 IV 减半以上燃烧时长：保留原生 setSecondsOnFire 的保护附魔减伤（300 -> 120 tick）
    steps.push(function () {
        stage = 'fire-protection'
        return killTargets().then(function () {
            return command('time set 18000', 120)
        }).then(function () {
            return aimGolem()
        }).then(function () {
            return command('summon minecraft:zombie 106.5 151 100.5 {NoAI:1b,Silent:1b,PersistenceRequired:1b,Health:200.0f,Attributes:[{Name:"minecraft:generic.max_health",Base:200.0d}],HandItems:[{},{}],ArmorItems:[{},{},{id:"minecraft:diamond_chestplate",Count:1b,tag:{Enchantments:[{id:"minecraft:fire_protection",lvl:4}]}},{id:"minecraft:iron_helmet",Count:1b}],Tags:["sf_target"]}', 350)
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            let before = entityInfo('sf_target')
            check(before != null, 'fire protection target missing')
            return stream('main', 250).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('fire-protection', { before: before, after: after, damage: before.health - after.health })
                check(after != null, 'fire protection target disappeared')
                check(after.fireId === 'rainbow:soul_flame', 'fire protection target soul flame mismatch: ' + after.fireId)
                check(after.fireTime > 40 && after.fireTime <= 120,
                    'fire protection IV soul fireTime expected <=120 ticks, got ' + after.fireTime)
                check(after.remainingFireTicks > 40 && after.remainingFireTicks <= 120,
                    'fire protection IV remainingFireTicks expected <=120, got ' + after.remainingFireTicks)
                return command('time set 6000', 120).then(function () {
                    return killTargets()
                })
            })
        })
    })

    // 8. 燃料爆发（无魂火）-> 原版火，不附着 MoreFire 火焰
    steps.push(function () {
        stage = 'burst-normal'
        return killTargets().then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('main', 0, 0, 1)
        }).then(function () {
            let before = entityInfo('sf_target')
            return command('soulflame burst main', 280).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('burst-normal', { before: before, after: after, damage: before.health - after.health })
                check(after.fireId === null || after.fireId === 'null', 'normal fuel burst must not attach MoreFire fire, got ' + after.fireId)
                check(after.remainingFireTicks > 120 && after.remainingFireTicks <= 200,
                    'normal fuel burst burn ticks expected ~200, got ' + after.remainingFireTicks)
                check(after.health < before.health, 'normal fuel burst must deal damage')
                return killTargets()
            })
        })
    })

    // 9. 燃料爆发 + 强制 soul_burner（正常玩法互斥）-> 走 use 路径并附着魂火，时长 200 tick 基准
    steps.push(function () {
        stage = 'burst-soul'
        return killTargets().then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('main', 1, 0, 1)
        }).then(function () {
            let before = entityInfo('sf_target')
            return command('soulflame burst main', 280).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('burst-soul', { before: before, after: after, damage: before.health - after.health })
                check(after.fireId === 'rainbow:soul_flame', 'forced soul+burst must attach rainbow:soul_flame on use path, got ' + after.fireId)
                check(after.fireTime > 120 && after.fireTime <= 200,
                    'forced soul+burst fireTime expected ~200, got ' + after.fireTime)
                check(after.health < before.health, 'forced soul+burst must deal damage')
                return killTargets()
            })
        })
    })

    // 10. 副手使用：地面 + 实体都按副手实际物品识别
    steps.push(function () {
        stage = 'offhand-ground'
        return clearField().then(function () {
            return aimFloor()
        }).then(function () {
            return give('off', 1, 0, 0)
        }).then(function () {
            return stream('off', 300)
        }).then(function () {
            let soul = groundBoxCount('rainbow:soul_flame')
            let fire = groundBoxCount('minecraft:fire')
            recordInfo('offhand-ground', { soul: soul, fire: fire })
            check(soul > 0, 'offhand soul flamethrower must place rainbow:soul_flame')
            check(fire === 0, 'offhand soul flamethrower must not leave vanilla fire')
            return killTargets().then(function () { return clearField() })
        })
    })

    steps.push(function () {
        stage = 'offhand-entity'
        return aimGolem().then(function () {
            return spawnGolem(null)
        }).then(function () {
            return give('off', 1, 0, 0)
        }).then(function () {
            let before = entityInfo('sf_target')
            return stream('off', 300).then(function () {
                let after = entityInfo('sf_target')
                recordInfo('offhand-entity', { before: before, after: after, damage: before.health - after.health })
                check(after.fireId === 'rainbow:soul_flame', 'offhand soul flamethrower must attach rainbow:soul_flame, got ' + after.fireId)
                check(after.health < before.health, 'offhand soul flamethrower must deal damage')
                return killTargets()
            })
        })
    })

    // 11. 喷射期间附近用打火石/命令放置的普通火不被误替换
    steps.push(function () {
        stage = 'bystander-fire'
        return clearField().then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return command('soulflame stream start main', 60)
        }).then(function () {
            return command('setblock 108 151 100 minecraft:fire', 100)
        }).then(function () {
            return wait(600)
        }).then(function () {
            let other = blockIdAt(108, 151, 100)
            let own = groundBoxCount('rainbow:soul_flame')
            recordInfo('bystander-fire', { other: other, soul: own })
            check(other === 'minecraft:fire', 'unrelated fire was altered during flamethrower use: ' + other)
            check(own > 0, 'soul flamethrower should still place its own soul flame')
            return command('soulflame stream stop', 220)
        }).then(function () {
            return clearField()
        })
    })

    // 12. 替换事件取消：已带 minecraft:fire 的目标不被替换为魂火，仍回退原版点燃
    steps.push(function () {
        stage = 'replace-cancel'
        return killTargets().then(function () {
            return aimGolem()
        }).then(function () {
            return spawnGolem('sf_cancel_replace')
        }).then(function () {
            return command('soulflame prefire sf_target', 180)
        }).then(function () {
            let pre = entityInfo('sf_target')
            recordInfo('replace-cancel-prefire', pre)
            check(pre != null && pre.fireId === 'minecraft:fire', 'prefire must attach minecraft:fire, got ' + (pre == null ? 'null' : pre.fireId))
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let after = entityInfo('sf_target')
            recordInfo('replace-cancel', after)
            check(after != null, 'replace-cancel target disappeared')
            check(after.fireId === 'minecraft:fire', 'cancelled replacement must keep minecraft:fire, got ' + after.fireId)
            check(after.remainingFireTicks > 240 && after.remainingFireTicks <= 300,
                'cancelled replacement must still apply vanilla burn ticks, got ' + after.remainingFireTicks)
            return killTargets()
        })
    })

    // 13. /reload 后火焰定义仍可用（不缓存失效 FireDefinition）
    steps.push(function () {
        stage = 'reload'
        return clearField().then(function () {
            return command('reload', 0)
        }).then(function () {
            return wait(8000)
        }).then(function () {
            return command('soulflame def', 250)
        }).then(function () {
            return aimFloor()
        }).then(function () {
            return give('main', 1, 0, 0)
        }).then(function () {
            return stream('main', 300)
        }).then(function () {
            let soul = groundBoxCount('rainbow:soul_flame')
            let fire = groundBoxCount('minecraft:fire')
            recordInfo('after-reload', { soul: soul, fire: fire })
            check(soul > 0, 'soul flame placement must still work after /reload')
            check(fire === 0, 'after /reload must not fall back to vanilla fire')
        })
    })

    function runSteps(index) {
        if (index >= steps.length) {
            return wait(0)
        }
        return wait(0).then(function () {
            return steps[index]()
        }).then(function () {
            return runSteps(index + 1)
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('script-started', 'PASS', 'soul flame probe')
            return enterWorld(String(PlaywrightTest.worldName()))
        }).then(function () {
            return runSteps(0)
        }).then(function () {
            return command('soulflame clearplayer', 120)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'soul flame probe passed: ' + Object.keys(results).length + ' scenarios')
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
