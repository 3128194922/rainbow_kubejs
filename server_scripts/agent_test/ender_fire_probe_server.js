// 末影火 / 虚空火（resonantend:void_flame）/ 燃烧火（wildscapes:incendiary_fire）冲突隔离实机探针（服务端部分）。
// 仅由 client_scripts/agent_test/ender_fire_probe.js 在隔离测试中通过 /enderfire 命令调用；不参与正常玩法。
(function () {
    const BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
    const Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
    const InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
    const MoreFireRuntime = Java.loadClass('com.morefire.MoreFireRuntime')
    const MoreFireRegistry = Java.loadClass('com.morefire.MoreFireRegistry')
    const IncendiaryFireBlock = Java.loadClass('com.wildscapes.block.IncendiaryFireBlock')
    const VoidFlameBlock = Java.loadClass('com.ratrod.resonantend.common.block.VoidFlameBlock')
    const FakePlayerFactory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')

    // 控制台/RCON 执行时回退到该维度的 FakePlayer，便于服务端无客户端联调。
    function sourcePlayer(ctx) {
        let p = ctx.source.player
        if (p != null) return p
        return FakePlayerFactory.getMinecraft(ctx.source.level)
    }

    function log(msg) {
        console.log('[enderfire-probe] ' + String(msg))
    }

    // 兼容 KubeJS/Rhino 对不同名称（Mojmap/SRG）的解析：按候选名依次尝试调用。
    function callMethod(obj, names, args) {
        let firstErr = null
        for (let i = 0; i < names.length; i++) {
            try {
                let fn = obj[names[i]]
                if (fn == null) continue
                return fn.apply(obj, args)
            } catch (e) {
                if (firstErr == null) firstErr = e
            }
        }
        if (firstErr != null) throw firstErr
        throw new Error('callMethod: no method ' + names.join('/'))
    }

    function intProp(obj, mojmap, srg) {
        return Number(callMethod(obj, [mojmap, srg], []))
    }

    function posText(pos) {
        return intProp(pos, 'getX', 'm_123341_') + ',' + intProp(pos, 'getY', 'm_123342_') + ',' + intProp(pos, 'getZ', 'm_123343_')
    }

    function typeName(hit) {
        try {
            return String(callMethod(hit, ['getType', 'm_6662_'], []))
        } catch (e) {
            return 'ERR:' + e
        }
    }

    function hitBlockPos(hit) {
        return callMethod(hit, ['getBlockPos', 'm_82425_'], [])
    }

    function hitDirection(hit) {
        return callMethod(hit, ['getDirection', 'm_82434_'], [])
    }

    function movePlayer(player, level, x, y, z, yaw, pitch) {
        player.teleportTo(String(level.dimension), x, y, z, yaw, pitch)
    }

    function pick(player, hitFluids) {
        return callMethod(player, ['pick', 'm_19907_'], [5.0, 0.0, hitFluids])
    }

    function useFlintAndSteel(player, level, hit) {
        let flintItem = ForgeRegistries.ITEMS.getValue(new ResourceLocation('minecraft', 'flint_and_steel'))
        let stack = new ItemStack(flintItem)
        // UseOnContext 从玩家主手读取物品，必须先把打火石放进主手
        callMethod(player, ['setItemInHand', 'm_21008_'], [InteractionHand.MAIN_HAND, stack])
        return callMethod(player.gameMode, ['useItemOn', 'm_7179_'], [player, level, stack, InteractionHand.MAIN_HAND, hit])
    }

    function logPlayerPose(player, label) {
        let out = ''
        try { out += ' x=' + Number(callMethod(player, ['getX', 'm_20185_'], [])) } catch (e) { out += ' xErr' }
        try { out += ' y=' + Number(callMethod(player, ['getY', 'm_20186_'], [])) } catch (e) { out += ' yErr' }
        try { out += ' z=' + Number(callMethod(player, ['getZ', 'm_20189_'], [])) } catch (e) { out += ' zErr' }
        try { out += ' yaw=' + Number(player.yaw) } catch (e) { out += ' yawErr' }
        try { out += ' pitch=' + Number(player.pitch) } catch (e) { out += ' pitchErr' }
        try { out += ' eyeH=' + Number(callMethod(player, ['getEyeHeight', 'm_20192_'], [])) } catch (e) { out += ' eyeHErr' }
        try { out += ' eyeY=' + Number(callMethod(player, ['getEyeY', 'm_20188_'], [])) } catch (e) { out += ' eyeYErr' }
        log('pose ' + label + out)
    }

    function idAt(level, pos) {
        let state = level.getBlockState(pos)
        let key = ForgeRegistries.BLOCKS.getKey(state.getBlock())
        let id = key == null ? 'unknown' : String(key)
        if (id === 'resonantend:void_flame') {
            try {
                id = id + '[liquid=' + String(state.getValue(VoidFlameBlock.LIQUID)) + ']'
            } catch (e) {
                id = id + '[liquidErr:' + e + ']'
            }
        }
        return id
    }

    function blockStateText(level, x, y, z) {
        return idAt(level, new BlockPos(x, y, z))
    }

    function faceVec(faceName) {
        let f = String(faceName)
        if (f === 'up') return [0, 1, 0]
        if (f === 'down') return [0, -1, 0]
        if (f === 'east') return [1, 0, 0]
        if (f === 'west') return [-1, 0, 0]
        if (f === 'south') return [0, 0, 1]
        if (f === 'north') return [0, 0, -1]
        return null
    }

    // 让玩家面向方块 base 的指定面，并执行真实 FlintAndSteel useOn 流程
    // （经过 ServerPlayerGameMode.useItemOn -> PlayerInteractEvent.RightClickBlock -> 物品 useOn -> BaseFireBlock.getState mixin 链）。
    function simulateUse(player, level, bx, by, bz, faceName, rx, ry, rz) {
        let nx = 0
        let ny = 0
        let nz = 0
        let ex = 0
        let ey = 0
        let ez = 0
        let yaw = 0
        let pitch = 0
        if (faceName === 'up') {
            nx = 0; ny = 1; nz = 0
            ex = bx + 0.55; ey = by + 3.05; ez = bz + 0.55
            yaw = 0; pitch = 90
        } else if (faceName === 'down') {
            nx = 0; ny = -1; nz = 0
            ex = bx + 0.55; ey = by - 2.05; ez = bz + 0.55
            yaw = 0; pitch = -90
        } else if (faceName === 'east') {
            nx = 1; ny = 0; nz = 0
            ex = bx + 3.0; ey = by + 0.55; ez = bz + 0.55
            yaw = 90; pitch = 0
        } else if (faceName === 'west') {
            nx = -1; ny = 0; nz = 0
            ex = bx - 2.0; ey = by + 0.55; ez = bz + 0.55
            yaw = -90; pitch = 0
        } else if (faceName === 'south') {
            nx = 0; ny = 0; nz = 1
            ex = bx + 0.55; ey = by + 0.55; ez = bz + 3.0
            yaw = 180; pitch = 0
        } else if (faceName === 'north') {
            nx = 0; ny = 0; nz = -1
            ex = bx + 0.55; ey = by + 0.55; ez = bz - 2.0
            yaw = 0; pitch = 0
        } else {
            log('use ERROR unknown face ' + faceName)
            return 0
        }
        // 玩家站立眼高 1.62（本探针始终让玩家保持站立姿态）
        movePlayer(player, level, ex, ey - 1.62, ez, yaw, pitch)
        let hitTypeText = 'none'
        let hitPosText = 'none'
        let hitDirText = 'none'
        let resultText = 'none'
        try {
            logPlayerPose(player, 'face-' + faceName)
            let hit = pick(player, true)
            hitTypeText = typeName(hit)
            if (hitTypeText === 'BLOCK') {
                hitPosText = posText(hitBlockPos(hit))
                hitDirText = String(hitDirection(hit))
                let result = useFlintAndSteel(player, level, hit)
                resultText = String(result)
            }
        } catch (e) {
            resultText = 'ERROR:' + e
        }
        let flameX = bx + nx
        let flameY = by + ny
        let flameZ = bz + nz
        let flame = blockStateText(level, flameX, flameY, flameZ)
        log('use base=' + bx + ',' + by + ',' + bz + '(' + blockStateText(level, bx, by, bz) + ') face=' + faceName + ' aim=' + hitTypeText +
            ' hit=' + hitPosText + ' dir=' + hitDirText + ' result=' + resultText +
            ' flamePos=' + flameX + ',' + flameY + ',' + flameZ + ' => ' + flame)
        if (rx != null) {
            movePlayer(player, level, rx + 0.5, ry, rz + 0.5, 0, 0)
        }
        return 1
    }

    // 模拟客户端真实的右键使用：客户端准星命中忽略流体 (pick(..., false))，把该命中作为事件 hit 交给 useItemOn。
    function simulateClientClick(player) {
        let level = player.level
        logPlayerPose(player, 'click-pose')
        let hitTypeText = 'none'
        let hitPosText = 'none'
        let hitDirText = 'none'
        let resultText = 'none'
        try {
            let hit = pick(player, false)
            hitTypeText = typeName(hit)
            if (hitTypeText === 'BLOCK') {
                hitPosText = posText(hitBlockPos(hit))
                hitDirText = String(hitDirection(hit))
                let result = useFlintAndSteel(player, level, hit)
                resultText = String(result)
            }
        } catch (e) {
            resultText = 'ERROR:' + e
        }
        let px = Number(callMethod(player, ['getX', 'm_20185_'], []))
        let py = Number(callMethod(player, ['getY', 'm_20186_'], []))
        let pz = Number(callMethod(player, ['getZ', 'm_20189_'], []))
        let eyeCell = blockStateText(level, Math.floor(px), Math.floor(py + 1.62), Math.floor(pz))
        log('click hit=' + hitTypeText + ' at=' + hitPosText + ' dir=' + hitDirText + ' result=' + resultText + ' eyeCell=' + eyeCell)
        return 1
    }

    function spawnBottle(player, level, x, y, z) {
        // 在目标火格上方生成真实燃烧瓶实体，向下落入目标格触发 onHit -> IncendiaryFireBlock.spread
        let type = ForgeRegistries.ENTITY_TYPES.getValue(new ResourceLocation('wildscapes', 'incendiary_bottle'))
        if (type == null) {
            log('bottle ERROR entity type missing')
            return 0
        }
        let bottle = type.create(level)
        bottle.setPos(x + 0.5, y + 0.35, z + 0.5)
        bottle.setDeltaMovement(0, -0.05, 0)
        level.addFreshEntity(bottle)
        log('bottle spawned at ' + x + ',' + y + ',' + z + ' id=' + String(bottle.getId()))
        return 1
    }

    function logDefinitions() {
        let ids = [
            'endergetic:ender_fire',
            'wildscapes:incendiary_fire',
            'minecraft:fire',
            'minecraft:soul_fire',
            'netherexp:ancient_fire',
            'dungeonsdelight:living_fire',
            'caverns_and_chasms:cupric_fire',
            'rainbow:soul_flame',
            'warped_cataclysm:gold_fire',
            'warped_cataclysm:warped_fire'
        ]
        for (let i = 0; i < ids.length; i++) {
            let id = ids[i]
            try {
                let def = MoreFireRegistry.get(new ResourceLocation(id))
                if (def == null) {
                    log('def ' + id + ' = <null>')
                    continue
                }
                log('def ' + id +
                    ' color=' + def.definitionColor() +
                    ' entityColor=' + def.entityFireColor() +
                    ' autoEntityColor=' + def.autoEntityFireColor() +
                    ' damage=' + def.fireDamage() +
                    ' ticks=' + def.defaultFireTicks() +
                    ' blockWater=' + def.blockWaterExtinguish() +
                    ' blockRain=' + def.blockRainExtinguish() +
                    ' entityWater=' + def.entityWaterExtinguish() +
                    ' entityRain=' + def.entityRainExtinguish() +
                    ' damageType=' + String(def.damageTypeId()) +
                    ' attrs=' + def.attributeModifiers().size() +
                    ' dynAttrs=' + def.dynamicAttributeModifiers().size() +
                    ' vanillaAnim=' + def.useVanillaEntityFireAnimation())
            } catch (e) {
                log('def ' + id + ' ERROR ' + e)
            }
        }
    }

    function findTagged(level, tag) {
        let it = level.getAllEntities().iterator()
        while (it.hasNext()) {
            let e = it.next()
            try {
                if (e != null && e.isAlive() && e.getTags().contains(tag)) {
                    return e
                }
            } catch (ignored) {
            }
        }
        return null
    }

    function logZombie(player, label) {
        let level = player.level
        let zombie = findTagged(level, 'ef_zombie')
        if (zombie == null) {
            log('zombie ' + label + ' missing')
            return 0
        }
        let fireId = 'none'
        let fireTicks = -1
        try {
            fireId = String(MoreFireRuntime.currentFire(zombie))
            fireTicks = Number(MoreFireRuntime.fireTime(zombie))
        } catch (e) {
            fireId = 'ERROR:' + e
        }
        log('zombie ' + label +
            ' health=' + Number(zombie.getHealth()) +
            ' fireId=' + fireId +
            ' fireTicks=' + fireTicks +
            ' remaining=' + Number(zombie.getRemainingFireTicks()) +
            ' inWater=' + Boolean(zombie.isInWater()) +
            ' x=' + Number(zombie.getX()) + ' y=' + Number(zombie.getY()) + ' z=' + Number(zombie.getZ()))
        return 1
    }

    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands, arguments: Arguments } = event
        const INT = Arguments.INTEGER
        const STR = Arguments.STRING

        event.register(Commands.literal('enderfire')
            .requires(function (source) { return source.hasPermission(0) })
            // state <x> <y> <z> <label>
            .then(Commands.literal('state')
                .then(Commands.argument('x', INT.create(event))
                    .then(Commands.argument('y', INT.create(event))
                        .then(Commands.argument('z', INT.create(event))
                            .then(Commands.argument('label', STR.create(event))
                                .executes(function (ctx) {
                                    let x = Number(INT.getResult(ctx, 'x'))
                                    let y = Number(INT.getResult(ctx, 'y'))
                                    let z = Number(INT.getResult(ctx, 'z'))
                                    let label = String(STR.getResult(ctx, 'label'))
                                    log('state ' + label + ' ' + x + ',' + y + ',' + z + ' = ' + blockStateText(ctx.source.level, x, y, z))
                                    return 1
                                })))))
            )
            // use <bx> <by> <bz> <face> <rx> <ry> <rz>
            .then(Commands.literal('use')
                .then(Commands.argument('bx', INT.create(event))
                    .then(Commands.argument('by', INT.create(event))
                        .then(Commands.argument('bz', INT.create(event))
                            .then(Commands.argument('face', STR.create(event))
                                .then(Commands.argument('rx', INT.create(event))
                                    .then(Commands.argument('ry', INT.create(event))
                                        .then(Commands.argument('rz', INT.create(event))
                                            .executes(function (ctx) {
                                                let player = sourcePlayer(ctx)
                                                let bx = Number(INT.getResult(ctx, 'bx'))
                                                let by = Number(INT.getResult(ctx, 'by'))
                                                let bz = Number(INT.getResult(ctx, 'bz'))
                                                let face = String(STR.getResult(ctx, 'face'))
                                                let rx = Number(INT.getResult(ctx, 'rx'))
                                                let ry = Number(INT.getResult(ctx, 'ry'))
                                                let rz = Number(INT.getResult(ctx, 'rz'))
                                                try {
                                                    return simulateUse(player, player.level, bx, by, bz, face, rx, ry, rz)
                                                } catch (e) {
                                                    log('use ERROR ' + e)
                                                    return 0
                                                }
                                            }))))))))
            )
            // spread <x> <y> <z>
            .then(Commands.literal('spread')
                .then(Commands.argument('x', INT.create(event))
                    .then(Commands.argument('y', INT.create(event))
                        .then(Commands.argument('z', INT.create(event))
                            .executes(function (ctx) {
                                let x = Number(INT.getResult(ctx, 'x'))
                                let y = Number(INT.getResult(ctx, 'y'))
                                let z = Number(INT.getResult(ctx, 'z'))
                                try {
                                    IncendiaryFireBlock.spread(ctx.source.level, new Vec3(x + 0.5, y + 0.5, z + 0.5))
                                    log('spread center=' + x + ',' + y + ',' + z + ' done')
                                    return 1
                                } catch (e) {
                                    log('spread ERROR ' + e)
                                    return 0
                                }
                            }))))
            )
            // bottle <x> <y> <z>
            .then(Commands.literal('bottle')
                .then(Commands.argument('x', INT.create(event))
                    .then(Commands.argument('y', INT.create(event))
                        .then(Commands.argument('z', INT.create(event))
                            .executes(function (ctx) {
                                let player = sourcePlayer(ctx)
                                let x = Number(INT.getResult(ctx, 'x'))
                                let y = Number(INT.getResult(ctx, 'y'))
                                let z = Number(INT.getResult(ctx, 'z'))
                                return spawnBottle(player, player.level, x, y, z)
                            }))))
            )
            .then(Commands.literal('pose')
                .then(Commands.argument('x', INT.create(event))
                    .then(Commands.argument('y', INT.create(event))
                        .then(Commands.argument('z', INT.create(event))
                            .then(Commands.argument('yaw', INT.create(event))
                                .then(Commands.argument('pitch', INT.create(event))
                                    .executes(function (ctx) {
                                        let player = sourcePlayer(ctx)
                                        let x = Number(INT.getResult(ctx, 'x'))
                                        let y = Number(INT.getResult(ctx, 'y'))
                                        let z = Number(INT.getResult(ctx, 'z'))
                                        let yaw = Number(INT.getResult(ctx, 'yaw'))
                                        let pitch = Number(INT.getResult(ctx, 'pitch'))
                                        try {
                                            player.teleportTo(String(ctx.source.level.dimension), x + 0.5, y, z + 0.5, yaw, pitch)
                                            log('pose set ' + x + ',' + y + ',' + z + ' rot=' + yaw + ',' + pitch)
                                            return 1
                                        } catch (e) {
                                            log('pose ERROR ' + e)
                                            return 0
                                        }
                                    }))))))
            )
            .then(Commands.literal('clickat')
                .then(Commands.argument('x', INT.create(event))
                    .then(Commands.argument('y', INT.create(event))
                        .then(Commands.argument('z', INT.create(event))
                            .then(Commands.argument('yaw', INT.create(event))
                                .then(Commands.argument('pitch', INT.create(event))
                                    .executes(function (ctx) {
                                        let player = sourcePlayer(ctx)
                                        let level = ctx.source.level
                                        let x = Number(INT.getResult(ctx, 'x'))
                                        let y = Number(INT.getResult(ctx, 'y'))
                                        let z = Number(INT.getResult(ctx, 'z'))
                                        let yaw = Number(INT.getResult(ctx, 'yaw'))
                                        let pitch = Number(INT.getResult(ctx, 'pitch'))
                                        player.teleportTo(String(level.dimension), x + 0.5, y, z + 0.5, yaw, pitch)
                                        try {
                                            callMethod(player, ['absMoveTo', 'm_19890_'], [x + 0.5, y, z + 0.5, yaw, pitch])
                                        } catch (e) {
                                            log('clickat absMoveTo failed ' + e)
                                        }
                                        return simulateClientClick(player)
                                    }))))))
            )
            .then(Commands.literal('click').executes(function (ctx) {
                let player = sourcePlayer(ctx)
                return simulateClientClick(player)
            }))
            .then(Commands.literal('def').executes(function (ctx) {
                logDefinitions()
                return 1
            }))
            .then(Commands.literal('zombieinfo')
                .then(Commands.argument('label', STR.create(event))
                    .executes(function (ctx) {
                        let player = sourcePlayer(ctx)
                        let label = String(STR.getResult(ctx, 'label'))
                        return logZombie(player, label)
                    }))
            )
            .then(Commands.literal('zombieclear').executes(function (ctx) {
                let level = ctx.source.level
                let it = level.getAllEntities().iterator()
                let removed = 0
                while (it.hasNext()) {
                    let e = it.next()
                    try {
                        if (e != null && e.getTags().contains('ef_zombie')) {
                            e.discard()
                            removed++
                        }
                    } catch (ignored) {
                    }
                }
                log('zombieclear removed=' + removed)
                return 1
            }))
            .then(Commands.literal('extinguishplayer').executes(function (ctx) {
                let player = sourcePlayer(ctx)
                try {
                    MoreFireRuntime.extinguish(player)
                    log('extinguishplayer done')
                } catch (e) {
                    log('extinguishplayer ERROR ' + e)
                }
                return 1
            }))
        )
    })
})()
