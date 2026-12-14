// priority: -100
// ==========================================
// Caverns & Chasms themed Curios logic
// Registration and Curios capability callbacks live in
// startup_scripts/cac_curios/main.js.
// ==========================================

const CAC_PEEPER_EYE_ID = 'rainbow:peeper_eye'
const CAC_REWIND_CHARM_ID = 'rainbow:rewind_charm'
const CAC_RAT_KING_WHISTLE_ID = 'rainbow:rat_king_whistle'
const CAC_REFLUX_RING_ID = 'rainbow:reflux_ring'
const CAC_COPPER_GOLEM_SPRING_ID = 'rainbow:copper_golem_spring'

const CAC_SUMMON_LIFETIME_TICKS = 1200
const CAC_REWIND_COOLDOWN_TICKS = 600
const CAC_RAT_COOLDOWN_TICKS = 1200
const CAC_GOLEM_COOLDOWN_TICKS = 1200
const CAC_REFLUX_COOLDOWN_TICKS = 60

// C&C 的音符叉控制器是现成的跟随 API；类加载失败时降级为普通铜傀儡。
const CacTuningForkItem = Java.tryLoadClass('com.teamabnormals.caverns_and_chasms.common.item.copper.TuningForkItem')

function cacNbt(stack) {
    if (stack.nbt == null) stack.nbt = {}
    return stack.nbt
}

// onUnequip 的 stack 参数顺序在不同 KubeJS-Curios 版本会变化，按 id 取本体。
function cacPickStack(id, firstStack, secondStack) {
    if (firstStack != null && String(firstStack.id) === id) return firstStack
    if (secondStack != null && String(secondStack.id) === id) return secondStack
    return null
}

function cacActiveRats(player, stack) {
    let raw = cacNbt(stack).getString('ratUuids')
    if (!raw) return []

    let result = []
    let parts = String(raw).split(',')
    for (let i = 0; i < parts.length; i++) {
        let part = parts[i]
        if (!part) continue
        try {
            let entity = player.level.getEntity(UUID.fromString(part))
            if (entity != null && entity.isAlive()) result.push(entity)
        } catch (e) {
            // 损坏的 UUID 直接跳过。
        }
    }
    return result
}

function cacRecallRats(player, stack) {
    let rats = cacActiveRats(player, stack)
    for (let i = 0; i < rats.length; i++) {
        try {
            rats[i].discard()
        } catch (e) {
        }
    }
    cacNbt(stack).putString('ratUuids', '')
}

function cacSummonRats(player, stack) {
    let level = player.level
    let uuids = []

    for (let i = 0; i < 3; i++) {
        let angle = (Math.PI * 2.0 / 3.0) * i
        let rat = level.createEntity('caverns_and_chasms:rat')
        rat.setPos(
            player.x + Math.cos(angle) * 1.25,
            player.y,
            player.z + Math.sin(angle) * 1.25
        )
        rat.setYRot(player.yaw + i * 120.0)

        try {
            rat.setTame(true)
            rat.setOwnerUUID(player.uuid)
            rat.setOrderedToSit(false)
            rat.setTarget(null)
            rat.setDirty(false)
        } catch (e) {
            console.log('[鼠王哨子] 鼠仆从初始化失败: ' + e)
        }

        rat.persistentData.putString('CACCurioOwner', player.uuid.toString())
        rat.persistentData.putDouble('CACCurioExpire', level.getTime() + CAC_SUMMON_LIFETIME_TICKS)
        rat.spawn()
        uuids.push(rat.uuid.toString())
    }

    cacNbt(stack).putString('ratUuids', uuids.join(','))
    level.playSound(null, player.x, player.y, player.z, 'caverns_and_chasms:entity.rat.ambient', 'players', 0.8, 1.0)
}

function cacActiveGolem(player, stack) {
    let raw = cacNbt(stack).getString('golemUuid')
    if (!raw) return null

    try {
        let entity = player.level.getEntity(UUID.fromString(String(raw)))
        if (entity != null && entity.isAlive()) return entity
    } catch (e) {
    }
    return null
}

