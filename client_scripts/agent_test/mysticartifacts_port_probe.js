/*
 * MysticArtifacts 移植物品（小恶魔苏打 / 重斧 / 捕梦网）隔离桌面单人探针。
 * 仅当 Playwright run id 以 pwsp-ma-port- 开头时运行（该前缀已在 agent_test/main.js 排除）。
 * 验证：
 *   1. 5 张新贴图与 4 个物品模型资源可被客户端资源管理器加载，快捷栏/背包/效果图标正常显示；
 *   2. 小恶魔苏打：满饥饿可饮用、饥饿 -1、获得 15 秒魔化效果，
 *      下一次空手伤害约为基准的 1.8 倍且效果被消耗，再下一击恢复基准；
 *   3. 重斧：命中写入摔落增伤标记、将目标击飞（水平远离 + 向上抬升），
 *      被命中目标下一次落地摔落伤害明显高于未命中的基准；
 *      低顶棚挡住上升时，按原版摔落高度修正（-3 格）仍保证落地结算一次摔落伤害；
 *   4. 捕梦网：右键带物品的箱子将其收入网中（保留 BlockState 与容器物品），
 *      物品模型切换为已捕获，右键可原地/邻位放回并恢复内容；基岩等不可捕获方块被拒绝。
 *   5. 捕梦网收容/放置容器时不得产生任何掉落物（防止容器内容复制）：
 *      原版容器方块在 onRemove 会无条件倒出内容，捕获必须先清空现场容器再移除；
 *      末尾用容器批量扫描（箱子/木桶/漏斗/熔炉/酿造台/书架/陶罐/唱片机/讲台/营火/
 *      Lootr 箱子与木桶/工具箱/怪物箱）确认各类容器捕获都不掉物品，并用召唤的掉落物
 *      做检测器对照，防止掉落检测本身失效造成假阴性。
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pwsp-ma-port-') !== 0) {
        return
    }
    // 1.1.35 专用验收探针（ma115_probe.js）复用 pwsp-ma-port- 前缀以便被 main.js 排除。
    if (probeRunId.indexOf('pwsp-ma-port-ma115-') === 0) {
        return
    }
    // 1.1.37 专用验收探针（ma137_probe.js）同样复用 pwsp-ma-port- 前缀。
    if (probeRunId.indexOf('pwsp-ma-port-m137-') === 0) {
        return
    }
    if (probeRunId.indexOf('pwsp-ma-port-m138-') === 0) {
        return
    }
    if (probeRunId.indexOf('pwsp-ma-port-m139-') === 0) {
        return
    }
    if (probeRunId.indexOf('pwsp-ma-port-m140-') === 0) {
        return
    }

    const TAG_ALL = 'ma_probe'
    const TAG_BASE = 'ma_soda_base'
    const TAG_SODA = 'ma_soda_target'
    const TAG_AXE = 'ma_axe_target'
    const TAG_FALL_BASE = 'ma_fall_base'
    const TAG_FALL_AMP = 'ma_fall_amp'
    const TAG_BLOCKED = 'ma_axe_blocked'
    const FALL_TAG = 'mysticartifacts:heavy_axe_fall_until'
    const FIENDISH_ID = 'effect.rainbow.fiendish'

    let page = null
    let stage = 'startup'
    let results = {}

    function record(name, detail) {
        PlaywrightTest.record(name, 'PASS', String(detail == null ? '' : detail))
        console.info('[PW-MA-PORT] ' + name + ' PASS ' + String(detail == null ? '' : detail))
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
        console.error('[PW-MA-PORT] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('ma-port-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs == null ? 250 : waitMs)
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

    function blockPos(x, y, z) {
        return new (Java.loadClass('net.minecraft.core.BlockPos'))(x, y, z)
    }

    function findEntity(tag) {
        let level = serverLevel()
        let iterator = level.getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            if (entity.isAlive() && entity.getTags().contains(tag)) {
                return entity
            }
        }
        return null
    }

    function entitySnapshot(entity) {
        return {
            id: Number(entity.getId()),
            x: Number(entity.getX()),
            y: Number(entity.getY()),
            z: Number(entity.getZ()),
            health: Number(entity.getHealth()),
            onGround: Boolean(entity.onGround())
        }
    }

    function effectInfo(player, descriptionId) {
        let iterator = player.getActiveEffects().iterator()
        while (iterator.hasNext()) {
            let instance = iterator.next()
            if (String(instance.getEffect().getDescriptionId()) === descriptionId) {
                return {
                    amplifier: Number(instance.getAmplifier()),
                    duration: Number(instance.getDuration())
                }
            }
        }
        return null
    }

    function slotStack(slot) {
        let stack = serverPlayer().getInventory().getItem(slot)
        if (stack == null || stack.isEmpty()) {
            return null
        }
        return {
            id: String(stack.id),
            count: Number(stack.count)
        }
    }

    function heldStack() {
        return serverPlayer().getMainHandItem()
    }

    function heldItemId() {
        let stack = heldStack()
        if (stack == null || stack.isEmpty()) {
            return null
        }
        return String(stack.id)
    }

    function heldDamageValue() {
        let stack = heldStack()
        if (stack == null || stack.isEmpty()) {
            return -1
        }
        try {
            return Number(stack.getDamageValue())
        } catch (error) {
            return -2
        }
    }

    function attackStrengthScale() {
        try {
            return Number(serverPlayer().getAttackStrengthScale(0.5))
        } catch (error) {
            return -1
        }
    }

    function capturedTag() {
        let stack = heldStack()
        if (stack == null || stack.isEmpty()) {
            return null
        }
        let tag = stack.nbt
        if (tag == null || !tag.contains('CapturedBlock', 10)) {
            return null
        }
        return tag.getCompound('CapturedBlock')
    }

    function nbtItemSummary(compoundList) {
        let parts = []
        for (let index = 0; index < compoundList.size(); index++) {
            let item = compoundList.getCompound(index)
            parts.push(String(item.getString('id')) + 'x' + Number(item.getByte('Count')))
        }
        return parts.sort().join(',')
    }

    function blockInfo(x, y, z) {
        let level = serverLevel()
        let pos = blockPos(x, y, z)
        let state = level.getBlockState(pos)
        let info = {
            block: String(ForgeRegistries.BLOCKS.getKey(state.getBlock())),
            items: '',
            itemCount: 0,
            customName: ''
        }
        let blockEntity = level.getChunkAt(pos).getBlockEntity(pos)
        if (blockEntity == null) {
            blockEntity = level.getBlockEntity(pos)
        }
        if (blockEntity != null) {
            info.blockEntity = String(blockEntity)
            let nbt = blockEntity.saveWithFullMetadata()
            if (nbt.contains('Items', 9)) {
                let list = nbt.getList('Items', 10)
                info.itemCount = Number(list.size())
                info.items = nbtItemSummary(list)
            }
            if (nbt.contains('CustomName', 8)) {
                info.customName = String(nbt.getString('CustomName'))
            }
        }
        return info
    }

    function entityTypeInfo(entity) {
        let info = { type: '?', desc: '?' }
        try {
            info.type = String(entity.getType())
        } catch (error) {
            info.type = 'err:' + String(error)
        }
        try {
            info.desc = String(entity.getType().getDescriptionId())
        } catch (error) {
            info.desc = 'err:' + String(error)
        }
        return info
    }

    function isItemEntity(entity) {
        let info = entityTypeInfo(entity)
        if (info.type === 'minecraft:item' || info.type === 'item') {
            return true
        }
        if (info.desc === 'entity.minecraft.item') {
            return true
        }
        try {
            if (String(entity.getClass().getName()).indexOf('ItemEntity') >= 0) {
                return true
            }
        } catch (error) {
            return false
        }
        return false
    }

    function itemDropsNear(x, y, z, radius) {
        let level = serverLevel()
        let drops = []
        let iterator = level.getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            if (!isItemEntity(entity)) {
                continue
            }
            let ex = Number(entity.getX())
            let ey = Number(entity.getY())
            let ez = Number(entity.getZ())
            let dx = ex - x
            let dy = ey - y
            let dz = ez - z
            if (dx * dx + dy * dy + dz * dz > radius * radius) {
                continue
            }
            let info = { x: ex, y: ey, z: ez, item: '?', count: 0 }
            try {
                let stack = entity.getItem()
                info.item = String(stack.id)
                info.count = Number(stack.count)
            } catch (error) {
                info.item = 'err:' + String(error)
            }
            drops.push(info)
        }
        return drops
    }

    function entityDebugNear(x, y, z, radius) {
        let level = serverLevel()
        let out = []
        let iterator = level.getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            let ex = Number(entity.getX())
            let ey = Number(entity.getY())
            let ez = Number(entity.getZ())
            let dx = ex - x
            let dy = ey - y
            let dz = ez - z
            if (dx * dx + dy * dy + dz * dz > radius * radius) {
                continue
            }
            let info = entityTypeInfo(entity)
            info.cls = String(entity.getClass().getName())
            info.id = Number(entity.getId())
            out.push(info)
        }
        return out
    }

    function resourceExists(path, namespace) {
        let manager = mc().getResourceManager()
        let location = new ResourceLocation(namespace == null ? 'mysticartifacts' : namespace, path)
        return Boolean(manager.getResource(location).isPresent())
    }

    function waitUntil(predicate, attempts, intervalMs) {
        return page.waitForTimeout(intervalMs).then(function () {
            if (predicate()) {
                return true
            }
            if (attempts <= 1) {
                return false
            }
            return waitUntil(predicate, attempts - 1, intervalMs)
        })
    }

    function entityDebug(entity) {
        let info = {
            x: Number(entity.getX()),
            y: Number(entity.getY()),
            z: Number(entity.getZ()),
            health: Number(entity.getHealth()),
            onGround: Boolean(entity.onGround()),
            motion: 'n/a',
            nbt: ''
        }
        try {
            let motion = entity.getDeltaMovement()
            info.motion = [Number(motion.x), Number(motion.y), Number(motion.z)]
        } catch (error) {
            info.motion = 'err:' + String(error)
        }
        try {
            info.nbt = String(entity.getPersistentData())
        } catch (error) {
            info.nbt = 'err:' + String(error)
        }
        return info
    }

    function sampleEntity(tag, count, intervalMs) {
        let samples = []
        function step(index) {
            if (index >= count) {
                return page.waitForTimeout(0).then(function () {
                    return samples
                })
            }
            let entity = findEntity(tag)
            if (entity != null) {
                samples.push(entitySnapshot(entity))
            }
            return page.waitForTimeout(intervalMs).then(function () {
                return step(index + 1)
            })
        }
        return step(0)
    }

    function screenshot(name) {
        return page.waitForTimeout(150).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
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

    function spawnPig(tag, x, y, z, noAi) {
        let ai = noAi ? ',NoAI:1b' : ''
        return command(
            'summon minecraft:pig ' + x + ' ' + y + ' ' + z + ' ' +
            '{Silent:1b,PersistenceRequired:1b' + ai + ',Tags:["' + TAG_ALL + '","' + tag + '"]' +
            ',Attributes:[{Name:"minecraft:generic.max_health",Base:100.0d},' +
            '{Name:"minecraft:generic.movement_speed",Base:0.0d}],Health:100.0f}',
            500
        )
    }

    function closeInventoryIfOpen() {
        return page.gui().snapshot().then(function (gui) {
            let type = String(gui.get('type'))
            if (type === 'InventoryScreen' || type === '') {
                return null
            }
            return page.input().press('inventory').then(function () {
                return page.waitForTimeout(300)
            })
        })
    }

    function verifyAssets() {
        stage = 'verify-assets'
        let assets = {}
        let required = [
            { ns: 'rainbow', path: 'textures/item/fiendish_soda.png' },
            { ns: 'rainbow', path: 'textures/mob_effect/fiendish.png' },
            { ns: 'rainbow', path: 'models/item/fiendish_soda.json' },
            { ns: 'mysticartifacts', path: 'textures/item/heavy_axe.png' },
            { ns: 'mysticartifacts', path: 'textures/item/dream_catcher.png' },
            { ns: 'mysticartifacts', path: 'textures/item/dream_catcher_full.png' },
            { ns: 'mysticartifacts', path: 'textures/item/spear.png' },
            { ns: 'mysticartifacts', path: 'textures/item/spear_in_hand.png' },
            { ns: 'mysticartifacts', path: 'models/item/heavy_axe.json' },
            { ns: 'mysticartifacts', path: 'models/item/dream_catcher.json' },
            { ns: 'mysticartifacts', path: 'models/item/dream_catcher_full.json' },
            { ns: 'mysticartifacts', path: 'sounds/katana_slash.ogg' }
        ]
        let missing = []
        for (let index = 0; index < required.length; index++) {
            let entry = required[index]
            let key = entry.ns + ':' + entry.path
            let exists = resourceExists(entry.path, entry.ns)
            assets[key] = exists
            if (!exists) {
                missing.push(key)
            }
        }
        results.assets = assets
        record('assets-resources', JSON.stringify(assets))
        check(missing.length === 0, 'missing resources: ' + missing.join(', '))
        let soundInfo = { event: false, available: false, location: null, loaded: false, error: null }
        try {
            let soundId = new ResourceLocation('mysticartifacts', 'entity.katana_slash')
            let weighed = mc().getSoundManager().getSoundEvent(soundId)
            soundInfo.event = weighed != null
            soundInfo.available = Boolean(mc().getSoundManager().getAvailableSounds().contains(soundId))
            if (weighed != null) {
                let sound = weighed.getSound(mc().level.random)
                soundInfo.location = sound == null ? null : String(sound.getLocation())
            }
            soundInfo.loaded = soundInfo.location === 'mysticartifacts:katana_slash'
        } catch (error) {
            soundInfo.error = String(error)
        }
        results.sound = soundInfo
        record('assets-sound', JSON.stringify(soundInfo))
        check(soundInfo.event, 'katana_slash sound event not registered on client: ' + soundInfo.error)
        check(soundInfo.loaded, 'katana_slash sound event does not resolve to mysticartifacts:katana_slash: ' + JSON.stringify(soundInfo))
    }

    function runSodaTest() {
        stage = 'soda-food-baseline'
        let foodBefore = 0
        let baseDamage = 0
        let sodaDamage = 0
        let followupDamage = 0
        return command('effect give @s minecraft:saturation 1 20 true', 450)
            .then(function () {
                return command('effect clear @s', 250)
            }).then(function () {
                foodBefore = Number(serverPlayer().getFoodData().getFoodLevel())
                check(foodBefore === 20, 'saturation setup failed, foodLevel=' + foodBefore)
                return spawnPig(TAG_BASE, 0.5, 150, 2.5, true)
            }).then(function () {
                return page.inventory().selectHotbar(5)
            }).then(function () {
                return page.waitForTimeout(1200)
            }).then(function () {
                let pig = findEntity(TAG_BASE)
                check(pig != null, 'baseline pig missing')
                let pid = pig.getId()
                let before = entitySnapshot(pig)
                return page.entity().attack(pid).then(function () {
                    return page.waitForTimeout(400)
                }).then(function () {
                    let after = findEntity(TAG_BASE)
                    check(after != null, 'baseline pig missing after hit')
                    baseDamage = before.health - Number(after.getHealth())
                    record('soda-baseline-hand-damage', baseDamage.toFixed(3))
                    check(baseDamage > 0.2 && baseDamage < 20.0,
                        'unexpected baseline hand damage: ' + baseDamage)
                    return command('kill @e[type=minecraft:pig,tag=' + TAG_BASE + ']', 250)
                })
            }).then(function () {
                stage = 'soda-drink'
                return page.inventory().selectHotbar(0)
            }).then(function () {
                return page.waitForTimeout(250)
            }).then(function () {
                return page.input().hold('use', 1900)
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                let player = serverPlayer()
                let effect = effectInfo(player, FIENDISH_ID)
                let foodAfter = Number(player.getFoodData().getFoodLevel())
                let slot0 = slotStack(0)
                results.sodaDrink = {
                    effect: effect,
                    foodBefore: foodBefore,
                    foodAfter: foodAfter,
                    slot0: slot0
                }
                record('soda-drink', JSON.stringify(results.sodaDrink))
                check(slot0 == null, 'soda was not consumed: ' + JSON.stringify(slot0))
                check(effect != null, 'fiendish effect missing after drinking')
                check(effect.amplifier === 0, 'fiendish effect amplifier should be 0: ' + effect.amplifier)
                check(effect.duration > 200 && effect.duration <= 300,
                    'fiendish duration outside 200..300 ticks: ' + effect.duration)
                check(foodAfter === foodBefore - 1,
                    'food level should drop by 1: before=' + foodBefore + ' after=' + foodAfter)
            }).then(function () {
                stage = 'soda-effect-icon-screenshot'
                return page.input().press('inventory')
            }).then(function () {
                return page.gui().waitFor('InventoryScreen', 5000)
            }).then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                return screenshot('soda-effect-icon')
            }).then(function () {
                return page.input().press('inventory')
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                stage = 'soda-empowered-hit'
                return spawnPig(TAG_SODA, 0.5, 150, 2.5, true)
            }).then(function () {
                return page.inventory().selectHotbar(5)
            }).then(function () {
                let pig = findEntity(TAG_SODA)
                check(pig != null, 'soda target pig missing')
                let pid = pig.getId()
                let before = entitySnapshot(pig)
                return page.entity().attack(pid).then(function () {
                    return page.waitForTimeout(400)
                }).then(function () {
                    let after = findEntity(TAG_SODA)
                    check(after != null, 'soda target pig missing after hit')
                    sodaDamage = before.health - Number(after.getHealth())
                    let effect = effectInfo(serverPlayer(), FIENDISH_ID)
                    results.sodaHit = {
                        damage: sodaDamage,
                        baseDamage: baseDamage,
                        ratio: sodaDamage / baseDamage,
                        effectAfterHit: effect
                    }
                    record('soda-empowered-hit', JSON.stringify(results.sodaHit))
                    check(effect == null, 'fiendish effect should be consumed by the hit')
                    let ratio = sodaDamage / baseDamage
                    check(ratio > 1.6 && ratio < 2.0,
                        'empowered hit ratio outside 1.6..2.0: ' + ratio)
                    stage = 'soda-followup-hit'
                    return page.waitForTimeout(1300)
                }).then(function () {
                    let before2 = entitySnapshot(findEntity(TAG_SODA))
                    return page.entity().attack(pid).then(function () {
                        return page.waitForTimeout(400)
                    }).then(function () {
                        let after2 = findEntity(TAG_SODA)
                        check(after2 != null, 'soda target pig missing after followup hit')
                        followupDamage = before2.health - Number(after2.getHealth())
                        results.sodaFollowup = {
                            damage: followupDamage,
                            baseDamage: baseDamage,
                            ratio: followupDamage / baseDamage
                        }
                        record('soda-followup-hit', JSON.stringify(results.sodaFollowup))
                        let ratio2 = followupDamage / baseDamage
                        check(ratio2 > 0.85 && ratio2 < 1.15,
                            'followup hit should return to baseline: ' + ratio2)
                        return command('kill @e[type=minecraft:pig,tag=' + TAG_SODA + ']', 250)
                    })
                })
            })
    }

    function runHeavyAxeTest() {
        stage = 'heavy-axe-prepare'
        let start = null
        let pid = 0
        let beforeDamage = -1
        return spawnPig(TAG_AXE, 0.5, 150, 2.5, false)
            .then(function () {
                return page.inventory().selectHotbar(1)
            }).then(function () {
                return page.waitForTimeout(3200)
            }).then(function () {
                let pig = findEntity(TAG_AXE)
                check(pig != null, 'axe target pig missing')
                pid = pig.getId()
                start = entitySnapshot(pig)
                beforeDamage = heldDamageValue()
                record('heavy-axe-ready', JSON.stringify({
                    pig: start,
                    held: heldItemId(),
                    attackStrength: attackStrengthScale(),
                    axeDamageBefore: beforeDamage
                }))
                return page.entity().attack(pid)
            }).then(function (attackResult) {
                record('heavy-axe-attack-result', 'attacked=' + String(attackResult.get('attacked')) +
                    ', id=' + String(attackResult.get('id')))
                return sampleEntity(TAG_AXE, 22, 50)
            }).then(function (samples) {
                check(samples.length >= 10, 'too few launch samples: ' + samples.length)
                let maxY = -1e9
                let maxDz = -1e9
                let maxDist = 0
                let maxHealthDrop = 0
                for (let index = 0; index < samples.length; index++) {
                    let sample = samples[index]
                    let dz = sample.z - start.z
                    let dx = sample.x - start.x
                    let dist = Math.sqrt(dx * dx + dz * dz)
                    if (sample.y > maxY) {
                        maxY = sample.y
                    }
                    if (dz > maxDz) {
                        maxDz = dz
                    }
                    if (dist > maxDist) {
                        maxDist = dist
                    }
                    if (start.health - sample.health > maxHealthDrop) {
                        maxHealthDrop = start.health - sample.health
                    }
                }
                results.heavyAxeLaunch = {
                    startY: start.y,
                    startZ: start.z,
                    maxY: maxY,
                    rise: maxY - start.y,
                    maxDz: maxDz,
                    maxHorizontal: maxDist,
                    maxHealthDrop: maxHealthDrop,
                    attackStrength: attackStrengthScale(),
                    axeDamageBefore: beforeDamage,
                    axeDamageAfter: heldDamageValue(),
                    sampleCount: samples.length
                }
                record('heavy-axe-launch', JSON.stringify(results.heavyAxeLaunch))
                check(maxHealthDrop >= 25.0 && maxHealthDrop <= 29.0,
                    'heavy axe hit + fixed +10 fall distance should deal ~27 total (9 hit + 18 fall): ' + maxHealthDrop)
                check(maxY - start.y > 0.7,
                    'target was not lifted upward: rise=' + (maxY - start.y))
                check(maxDz > 1.0, 'target was not launched away from attacker: dz=' + maxDz)
                check(maxDist > 1.0, 'target moved too little: ' + maxDist)
                return command('kill @e[type=minecraft:pig,tag=' + TAG_AXE + ']', 250)
            })
    }

    function readHealth(tag) {
        let entity = findEntity(tag)
        if (entity == null) {
            return null
        }
        return entitySnapshot(entity)
    }

    function runFallDamageTest() {
        stage = 'fall-baseline'
        let baselineFall = 0
        let ampFall = 0
        let ampHitDamage = 0
        return spawnPig(TAG_FALL_BASE, 4.5, 150, 4.5, false)
            .then(function () {
                return page.waitForTimeout(300)
            }).then(function () {
                let before = readHealth(TAG_FALL_BASE)
                check(before != null && Math.abs(before.health - 100.0) < 0.01,
                    'fall baseline pig health setup unexpected: ' + JSON.stringify(before))
                return command('tp @e[tag=' + TAG_FALL_BASE + ',limit=1] 4.5 160 4.5', 200)
            }).then(function () {
                return waitUntil(function () {
                    let entity = findEntity(TAG_FALL_BASE)
                    return entity != null && Number(entity.getHealth()) < 99.9
                }, 45, 100)
            }).then(function (landed) {
                let after = readHealth(TAG_FALL_BASE)
                check(after != null, 'baseline pig disappeared')
                baselineFall = 100.0 - after.health
                results.fallBaseline = {
                    landed: Boolean(landed),
                    health: after.health,
                    fallDamage: baselineFall,
                    y: after.y
                }
                record('fall-baseline', JSON.stringify(results.fallBaseline))
                check(landed === true, 'baseline pig did not land within timeout')
                check(baselineFall > 4.5 && baselineFall < 9.5,
                    'baseline 10-block fall damage unexpected: ' + baselineFall)
                return command('kill @e[type=minecraft:pig,tag=' + TAG_FALL_BASE + ']', 250)
            }).then(function () {
                stage = 'fall-amplified-prepare'
                return spawnPig(TAG_FALL_AMP, 0.5, 150, 2.5, false)
            }).then(function () {
                return page.inventory().selectHotbar(1)
            }).then(function () {
                return page.waitForTimeout(3200)
            }).then(function () {
                let pig = findEntity(TAG_FALL_AMP)
                check(pig != null, 'fall amp pig missing')
                return page.entity().attack(pig.getId())
            }).then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                let pig = findEntity(TAG_FALL_AMP)
                check(pig != null, 'fall amp pig missing after hit')
                ampHitDamage = 100.0 - Number(pig.getHealth())
                check(ampHitDamage > 0.2, 'fall amp pig was not hit: ' + ampHitDamage)
                return command('tp @e[tag=' + TAG_FALL_AMP + ',limit=1] 4.5 160 4.5', 150)
            }).then(function () {
                return waitUntil(function () {
                    let entity = findEntity(TAG_FALL_AMP)
                    return entity != null
                        && Number(entity.getHealth()) < 100.0 - ampHitDamage - 0.1
                }, 50, 100)
            }).then(function (landed) {
                let after = readHealth(TAG_FALL_AMP)
                check(after != null, 'fall amp pig disappeared')
                ampFall = (100.0 - ampHitDamage) - after.health
                results.fallAmplified = {
                    landed: Boolean(landed),
                    hitDamage: ampHitDamage,
                    health: after.health,
                    fallDamage: ampFall,
                    baselineFallDamage: baselineFall,
                    ratio: ampFall / baselineFall,
                    y: after.y
                }
                record('fall-amplified', JSON.stringify(results.fallAmplified))
                check(landed === true, 'amplified pig did not land within timeout')
                check(ampFall >= 24.0 && ampFall <= 28.0,
                    'amplified fall damage should be ~26 (10-block fall + fixed 10 distance, x1.5): ' + ampFall)
                check(ampFall > baselineFall * 3.0,
                    'amplified fall damage not clearly higher than baseline: ' +
                    ampFall + ' vs ' + baselineFall)
                return command('kill @e[type=minecraft:pig,tag=' + TAG_FALL_AMP + ']', 250)
            })
    }

    function runHeavyAxeBlockedFallTest() {
        stage = 'heavy-axe-blocked-ceiling'
        let pid = 0
        let start = null
        return command('setblock 0 151 2 minecraft:stone replace', 200)
            .then(function () {
                return spawnPig(TAG_BLOCKED, 0.5, 150, 2.5, false)
            }).then(function () {
                return page.inventory().selectHotbar(1)
            }).then(function () {
                return page.waitForTimeout(3200)
            }).then(function () {
                let pig = findEntity(TAG_BLOCKED)
                check(pig != null, 'blocked pig missing')
                pid = pig.getId()
                start = entitySnapshot(pig)
                return page.entity().attack(pid)
            }).then(function () {
                return sampleEntity(TAG_BLOCKED, 22, 50)
            }).then(function (samples) {
                check(samples.length >= 10, 'too few blocked-fall samples: ' + samples.length)
                let maxHealthDrop = 0
                for (let index = 0; index < samples.length; index++) {
                    let drop = start.health - samples[index].health
                    if (drop > maxHealthDrop) {
                        maxHealthDrop = drop
                    }
                }
                results.heavyAxeBlockedFall = {
                    startY: start.y,
                    startHealth: start.health,
                    maxHealthDrop: maxHealthDrop,
                    sampleCount: samples.length
                }
                record('heavy-axe-blocked-fall', JSON.stringify(results.heavyAxeBlockedFall))
                check(maxHealthDrop >= 18.5 && maxHealthDrop <= 22.0,
                    'blocked launch should still add fixed +10 fall distance (expected ~20 = 9 hit + 11 fall): ' + maxHealthDrop)
                return command('kill @e[type=minecraft:pig,tag=' + TAG_BLOCKED + ']', 250)
            }).then(function () {
                return command('setblock 0 151 2 minecraft:air replace', 200)
            })
    }

    function runDreamCatcherTest() {
        stage = 'dreamcatcher-prepare'
        let captured = null
        let placed = null
        let bedrock = null
        return command('tp @s -2.5 150 0.5 0 20', 300)
            .then(function () {
                return command('setblock -2 150 2 minecraft:air destroy', 200)
            }).then(function () {
                return command(
                    'setblock -2 150 2 minecraft:chest{CustomName:\'"MA Probe Chest"\',' +
                    'Items:[{Slot:0b,id:"minecraft:diamond",Count:7b},' +
                    '{Slot:1b,id:"minecraft:emerald",Count:3b}]} destroy',
                    350
                )
            }).then(function () {
                let before = blockInfo(-2, 150, 2)
                results.dreamCatcherBefore = before
                record('dreamcatcher-chest-baseline', JSON.stringify(before))
                check(before.block === 'minecraft:chest', 'chest was not placed: ' + JSON.stringify(before))
                check(before.items === 'minecraft:diamondx7,minecraft:emeraldx3',
                    'chest items unexpected: ' + before.items)
                check(before.customName.indexOf('MA Probe Chest') >= 0,
                    'chest custom name missing: ' + before.customName)
                return command('kill @e[type=minecraft:item]', 250)
            }).then(function () {
                return page.inventory().selectHotbar(2)
            }).then(function () {
                return page.waitForTimeout(250)
            }).then(function () {
                stage = 'dreamcatcher-capture'
                let dropsBefore = itemDropsNear(-2, 150, 2, 6)
                check(dropsBefore.length === 0,
                    'stale item drops before capture: ' + JSON.stringify(dropsBefore))
                return page.block().interact({ x: -2, y: 150, z: 2 }, 'north')
            }).then(function () {
                return page.waitForTimeout(700)
            }).then(function () {
                let dropsAfterCapture = itemDropsNear(-2, 150, 2, 6)
                results.dreamCatcherCaptureDrops = dropsAfterCapture
                record('dreamcatcher-capture-drops', JSON.stringify(dropsAfterCapture))
                check(dropsAfterCapture.length === 0,
                    'capturing container spawned item drops: ' + JSON.stringify(dropsAfterCapture))
                let after = blockInfo(-2, 150, 2)
                let held = heldItemId()
                let tag = capturedTag()
                check(after.block === 'minecraft:air',
                    'chest still present after capture: ' + JSON.stringify(after))
                check(held === 'mysticartifacts:dream_catcher',
                    'held item changed unexpectedly: ' + held)
                check(tag != null, 'held dream catcher has no CapturedBlock tag')
                let state = tag.getCompound('State')
                let blockEntity = tag.getCompound('BlockEntity')
                let summary = {
                    stateName: String(state.getString('Name')),
                    hasBlockEntity: blockEntity.contains('Items', 9),
                    items: ''
                }
                if (summary.hasBlockEntity) {
                    summary.items = nbtItemSummary(blockEntity.getList('Items', 10))
                }
                captured = summary
                results.dreamCatcherCaptured = summary
                record('dreamcatcher-captured', JSON.stringify(summary))
                check(summary.stateName === 'minecraft:chest',
                    'captured state is not chest: ' + summary.stateName)
                check(summary.hasBlockEntity, 'captured block entity items were lost')
                check(summary.items === 'minecraft:diamondx7,minecraft:emeraldx3',
                    'captured items unexpected: ' + summary.items)
                return page.input().press('inventory')
            }).then(function () {
                return page.gui().waitFor('InventoryScreen', 5000)
            }).then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                return screenshot('dreamcatcher-captured-inventory')
            }).then(function () {
                return page.input().press('inventory')
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                stage = 'dreamcatcher-place'
                return page.block().interact({ x: -2, y: 149, z: 3 }, 'up')
            }).then(function () {
                return page.waitForTimeout(500)
            }).then(function () {
                placed = blockInfo(-2, 150, 3)
                let tag = capturedTag()
                results.dreamCatcherPlaced = {
                    block: placed,
                    stillCaptured: tag != null
                }
                record('dreamcatcher-placed', JSON.stringify(results.dreamCatcherPlaced))
                check(placed.block === 'minecraft:chest',
                    'captured chest was not placed: ' + JSON.stringify(placed))
                check(placed.items === 'minecraft:diamondx7,minecraft:emeraldx3',
                    'placed chest items unexpected: ' + placed.items)
                check(placed.customName.indexOf('MA Probe Chest') >= 0,
                    'placed chest custom name missing: ' + placed.customName)
                check(tag == null, 'dream catcher still marked captured after placing')
                let dropsAfterPlace = itemDropsNear(-2, 150, 3, 6)
                results.dreamCatcherPlaceDrops = dropsAfterPlace
                record('dreamcatcher-place-drops', JSON.stringify(dropsAfterPlace))
                check(dropsAfterPlace.length === 0,
                    'placing captured container spawned item drops: ' + JSON.stringify(dropsAfterPlace))
                return screenshot('dreamcatcher-placed')
            }).then(function () {
                stage = 'dreamcatcher-bedrock-negative'
                return command('setblock -3 150 2 minecraft:bedrock destroy', 300)
            }).then(function () {
                return page.block().interact({ x: -3, y: 150, z: 2 }, 'north')
            }).then(function () {
                return page.waitForTimeout(500)
            }).then(function () {
                bedrock = blockInfo(-3, 150, 2)
                let tag = capturedTag()
                results.dreamCatcherBedrock = {
                    block: bedrock.block,
                    stillCaptured: tag != null
                }
                record('dreamcatcher-bedrock-rejected', JSON.stringify(results.dreamCatcherBedrock))
                check(bedrock.block === 'minecraft:bedrock',
                    'bedrock should not be capturable: ' + bedrock.block)
                check(tag == null, 'bedrock capture should leave dream catcher empty')
                return command('setblock -3 150 2 minecraft:air destroy', 200)
            })
    }

    function runContainerSweep() {
        stage = 'container-sweep'
        let itemNbt = '{Items:[{Slot:0b,id:"minecraft:diamond",Count:3b}]}'
        let cases = [
            { label: 'chest', block: 'minecraft:chest', nbt: itemNbt },
            { label: 'barrel', block: 'minecraft:barrel', nbt: itemNbt },
            { label: 'hopper', block: 'minecraft:hopper', nbt: itemNbt },
            { label: 'dispenser', block: 'minecraft:dispenser', nbt: itemNbt },
            { label: 'furnace', block: 'minecraft:furnace', nbt: itemNbt },
            { label: 'brewing_stand', block: 'minecraft:brewing_stand', nbt: itemNbt },
            { label: 'chiseled_bookshelf', block: 'minecraft:chiseled_bookshelf', nbt: itemNbt },
            { label: 'decorated_pot', block: 'minecraft:decorated_pot', nbt: '{item:{id:"minecraft:diamond",Count:3b}}' },
            { label: 'jukebox', block: 'minecraft:jukebox', nbt: '{RecordItem:{id:"minecraft:music_disc_cat",Count:1b}}' },
            { label: 'lectern', block: 'minecraft:lectern', nbt: '{Book:{id:"minecraft:written_book",Count:1b},Page:0}' },
            { label: 'campfire', block: 'minecraft:campfire', nbt: '{Items:[{Slot:0b,id:"minecraft:porkchop",Count:3b}],CookingTimes:[0,0,0,0],CookingTotalTimes:[0,0,0,0]}' },
            { label: 'lootr_chest', block: 'lootr:lootr_chest', nbt: itemNbt },
            { label: 'lootr_barrel', block: 'lootr:lootr_barrel', nbt: itemNbt },
            { label: 'toolbox', block: 'caverns_and_chasms:toolbox', nbt: itemNbt },
            { label: 'vault', block: 'mti:vault', nbt: '' },
            { label: 'monster_box', block: 'quark:monster_box', nbt: itemNbt }
        ]
        let sweep = {}
        results.containerSweep = sweep

        function runCase(index) {
            if (index >= cases.length) {
                return command('fill -8 150 5 8 150 5 minecraft:air replace', 200)
            }
            let testCase = cases[index]
            let x = -7 + index
            let y = 150
            let z = 5
            let blockCommand = 'setblock ' + x + ' ' + y + ' ' + z + ' ' + testCase.block + testCase.nbt + ' replace'
            let before = null
            return command('fill ' + x + ' ' + y + ' ' + z + ' ' + x + ' ' + y + ' ' + z + ' minecraft:air replace', 120)
                .then(function () {
                    return command('item replace entity @s hotbar.2 with mysticartifacts:dream_catcher 1', 120)
                }).then(function () {
                    return command(blockCommand, 180)
                }).then(function () {
                    before = blockInfo(x, y, z)
                }).then(function () {
                    sweep[testCase.label] = { requested: testCase.block, placed: before.block, dropped: [] }
                    if (String(before.block) === 'minecraft:air') {
                        record('sweep-' + testCase.label, JSON.stringify(sweep[testCase.label]))
                        return command('fill ' + x + ' ' + y + ' ' + z + ' ' + x + ' ' + y + ' ' + z + ' minecraft:air replace', 120)
                    }
                    return command('kill @e[type=minecraft:item]', 150)
                        .then(function () {
                            return command('tp @s ' + (x + 0.5) + ' 150 3.5 0 20', 150)
                        }).then(function () {
                            return page.inventory().selectHotbar(2)
                        }).then(function () {
                            return page.waitForTimeout(150)
                        }).then(function () {
                            return page.block().interact({ x: x, y: y, z: z }, 'north')
                        }).then(function () {
                            return page.waitForTimeout(500)
                        }).then(function () {
                            let drops = itemDropsNear(x, y, z, 3)
                            let tag = capturedTag()
                            let stateName = null
                            if (tag != null) {
                                stateName = String(tag.getCompound('State').getString('Name'))
                            }
                            sweep[testCase.label].capturedState = stateName
                            sweep[testCase.label].dropped = drops
                            sweep[testCase.label].blockAfter = blockInfo(x, y, z).block
                            record('sweep-' + testCase.label, JSON.stringify(sweep[testCase.label]))
                            check(drops.length === 0,
                                'capturing ' + testCase.label + ' dropped items: ' + JSON.stringify(drops))
                            return command('fill ' + x + ' ' + y + ' ' + z + ' ' + x + ' ' + y + ' ' + z + ' minecraft:air replace', 120)
                        }).then(function () {
                            return command('kill @e[type=minecraft:item]', 150)
                        })
                }).then(function () {
                    return runCase(index + 1)
                })
        }

        return command('kill @e[type=minecraft:item]', 200)
            .then(function () {
                return command('summon minecraft:item 8.5 150 8.5 {Item:{id:"minecraft:stone",Count:1b}}', 400)
            }).then(function () {
                let detected = itemDropsNear(8.5, 150, 8.5, 2)
                results.dropDetectorControl = detected
                results.dropDetectorNearby = entityDebugNear(8.5, 150, 8.5, 4)
                record('item-drop-detector-control', JSON.stringify(detected))
                record('item-drop-detector-nearby', JSON.stringify(results.dropDetectorNearby))
                check(detected.length >= 1,
                    'drop detector control failed, nearby=' + JSON.stringify(results.dropDetectorNearby))
                return command('kill @e[type=minecraft:item]', 200)
            }).then(function () {
                return runCase(0)
            })
    }

    function runScenario() {
        stage = 'prepare'
        return command('gamerule sendCommandFeedback true', 150)
            .then(function () {
                return command('gamerule doMobSpawning false', 150)
            }).then(function () {
                return command('gamerule doDaylightCycle false', 150)
            }).then(function () {
                return command('time set day', 150)
            }).then(function () {
                return command('weather clear', 200)
            }).then(function () {
                return command('gamemode survival @s', 200)
            }).then(function () {
                return command('clear @s', 200)
            }).then(function () {
                return command('effect clear @s', 200)
            }).then(function () {
                return command('kill @e[type=minecraft:pig,tag=' + TAG_ALL + ']', 200)
            }).then(function () {
                return command('fill -10 149 -10 14 149 14 minecraft:stone', 400)
            }).then(function () {
                return command('fill -10 150 -10 14 156 14 minecraft:air', 300)
            }).then(function () {
                return command('tp @s 0.5 150 0.5 0 0', 400)
            }).then(function () {
                return command('item replace entity @s hotbar.0 with rainbow:fiendish_soda 1', 200)
            }).then(function () {
                return command('item replace entity @s hotbar.1 with mysticartifacts:heavy_axe 1', 200)
            }).then(function () {
                return command('item replace entity @s hotbar.2 with mysticartifacts:dream_catcher 1', 200)
            }).then(function () {
                return command('item replace entity @s hotbar.3 with mysticartifacts:spear 1', 200)
            }).then(function () {
                return command('item replace entity @s hotbar.4 with minecraft:air 1', 150)
            }).then(function () {
                return command('item replace entity @s hotbar.5 with minecraft:air 1', 150)
            }).then(function () {
                return page.inventory().waitFor('rainbow:fiendish_soda', 5000)
            }).then(function () {
                return page.inventory().waitFor('mysticartifacts:heavy_axe', 5000)
            }).then(function () {
                return page.inventory().waitFor('mysticartifacts:dream_catcher', 5000)
            }).then(function () {
                return page.inventory().waitFor('mysticartifacts:spear', 5000)
            }).then(function () {
                verifyAssets()
                stage = 'screenshot-items'
                return page.inventory().selectHotbar(0)
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                return screenshot('items-soda')
            }).then(function () {
                return page.inventory().selectHotbar(1)
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                return screenshot('items-axe')
            }).then(function () {
                return page.inventory().selectHotbar(2)
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                return screenshot('items-catcher')
            }).then(function () {
                return page.inventory().selectHotbar(3)
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                return screenshot('items-spear')
            }).then(function () {
                return page.input().press('inventory')
            }).then(function () {
                return page.gui().waitFor('InventoryScreen', 5000)
            }).then(function () {
                return page.waitForTimeout(400)
            }).then(function () {
                return screenshot('items-inventory')
            }).then(function () {
                return page.input().press('inventory')
            }).then(function () {
                return page.waitForTimeout(350)
            }).then(function () {
                return runSodaTest()
            }).then(function () {
                return runHeavyAxeTest()
            }).then(function () {
                return runFallDamageTest()
            }).then(function () {
                return runHeavyAxeBlockedFallTest()
            }).then(function () {
                return runDreamCatcherTest()
            }).then(function () {
                return runContainerSweep()
            }).then(function () {
                stage = 'cleanup'
                return command('kill @e[type=minecraft:pig,tag=' + TAG_ALL + ']', 250)
            }).then(function () {
                return closeInventoryIfOpen()
            }).then(function () {
                record('ma-port-summary', JSON.stringify(results))
            })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('ma-port-probe-started', 'PASS', 'isolated MysticArtifacts port probe')
            enterWorld(String(PlaywrightTest.worldName())).then(function () {
                return runScenario()
            }).then(function () {
                return page.waitForTimeout(500)
            }).then(function () {
                PlaywrightTest.finish('PASS', 'MysticArtifacts port probe passed')
            }).catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
