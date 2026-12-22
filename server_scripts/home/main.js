// priority: 0
// /home：返回个人重生点；未设置或重生点失效时回主世界世界出生点。
const HOME_BACKROOM_DIMENSION = 'backroomroguelike:backroom'

// 使用原版重生落点计算，避免把玩家传进床或重生锚方块内部；保留重生锚充能。
function homeFindStandPosition(level, pos, angle, forced) {
    try {
        let optional = HomePlayerClass.findRespawnPositionAndUseSpawnBlock(level, pos, angle, forced, true)
        if (optional != null && optional.isPresent()) return optional.get()
    } catch (e) {
        console.log('[home] 计算重生落点失败，改用方块中心: ' + e)
    }
    return null
}

// 解析 /home 的目标维度、落点与朝向。
function homeResolveDestination(player) {
    let server = player.getServer()
    let respawnPos = player.getRespawnPosition()
    if (respawnPos != null) {
        // KubeJS 同时提供 getLevel(ResourceKey) 与 getLevel(ResourceLocation)，
        // 直接传 ResourceKey 在 Rhino 中会报重载歧义，这里显式取 location。
        let respawnLevel = server.getLevel(player.getRespawnDimension().location())
        if (respawnLevel != null) {
            let respawnAngle = player.getRespawnAngle()
            let respawnVector = homeFindStandPosition(respawnLevel, respawnPos, respawnAngle, player.isRespawnForced())
            if (respawnVector != null) {
                return {
                    level: respawnLevel,
                    x: Number(respawnVector.x()),
                    y: Number(respawnVector.y()),
                    z: Number(respawnVector.z()),
                    yaw: respawnAngle
                }
            }
        }
    }

    let overworld = server.overworld()
    let sharedPos = overworld.getSharedSpawnPos()
    let sharedAngle = overworld.getSharedSpawnAngle()
    let sharedVector = homeFindStandPosition(overworld, sharedPos, sharedAngle, true)
    if (sharedVector != null) {
        return {
            level: overworld,
            x: Number(sharedVector.x()),
            y: Number(sharedVector.y()),
            z: Number(sharedVector.z()),
            yaw: sharedAngle
        }
    }

    return {
        level: overworld,
        x: Number(sharedPos.getX()) + 0.5,
        y: Number(sharedPos.getY()) + 0.1,
        z: Number(sharedPos.getZ()) + 0.5,
        yaw: sharedAngle
    }
}

ServerEvents.commandRegistry(event => {
    let { commands: Commands } = event

    event.register(
        Commands.literal('home')
            .requires(src => src.hasPermission(0))
            .executes(ctx => {
                try {
                    let player = ctx.source.player
                    if (player == null) return 0

                    // 后室封锁：与 /back、/tpa 一致，禁止用 /home 绕过撤离流程。
                    if (String(player.getLevel().dimension) === HOME_BACKROOM_DIMENSION) {
                        player.tell('§c神秘力量阻止了你的传送')
                        return 0
                    }

                    let destination = homeResolveDestination(player)
                    if (String(destination.level.dimension) === HOME_BACKROOM_DIMENSION) {
                        player.tell('§c神秘力量阻止了你的传送')
                        return 0
                    }

                    player.teleportTo(
                        String(destination.level.dimension),
                        destination.x,
                        destination.y,
                        destination.z,
                        destination.yaw,
                        0.0
                    )
                    player.tell('§a已返回你的出生点')
                    return 1
                } catch (e) {
                    console.log('[home] /home 执行出错: ' + e)
                    return 0
                }
            })
    )
})
