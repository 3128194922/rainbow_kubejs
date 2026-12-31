// 旗枪视觉/攻击表现实机探针的仅开发测试用服务端命令。
// 由 client_scripts/agent_test/flag_spear_probe.js 在隔离测试中调用。
(function () {
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
    const LivingEntity = Java.loadClass('net.minecraft.world.entity.LivingEntity')
    const FlagSpearEntity = Java.loadClass('com.uniye.mysticartifacts.entity.FlagSpearEntity')

    function spawnSpear(level, player, x, y, z, dy) {
        let type = ForgeRegistries.ENTITY_TYPES.getValue(new ResourceLocation('mysticartifacts', 'flag_spear'))
        if (type == null) throw new Error('flag_spear entity type missing')
        let spear = type.create(level)
        if (spear == null) throw new Error('flag_spear create returned null')
        spear.setOwner(player)
        spear.setPos(Number(x), Number(y), Number(z))
        spear.setDeltaMovement(new Vec3(0.0, Number(dy), 0.0))
        level.addFreshEntity(spear)
        return spear
    }

    function failMessage(ctx, error) {
        try {
            ctx.source.player.tell('fs_probe_error: ' + error)
        } catch (ignored) {
        }
        console.error('[fs_probe] ' + error)
        try {
            if (error != null && error.stack != null) console.error('[fs_probe] stack: ' + error.stack)
        } catch (ignored) {
        }
        return 0
    }

    ServerEvents.commandRegistry(event => {
        const { commands: Commands, arguments: Arguments } = event
        event.register(Commands.literal('fs_probe')
            .requires(source => source.hasPermission(0))
            .then(Commands.literal('plant')
                .then(Commands.argument('count', Arguments.INTEGER.create(event)).executes(ctx => {
                    try {
                        let player = ctx.source.playerOrException
                        let level = ctx.source.level
                        let n = Number(Arguments.INTEGER.getResult(ctx, 'count'))
                        let look = player.getLookAngle()
                        let fx = look.x
                        let fz = look.z
                        let flat = Math.sqrt(fx * fx + fz * fz)
                        if (flat < 0.0001) { fx = 0.0; fz = 1.0 } else { fx = fx / flat; fz = fz / flat }
                        let rx = -fz
                        let rz = fx
                        let made = 0
                        for (let i = 0; i < n; i++) {
                            let offset = (i - (n - 1) / 2.0) * 2.1
                            spawnSpear(level, player,
                                player.getX() + fx * 4.0 + rx * offset,
                                player.getY() + 1.3,
                                player.getZ() + fz * 4.0 + rz * offset,
                                -1.4)
                            made++
                        }
                        player.tell('fs_probe_planted: ' + made)
                        return made
                    } catch (error) {
                        return failMessage(ctx, error)
                    }
                })))
            .then(Commands.literal('swing').executes(ctx => {
                try {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let box = player.getBoundingBox().inflate(40.0)
                    let list = level.getEntitiesOfClass(LivingEntity, box)
                    let found = 0
                    let target = null
                    for (let i = 0; i < list.size(); i++) {
                        let e = list.get(i)
                        if (e !== player && e.isAlive()) {
                            found++
                            if (target == null) target = e
                        }
                    }
                    if (target == null) {
                        player.tell('fs_probe_swing_notarget: ' + found)
                        return 0
                    }
                    player.attack(target)
                    return 1
                } catch (error) {
                    return failMessage(ctx, error)
                }
            }))
            .then(Commands.literal('clear').executes(ctx => {
                try {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let list = level.getEntitiesOfClass(FlagSpearEntity, player.getBoundingBox().inflate(120.0))
                    let n = list.size()
                    for (let i = 0; i < n; i++) {
                        list.get(i).discard()
                    }
                    player.tell('fs_probe_cleared: ' + n)
                    return n
                } catch (error) {
                    return failMessage(ctx, error)
                }
            }))
        )
    })
})()
