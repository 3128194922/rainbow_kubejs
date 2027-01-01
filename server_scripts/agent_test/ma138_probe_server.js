// MysticArtifacts 1.1.38 验收探针（服务端）：悬赏目标距离/安全点复核。
// 由 client_scripts/agent_test/ma138_probe.js 调用；结果写入玩家 KubeJS persistentData 并输出日志。
(function () {
    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands } = event
        event.register(Commands.literal('ma138_bounty')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('check').executes(function (ctx) {
                let player = ctx.source.playerOrException
                let level = ctx.source.level
                let cfg = global.RAINBOW_BOUNTY_CONFIG
                let result = { min: cfg.minDistance, max: cfg.maxDistance, targets: [] }
                console.info('MA138_BOUNTY_CFG min=' + cfg.minDistance + ' max=' + cfg.maxDistance)
                for (let i = 0; i < 2; i++) {
                    let target = rainbowBountyFindTarget(level, player, cfg, Math.random)
                    if (target == null) {
                        result.targets.push(null)
                        console.info('MA138_BOUNTY_TARGET null')
                        continue
                    }
                    let distance = rainbowBountyDistance(player, target)
                    let safe = rainbowBountyCanStand(level, target.x, target.y, target.z)
                    let entry = {
                        x: target.x, y: target.y, z: target.z, dimension: target.dimension,
                        distance: Math.round(distance * 10) / 10, safe: Boolean(safe)
                    }
                    result.targets.push(entry)
                    console.info('MA138_BOUNTY_TARGET ' + JSON.stringify(entry))
                }
                player.persistentData.putString('Ma138BountyResult', JSON.stringify(result))
                return 1
            }))
        )
    })
})()
