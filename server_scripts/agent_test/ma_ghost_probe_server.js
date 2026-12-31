// 鬼刀剑气实机探针的仅开发测试用服务端命令。
// 由 client_scripts/agent_test/katana_ghost_wave_probe.js 在隔离测试中调用；
// 在服务端原生线程执行实体创建 / 真实发射，避免跨线程脚本上下文问题。
(function () {
    const KatanaSlashEntity = Java.loadClass('com.uniye.mysticartifacts.entity.KatanaSlashEntity')
    const KatanaCircleSlashEntity = Java.loadClass('com.uniye.mysticartifacts.entity.KatanaCircleSlashEntity')
    const MuramasaItem = Java.loadClass('com.uniye.mysticartifacts.item.impl.MuramasaItem')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')

    function createWave(level, player, x, y, z, dx, dy, dz, roll) {
        try {
            let type = ForgeRegistries.ENTITY_TYPES.getValue(new ResourceLocation('mysticartifacts', 'katana_slash'))
            if (type == null) throw new Error('katana_slash entity type missing')
            let wave = type.create(level)
            if (wave == null) throw new Error('type.create returned null')
            wave.setOwner(player)
            wave.setStyle(1)
            wave.setRotationRoll(roll)
            wave.setRotationOffset(0.0)
            wave.setBaseSize(1.0)
            wave.setPos(Number(x), Number(y), Number(z))
            wave.setWaveDirection(Number(dx), Number(dy), Number(dz))
            wave.setDeltaMovement(new Vec3(Number(dx), Number(dy), Number(dz)))
            level.addFreshEntity(wave)
            return wave
        } catch (error) {
            console.error('[mag_probe] createWave failed: ' + error)
            throw error
        }
    }

    ServerEvents.commandRegistry(event => {
        const { commands: Commands, arguments: Arguments } = event
        event.register(Commands.literal('mag_probe')
            .requires(source => source.hasPermission(0))
            .then(Commands.literal('fire').executes(ctx => {
                let player = ctx.source.playerOrException
                MuramasaItem.fireGhostSlash(player)
                return 1
            }))
            .then(Commands.literal('create')
                .then(Commands.argument('count', Arguments.INTEGER.create(event)).executes(ctx => {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let count = Number(Arguments.INTEGER.getResult(ctx, 'count'))
                    for (let i = 0; i < count; i++) {
                        KatanaSlashEntity.createGhostSlash(level, player, player.getMainHandItem())
                    }
                    return 1
                })))
            .then(Commands.literal('spawn')
                .then(Commands.argument('x', Arguments.FLOAT.create(event))
                    .then(Commands.argument('y', Arguments.FLOAT.create(event))
                        .then(Commands.argument('z', Arguments.FLOAT.create(event))
                            .then(Commands.argument('dx', Arguments.FLOAT.create(event))
                                .then(Commands.argument('dy', Arguments.FLOAT.create(event))
                                    .then(Commands.argument('dz', Arguments.FLOAT.create(event))
                                        .then(Commands.argument('roll', Arguments.FLOAT.create(event)).executes(ctx => {
                                            let player = ctx.source.playerOrException
                                            let level = ctx.source.level
                                            createWave(level, player,
                                                Number(Arguments.FLOAT.getResult(ctx, 'x')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'y')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'z')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'dx')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'dy')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'dz')),
                                                Number(Arguments.FLOAT.getResult(ctx, 'roll')))
                                            return 1
                                        })))))))))
            .then(Commands.literal('barrage').executes(ctx => {
                let player = ctx.source.playerOrException
                let level = ctx.source.level
                let rolls = [-30, 24, -12, 35, -35, 8, -22, 16, -5, 28, -18, 4]
                for (let i = 0; i < 12; i++) {
                    let col = i % 4
                    let row = Math.floor(i / 4)
                    createWave(level, player,
                        0.5 + (col - 1.5) * 1.6,
                        151.1 + row * 0.55,
                        2.5 + row * 1.4 + (col % 2) * 0.5,
                        0.0, 0.0, 1.0, rolls[i])
                }
                return 1
            }))
            .then(Commands.literal('dash').executes(ctx => {
                let player = ctx.source.playerOrException
                let level = ctx.source.level
                KatanaSlashEntity.createDash(level, player, player.getMainHandItem(),
                    player.getLookAngle().scale(2.0), true)
                return 1
            }))
            .then(Commands.literal('circle').executes(ctx => {
                let player = ctx.source.playerOrException
                let level = ctx.source.level
                KatanaCircleSlashEntity.create(level, player, player.getMainHandItem())
                return 1
            }))
            .then(Commands.literal('grid')
                .then(Commands.argument('count', Arguments.INTEGER.create(event)).executes(ctx => {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let count = Number(Arguments.INTEGER.getResult(ctx, 'count'))
                    for (let i = 0; i < count; i++) {
                        let col = i % 10
                        let row = Math.floor(i / 10)
                        createWave(level, player,
                            0.5 + (col - 4.5) * 3.6,
                            160.0 + (row % 2) * 2.0,
                            -4.0 + row * 2.2,
                            0.0, 0.0, 1.0,
                            (i % 7) * 9.0 - 27.0)
                    }
                    return 1
                })))
        )
    })
})()