function cacStopGolemControl(player) {
    if (CacTuningForkItem == null) return
    try {
        CacTuningForkItem.setControlledGolem(player, null)
        CacTuningForkItem.setForgetGolemTime(player, 0)
    } catch (e) {
    }
}

function cacRecallGolem(player, stack) {
    let golem = cacActiveGolem(player, stack)
    if (golem != null) {
        try {
            golem.discard()
        } catch (e) {
        }
    }
    cacNbt(stack).putString('golemUuid', '')
    cacStopGolemControl(player)
}

function cacSummonGolem(player, stack) {
    let level = player.level
    let golem = level.createEntity('caverns_and_chasms:copper_golem')
    golem.setPos(player.x + 1.0, player.y, player.z + 1.0)
    golem.setYRot(player.yaw)
    golem.setCustomName(Text.of('铜傀儡发条'))

    golem.persistentData.putString('CACCurioOwner', player.uuid.toString())
    golem.persistentData.putDouble('CACCurioExpire', level.getTime() + CAC_SUMMON_LIFETIME_TICKS)

    if (CacTuningForkItem != null) {
        try {
            // 先写入控制器再 spawn，C&C 的跟随目标才会立即生效。
            CacTuningForkItem.setControlledGolem(player, golem)
            CacTuningForkItem.setForgetGolemTime(player, 200)
        } catch (e) {
            console.log('[铜傀儡发条] 写入音符叉控制失败: ' + e)
        }
    }

    golem.spawn()
    if (CacTuningForkItem != null) {
        try {
            // spawn 后再写一次，兼容不同加载顺序。
            CacTuningForkItem.setControlledGolem(player, golem)
            CacTuningForkItem.setForgetGolemTime(player, 200)
        } catch (e) {
        }
    }
    cacNbt(stack).putString('golemUuid', golem.uuid.toString())
    level.playSound(null, player.x, player.y, player.z, 'caverns_and_chasms:entity.copper_golem.gear', 'players', 0.8, 1.0)
}

function cacSetRewindAnchor(player, stack) {
    let nbt = cacNbt(stack)
    nbt.putBoolean('anchorSet', true)
    nbt.putString('anchorDim', String(player.level.dimension))
    nbt.putDouble('anchorX', player.x)
    nbt.putDouble('anchorY', player.y)
    nbt.putDouble('anchorZ', player.z)
    nbt.putFloat('anchorYaw', player.yaw)
    nbt.putFloat('anchorPitch', player.pitch)
}

function cacTickPeeperEye(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer()) return
    if (player.level.isClientSide()) return

    let nbt = cacNbt(stack)
    let tick = nbt.getInt('tick') + 1
    nbt.putInt('tick', tick)

    let dx = player.x - nbt.getDouble('lastX')
    let dz = player.z - nbt.getDouble('lastZ')
    let moved = nbt.getBoolean('lastSet') && (dx * dx + dz * dz > 1.0E-4)

    nbt.putDouble('lastX', player.x)
    nbt.putDouble('lastZ', player.z)
    nbt.putBoolean('lastSet', true)

    let stillTicks = nbt.getInt('stillTicks')
    if (moved || !player.onGround()) {
        stillTicks = 0
    } else {
        stillTicks = Math.min(stillTicks + 1, 200)
    }
    nbt.putInt('stillTicks', stillTicks)

    // 静止 2 秒后，附近敌对生物被“注视”到僵直。
    if (stillTicks >= 40 && tick % 10 === 0) {
        let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(8.0))
        for (let entity of entities) {
            if (entity == null || !entity.isLiving() || !entity.isAlive() || entity.isPlayer()) continue
            if (!(entity instanceof Mob)) continue
            entity.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SLOWDOWN, 40, 4, true, false, false))
        }
    }

    if (moved && tick % 20 === 0) {
        player.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SPEED, 60, 0, true, false, false))
    }
}

function cacTickRewindCharm(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer()) return
    if (player.level.isClientSide()) return

    let nbt = cacNbt(stack)
    if (!nbt.getBoolean('anchorSet')) {
        cacSetRewindAnchor(player, stack)
    }
}

function cacTickRatKingWhistle(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer()) return
    if (player.level.isClientSide()) return

    let nbt = cacNbt(stack)
    let tick = nbt.getInt('tick') + 1
    nbt.putInt('tick', tick)
    if (tick % 20 !== 0) return

    let rats = cacActiveRats(player, stack)
    if (rats.length === 0) {
        if (nbt.getString('ratUuids')) nbt.putString('ratUuids', '')
        return
    }

    let alive = 0
    for (let i = 0; i < rats.length; i++) {
        let rat = rats[i]
        if (String(rat.level.dimension) !== String(player.level.dimension)) {
            try {
                rat.discard()
            } catch (e) {
            }
            continue
        }
        if (rat.persistentData.getDouble('CACCurioExpire') <= player.level.getTime()) {
            try {
                rat.discard()
            } catch (e) {
            }
            continue
        }
        alive++
    }

    if (alive === 0) nbt.putString('ratUuids', '')
}

function cacTickCopperGolemSpring(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer()) return
    if (player.level.isClientSide()) return

    let nbt = cacNbt(stack)
    let tick = nbt.getInt('tick') + 1
    nbt.putInt('tick', tick)
    if (tick % 20 !== 0) return

    let golem = cacActiveGolem(player, stack)
    if (golem == null) {
        if (nbt.getString('golemUuid')) nbt.putString('golemUuid', '')
        return
    }

    if (String(golem.level.dimension) !== String(player.level.dimension)) {
        try {
            golem.discard()
        } catch (e) {
        }
        nbt.putString('golemUuid', '')
        cacStopGolemControl(player)
        return
    }

    if (golem.persistentData.getDouble('CACCurioExpire') <= player.level.getTime()) {
        try {
            golem.discard()
        } catch (e) {
        }
        nbt.putString('golemUuid', '')
        cacStopGolemControl(player)
        return
    }

    // 距离过远时先拉回身边，再让音符叉跟随逻辑接管。
    if (golem.distanceToSqr(player) > 256.0) {
        golem.setPos(player.x + 1.0, player.y, player.z + 1.0)
    }

    if (CacTuningForkItem != null) {
        try {
            CacTuningForkItem.setControlledGolem(player, golem)
            CacTuningForkItem.setForgetGolemTime(player, 200)
            CacTuningForkItem.attractGolemToPos(player.blockPosition(), player)
        } catch (e) {
        }
    }
}

function cacUnequipRewindCharm(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    let stack = cacPickStack(CAC_REWIND_CHARM_ID, firstStack, secondStack)
    if (stack == null) return
    cacNbt(stack).putBoolean('anchorSet', false)
}

function cacUnequipRatKingWhistle(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    let stack = cacPickStack(CAC_RAT_KING_WHISTLE_ID, firstStack, secondStack)
    if (stack == null) return
    cacRecallRats(player, stack)
}

function cacUnequipCopperGolemSpring(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    let stack = cacPickStack(CAC_COPPER_GOLEM_SPRING_ID, firstStack, secondStack)
    if (stack == null) return
    cacRecallGolem(player, stack)
}

function cacUseRewind(player, stack) {
    if (player == null || stack == null || player.level.isClientSide()) return
    let nbt = cacNbt(stack)
    if (!nbt.getBoolean('anchorSet')) {
        cacSetRewindAnchor(player, stack)
        player.setStatusMessage('§d[回溯符] 已记录初始锚点')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_REWIND_CHARM_ID)) {
        player.setStatusMessage('§7[回溯符] 冷却中')
        return
    }

    let dimension = String(nbt.getString('anchorDim'))
    player.teleportTo(
        dimension,
        nbt.getDouble('anchorX'),
        nbt.getDouble('anchorY'),
        nbt.getDouble('anchorZ'),
        nbt.getFloat('anchorYaw'),
        nbt.getFloat('anchorPitch')
    )
    player.setDeltaMovement(new Vec3(0, 0, 0))
    player.hurtMarked = true
    player.cooldowns.addCooldown(CAC_REWIND_CHARM_ID, CAC_REWIND_COOLDOWN_TICKS)
    player.level.playSound(null, player.x, player.y, player.z, 'minecraft:item.chorus_fruit.teleport', 'players', 1.0, 1.0)
    player.level.spawnParticles('minecraft:portal', true, player.x, player.y + 1.0, player.z, 32, 0.4, 0.6, 0.4, 0.08)
    player.setStatusMessage('§d[回溯符] 已回到记录的锚点')
}

function cacUseRatKingWhistle(player, stack) {
    if (player == null || stack == null || player.level.isClientSide()) return

    let active = cacActiveRats(player, stack)
    if (active.length > 0) {
        cacRecallRats(player, stack)
        player.setStatusMessage('§7[鼠王哨子] 鼠群已召回')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_RAT_KING_WHISTLE_ID)) {
        player.setStatusMessage('§7[鼠王哨子] 冷却中')
        return
    }

    cacSummonRats(player, stack)
    player.cooldowns.addCooldown(CAC_RAT_KING_WHISTLE_ID, CAC_RAT_COOLDOWN_TICKS)
    player.setStatusMessage('§d[鼠王哨子] 3 只鼠仆从响应召唤，持续 60 秒')
}

function cacUseCopperGolemSpring(player, stack) {
    if (player == null || stack == null || player.level.isClientSide()) return

    let golem = cacActiveGolem(player, stack)
    if (golem != null) {
        cacRecallGolem(player, stack)
        player.setStatusMessage('§7[铜傀儡发条] 铜傀儡已收回')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_COPPER_GOLEM_SPRING_ID)) {
        player.setStatusMessage('§7[铜傀儡发条] 冷却中')
        return
    }

    cacSummonGolem(player, stack)
    player.cooldowns.addCooldown(CAC_COPPER_GOLEM_SPRING_ID, CAC_GOLEM_COOLDOWN_TICKS)
    player.setStatusMessage('§d[铜傀儡发条] 铜傀儡已上发条，跟随 60 秒')
}

global.CACCurios = {
    tickPeeperEye: cacTickPeeperEye,
    tickRewindCharm: cacTickRewindCharm,
    tickRatKingWhistle: cacTickRatKingWhistle,
    tickCopperGolemSpring: cacTickCopperGolemSpring,
    unequipRewindCharm: cacUnequipRewindCharm,
    unequipRatKingWhistle: cacUnequipRatKingWhistle,
    unequipCopperGolemSpring: cacUnequipCopperGolemSpring
}

// 主动饰品统一接入现有技能轮盘；右键仅作为 Curios 主动触发/手持测试的补充入口。
if (typeof registerSkill === 'function') {
    registerSkill(CAC_REWIND_CHARM_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
        try {
            if (player == null || player.level.isClientSide()) return
            let stack = getCuriosItem(player, CAC_REWIND_CHARM_ID)
            if (stack == null) stack = itemStack
            if (stack == null) return
            if (shiftDown) {
                cacSetRewindAnchor(player, stack)
                player.setStatusMessage('§d[回溯符] 锚点已记录在当前坐标')
            } else {
                cacUseRewind(player, stack)
            }
        } catch (e) {
            console.log('[回溯符] 技能触发失败: ' + e)
        }
    })

    registerSkill(CAC_RAT_KING_WHISTLE_ID, (event, player, itemStack) => {
        try {
            if (player == null || player.level.isClientSide()) return
            let stack = getCuriosItem(player, CAC_RAT_KING_WHISTLE_ID)
            if (stack == null) stack = itemStack
            cacUseRatKingWhistle(player, stack)
        } catch (e) {
            console.log('[鼠王哨子] 技能触发失败: ' + e)
        }
    })

    registerSkill(CAC_COPPER_GOLEM_SPRING_ID, (event, player, itemStack) => {
        try {
            if (player == null || player.level.isClientSide()) return
            let stack = getCuriosItem(player, CAC_COPPER_GOLEM_SPRING_ID)
            if (stack == null) stack = itemStack
            cacUseCopperGolemSpring(player, stack)
        } catch (e) {
            console.log('[铜傀儡发条] 技能触发失败: ' + e)
        }
    })
}

ItemEvents.rightClicked(CAC_REWIND_CHARM_ID, event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        let stack = getCuriosItem(player, CAC_REWIND_CHARM_ID)
        if (stack == null) return

        if (player.isShiftKeyDown()) {
            cacSetRewindAnchor(player, stack)
            player.setStatusMessage('§d[回溯符] 锚点已记录在当前坐标')
            return
        }
        cacUseRewind(player, stack)
    } catch (e) {
        console.log('[回溯符] 使用失败: ' + e)
    }
})

ItemEvents.rightClicked(CAC_RAT_KING_WHISTLE_ID, event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        let stack = getCuriosItem(player, CAC_RAT_KING_WHISTLE_ID)
        if (stack == null) return
        cacUseRatKingWhistle(player, stack)
    } catch (e) {
        console.log('[鼠王哨子] 使用失败: ' + e)
    }
})

ItemEvents.rightClicked(CAC_COPPER_GOLEM_SPRING_ID, event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        let stack = getCuriosItem(player, CAC_COPPER_GOLEM_SPRING_ID)
        if (stack == null) return
        cacUseCopperGolemSpring(player, stack)
    } catch (e) {
        console.log('[铜傀儡发条] 使用失败: ' + e)
    }
})

EntityEvents.hurt(event => {
    try {
        let player = event.entity
        if (player == null || !player.isPlayer()) return
        if (player.level.isClientSide()) return
        if (!hasCurios(player, CAC_REFLUX_RING_ID)) return

        let projectile = event.source.immediate
        if (projectile == null || !(projectile instanceof Projectile)) return

        // 已经反弹过的弹射物再次命中时只取消伤害，避免循环触发。
        if (projectile.persistentData.getBoolean('CACReflected')) {
            event.cancel()
            return
        }
        if (player.cooldowns.isOnCooldown(CAC_REFLUX_RING_ID)) return

        event.cancel()
        player.cooldowns.addCooldown(CAC_REFLUX_RING_ID, CAC_REFLUX_COOLDOWN_TICKS)
        projectile.persistentData.putBoolean('CACReflected', true)

        let shooter = event.source.actual
        let dx
        let dy
        let dz
        if (shooter != null) {
            dx = shooter.x - player.x
            dy = shooter.y + shooter.getEyeHeight() - (player.y + player.getEyeHeight())
            dz = shooter.z - player.z
        } else {
            let motion = projectile.deltaMovement
            dx = -motion.x
            dy = -motion.y
            dz = -motion.z
        }

        let length = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (length < 0.001) {
            dx = 0.0
            dy = 0.2
            dz = 1.0
            length = 1.0
        }
        dx /= length
        dy /= length
        dz /= length

        projectile.setPos(
            player.x + dx * 0.8,
            player.y + player.getEyeHeight() + dy * 0.8,
            player.z + dz * 0.8
        )
        projectile.setDeltaMovement(new Vec3(dx * 1.8, dy * 1.8 + 0.08, dz * 1.8))
        projectile.hurtMarked = true
        try {
            projectile.setOwner(player)
        } catch (e) {
        }

        player.level.playSound(null, player.x, player.y, player.z, 'minecraft:item.shield.block', 'players', 1.0, 1.0)
        player.level.spawnParticles('minecraft:crit', true, player.x, player.y + 1.0, player.z, 12, 0.3, 0.3, 0.3, 0.12)
        player.setStatusMessage('§b[反流指环] 投射物已反弹')
    } catch (e) {
        console.log('[反流指环] 反弹失败: ' + e)
    }
})

// /reload 会丢失临时队列；用低频全实体扫描兜底清理过期召唤物。
ServerEvents.tick(event => {
    try {
        let server = event.server
        if (server == null) return
        if (server.getTickCount() % 100 !== 0) return

        for (let level of server.getAllLevels()) {
            let now = level.getTime()
            for (let entity of level.getAllEntities()) {
                if (entity == null || !entity.isAlive()) continue
                let data = entity.persistentData
                if (data == null || !data.contains('CACCurioExpire')) continue
                if (data.getDouble('CACCurioExpire') > now) continue
                entity.discard()
            }
        }
    } catch (e) {
        console.log('[CAC Curios] 过期召唤物清理失败: ' + e)
    }
})
