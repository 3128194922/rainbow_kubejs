// priority: -100
// ==========================================
// Caverns & Chasms themed Curios logic
// Registration and Curios capability callbacks live in
// startup_scripts/cac_curios/main.js.
// ==========================================

const CAC_WATCHERS_EYE_ID = 'rainbow:watchers_eye'
const CAC_REWIND_TALISMAN_ID = 'rainbow:rewind_talisman'
const CAC_RAT_KING_WHISTLE_ID = 'rainbow:rat_king_whistle'
const CAC_REFLUX_RING_ID = 'rainbow:reflux_ring'
const CAC_COPPER_GOLEM_KEY_ID = 'rainbow:copper_golem_key'

const CAC_SUMMON_LIFETIME_TICKS = 1200
const CAC_REWIND_COOLDOWN_TICKS = 600
// 鼠群存在时间与鼠王哨子主动技能冷却共用该常量，避免两处时长漂移。
const CAC_RAT_COOLDOWN_TICKS = 1200
const CAC_GOLEM_COOLDOWN_TICKS = 1200
const CAC_REFLUX_COOLDOWN_TICKS = 60
// Rhino 下圆周率常量不可用，环形召唤坐标必须使用硬编码数值。
const CAC_PI = 3.141592653589793
const CAC_RAT_TRACK_RADIUS = 48.0
const CAC_GOLEM_TRACK_RADIUS = 48.0
// 窥视者之眼移动加速：改用 CuriosTick 维护移速属性修饰器，不再施加移动速度药水效果。
// MULTIPLY_TOTAL 0.2 与速度 I（+20%）等效。
const CAC_PEEPER_SPEED_UUID = '7e2d2747-4923-4166-a64f-ace6832acb74'
const CAC_PEEPER_SPEED_NAME = 'rainbow_watchers_eye_speed'
const CAC_PEEPER_SPEED_AMOUNT = 0.2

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

// ServerLevel 的 UUID 查找对这些新生成实体不可靠，改为按主人标记扫描附近鼠实体。
function cacActiveRats(player) {
    if (player == null || player.level == null) return []
    let result = []
    let ownerId = player.uuid.toString()
    let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(CAC_RAT_TRACK_RADIUS))
    for (let entity of entities) {
        if (entity == null || !entity.isAlive()) continue
        if (String(entity.getType()) !== 'caverns_and_chasms:rat') continue
        let data = entity.persistentData
        if (data == null) continue
        if (String(data.getString('CACCurioOwner')) !== ownerId) continue
        result.push(entity)
    }
    return result
}

function cacRecallRats(player) {
    let rats = cacActiveRats(player)
    for (let i = 0; i < rats.length; i++) {
        try {
            rats[i].discard()
        } catch (e) {
        }
    }
}

// 检查单个鼠落点：身体占据的两格无碰撞/流体，脚下有可站立方块。
function cacRatSpawnClear(level, bx, by, bz) {
    if (by <= level.getMinBuildHeight() + 1 || by >= level.getMaxBuildHeight() - 3) return false
    let feetPos = new BlockPos(bx, by, bz)
    let feet = level.getBlockState(feetPos)
    if (!feet.getCollisionShape(level, feetPos).isEmpty() || !feet.getFluidState().isEmpty()) return false
    let headPos = new BlockPos(bx, by + 1, bz)
    let head = level.getBlockState(headPos)
    if (!head.getCollisionShape(level, headPos).isEmpty() || !head.getFluidState().isEmpty()) return false
    let floorPos = new BlockPos(bx, by - 1, bz)
    let floor = level.getBlockState(floorPos)
    if (floor.getCollisionShape(level, floorPos).isEmpty() || !floor.blocksMotion() || !floor.getFluidState().isEmpty()) return false
    return true
}

// 优先按 1.25 格环形落点找安全位置；狭窄空间向内收缩并换方向，避免生在墙里或悬空。
function cacFindRatSpawn(level, player, baseAngle, usedSpots) {
    let baseBy = Math.floor(Number(player.y))
    let yList = [baseBy, baseBy + 1]
    let radii = [1.25, 0.8, 0.0]
    let angleOffsets = [0, 45, -45, 90, -90, 135, -135, 180]
    for (let yi = 0; yi < yList.length; yi++) {
        let by = yList[yi]
        for (let ri = 0; ri < radii.length; ri++) {
            let radius = radii[ri]
            for (let ai = 0; ai < angleOffsets.length; ai++) {
                let angle = baseAngle + angleOffsets[ai] * CAC_PI / 180.0
                let bx = Math.floor(player.x + Math.cos(angle) * radius)
                let bz = Math.floor(player.z + Math.sin(angle) * radius)
                let key = bx + ',' + by + ',' + bz
                if (usedSpots[key] === true) continue
                if (cacRatSpawnClear(level, bx, by, bz)) {
                    usedSpots[key] = true
                    return { x: bx + 0.5, y: by, z: bz + 0.5, yaw: angle * 180.0 / CAC_PI }
                }
            }
        }
    }
    return null
}

function cacSummonRats(player) {
    let level = player.level
    let usedSpots = {}
    let offWorkEffect = null
    try {
        offWorkEffect = ForgeRegistries.MOB_EFFECTS.getValue(new ResourceLocation('rainbow', 'off_work_time'))
    } catch (e) {
        console.log('[鼠王哨子] 获取下班时间效果失败: ' + e)
    }

    for (let i = 0; i < 3; i++) {
        let baseAngle = (CAC_PI * 2.0 / 3.0) * i
        let spot = cacFindRatSpawn(level, player, baseAngle, usedSpots)
        let rat = level.createEntity('caverns_and_chasms:rat')
        if (spot != null) rat.setPos(spot.x, spot.y, spot.z)
        else rat.setPos(player.x, player.y, player.z)
        // KubeJS 实体包装未暴露 setYRot，使用 Entity.setRotation(yaw, pitch)。
        rat.setRotation(spot != null ? spot.yaw : player.yaw + i * 120.0, 0)

        try {
            rat.setTame(true)
            rat.setOwnerUUID(player.uuid)
            rat.setOrderedToSit(false)
            rat.setTarget(null)
            rat.setDirty(false)
            rat.setPersistenceRequired()
        } catch (e) {
            console.log('[鼠王哨子] 鼠仆从初始化失败: ' + e)
        }

        rat.persistentData.putString('CACCurioOwner', player.uuid.toString())
        rat.persistentData.putString('CACCurioKind', 'rat_king_whistle')
        rat.persistentData.putDouble('CACCurioExpire', level.getTime() + CAC_RAT_COOLDOWN_TICKS)
        let spawned = rat.spawn()
        if (!rat.isAlive()) {
            console.log('[鼠王哨子] 鼠仆从生成失败: ' + spawned)
            continue
        }
        if (offWorkEffect != null) {
            try {
                rat.potionEffects.add(offWorkEffect, CAC_RAT_COOLDOWN_TICKS, 0, false, false)
            } catch (e) {
                console.log('[鼠王哨子] 附加下班时间效果失败: ' + e)
            }
        } else {
            console.log('[鼠王哨子] 未找到下班时间效果，使用实体到期时间兜底')
        }
    }

    level.playSound(null, player.x, player.y, player.z, 'caverns_and_chasms:entity.rat.ambient', 'players', 0.8, 1.0)
}

// 铜傀儡按主人标记扫描附近实体，避免写饰品 NBT 触发 Curios 误卸下。
function cacActiveGolems(player) {
    let result = []
    if (player == null || player.level == null) return result
    let ownerId = player.uuid.toString()
    let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(CAC_GOLEM_TRACK_RADIUS))
    for (let entity of entities) {
        if (entity == null || !entity.isAlive()) continue
        if (String(entity.getType()) !== 'caverns_and_chasms:copper_golem') continue
        let data = entity.persistentData
        if (data == null) continue
        if (String(data.getString('CACCurioOwner')) !== ownerId) continue
        result.push(entity)
    }
    return result
}

function cacActiveGolem(player) {
    let golems = cacActiveGolems(player)
    return golems.length > 0 ? golems[0] : null
}

function cacRecallGolem(player) {
    let golems = cacActiveGolems(player)
    for (let i = 0; i < golems.length; i++) {
        try {
            golems[i].discard()
        } catch (e) {
        }
    }
}

function cacSummonGolem(player) {
    let level = player.level
    let golem = level.createEntity('caverns_and_chasms:copper_golem')
    golem.setPos(player.x + 1.0, player.y, player.z + 1.0)
    // KubeJS 实体包装未暴露 setYRot，使用 Entity.setRotation(yaw, pitch)。
    golem.setRotation(player.yaw, 0)
    golem.setCustomName(Text.of('铜傀儡发条'))

    golem.persistentData.putString('CACCurioOwner', player.uuid.toString())
    golem.persistentData.putString('CACCurioKind', 'copper_golem_key')
    golem.persistentData.putDouble('CACCurioExpire', level.getTime() + CAC_SUMMON_LIFETIME_TICKS)

    let spawned = golem.spawn()
    if (!golem.isAlive()) {
        console.log('[铜傀儡发条] 铜傀儡生成失败: ' + spawned)
        return
    }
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

// 设置/移除窥视者之眼移速属性修饰器；固定 UUID 保证重复添加不会叠加。
function cacSetPeeperSpeed(player, active) {
    try {
        if (player == null) return
        let attribute = player.getAttribute(Attributes.MOVEMENT_SPEED)
        if (attribute == null) return
        let uuid = UUID.fromString(CAC_PEEPER_SPEED_UUID)
        let existing = null
        try {
            existing = attribute.getModifier(uuid)
        } catch (e) {
            existing = null
        }
        if (!active) {
            if (existing != null) attribute.removeModifier(uuid)
            return
        }
        if (existing == null) {
            attribute.addTransientModifier(new AttributeModifier(
                uuid,
                CAC_PEEPER_SPEED_NAME,
                CAC_PEEPER_SPEED_AMOUNT,
                AttributeModifierOperation.MULTIPLY_TOTAL
            ))
        }
    } catch (e) {
        console.log('[窥视者之眼] 设置移速属性失败: ' + e)
    }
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

    // 移动时通过属性修饰器提供 +20% 移速；停下立即移除，避免常驻残留。
    cacSetPeeperSpeed(player, moved)

    // 静止 2 秒后，附近敌对生物被“注视”到僵直。
    if (stillTicks >= 40 && tick % 10 === 0) {
        let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(8.0))
        for (let entity of entities) {
            if (entity == null || !entity.isLiving() || !entity.isAlive() || entity.isPlayer()) continue
            if (!(entity instanceof Mob)) continue
            entity.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SLOWDOWN, 40, 4, true, false, false))
        }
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

    let now = player.level.getTime()
    if (now % 20 !== 0) return

    let rats = cacActiveRats(player)
    if (rats.length === 0) return

    for (let i = 0; i < rats.length; i++) {
        let rat = rats[i]
        let data = rat.persistentData
        let expire = data.getDouble('CACCurioExpire')
        // 缺失到期时间时补写，避免旧 NBT 或异常数据被误判为立即过期。
        if (expire <= 0) {
            expire = now + CAC_RAT_COOLDOWN_TICKS
            data.putDouble('CACCurioExpire', expire)
        }
        if (expire <= now) {
            try {
                rat.discard()
            } catch (e) {
            }
        }
    }
}

function cacTickCopperGolemSpring(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer()) return
    if (player.level.isClientSide()) return

    let now = player.level.getTime()
    if (now % 20 !== 0) return

    let golems = cacActiveGolems(player)
    if (golems.length === 0) return

    for (let i = 0; i < golems.length; i++) {
        let golem = golems[i]
        let data = golem.persistentData
        let expire = data.getDouble('CACCurioExpire')
        // 缺失到期时间时补写，避免旧数据被误判为立即过期。
        if (expire <= 0) {
            expire = now + CAC_SUMMON_LIFETIME_TICKS
            data.putDouble('CACCurioExpire', expire)
        }
        if (expire <= now || String(golem.level.dimension) !== String(player.level.dimension)) {
            try {
                golem.discard()
            } catch (e) {
            }
            continue
        }

        // 距离过远时先拉回身边，再让音符叉跟随逻辑接管。
        if (golem.distanceToSqr(player) > 256.0) {
            golem.setPos(player.x + 1.0, player.y, player.z + 1.0)
        }

        // CopperGolem 自带 FollowTuningForkGoal；写入目标点即可让它跟随。
        try {
            golem.setTuningForkPos(player.blockPosition())
        } catch (e) {
        }
    }
}

// 卸下窥视者之眼时清掉移速属性，防止残留加速。
function cacUnequipPeeperEye(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    cacSetPeeperSpeed(player, false)
}

function cacUnequipRewindCharm(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    let stack = cacPickStack(CAC_REWIND_TALISMAN_ID, firstStack, secondStack)
    if (stack == null) return
    cacNbt(stack).putBoolean('anchorSet', false)
}

function cacUnequipRatKingWhistle(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    cacRecallRats(player)
}

function cacUnequipCopperGolemSpring(slotContext, firstStack, secondStack) {
    let player = slotContext.entity()
    if (player == null || player.level.isClientSide()) return
    cacRecallGolem(player)
}

function cacUseRewind(player, stack) {
    if (player == null || stack == null || player.level.isClientSide()) return
    let nbt = cacNbt(stack)
    if (!nbt.getBoolean('anchorSet')) {
        cacSetRewindAnchor(player, stack)
        player.setStatusMessage('§d[回溯符] 已记录初始锚点')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_REWIND_TALISMAN_ID)) {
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
    player.cooldowns.addCooldown(CAC_REWIND_TALISMAN_ID, CAC_REWIND_COOLDOWN_TICKS)
    player.level.playSound(null, player.x, player.y, player.z, 'minecraft:item.chorus_fruit.teleport', 'players', 1.0, 1.0)
    player.level.spawnParticles('minecraft:portal', true, player.x, player.y + 1.0, player.z, 32, 0.4, 0.6, 0.4, 0.08)
    player.setStatusMessage('§d[回溯符] 已回到记录的锚点')
}

function cacUseRatKingWhistle(player, stack) {
    if (player == null || stack == null || player.level.isClientSide()) return

    let active = cacActiveRats(player)
    if (active.length > 0) {
        cacRecallRats(player)
        player.setStatusMessage('§7[鼠王哨子] 鼠群已召回')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_RAT_KING_WHISTLE_ID)) {
        player.setStatusMessage('§7[鼠王哨子] 冷却中')
        return
    }

    cacSummonRats(player)
    player.cooldowns.addCooldown(CAC_RAT_KING_WHISTLE_ID, CAC_RAT_COOLDOWN_TICKS)
    player.setStatusMessage('§d[鼠王哨子] 3 只鼠仆从响应召唤，持续 ' + (CAC_RAT_COOLDOWN_TICKS / 20) + ' 秒')
}

function cacUseCopperGolemSpring(player) {
    if (player == null || player.level.isClientSide()) return

    let golem = cacActiveGolem(player)
    if (golem != null) {
        cacRecallGolem(player)
        player.setStatusMessage('§7[铜傀儡发条] 铜傀儡已收回')
        return
    }
    if (player.cooldowns.isOnCooldown(CAC_COPPER_GOLEM_KEY_ID)) {
        player.setStatusMessage('§7[铜傀儡发条] 冷却中')
        return
    }

    cacSummonGolem(player)
    player.cooldowns.addCooldown(CAC_COPPER_GOLEM_KEY_ID, CAC_GOLEM_COOLDOWN_TICKS)
    player.setStatusMessage('§d[铜傀儡发条] 铜傀儡已上发条，跟随 60 秒')
}

global.CACCurios = {
    tickPeeperEye: cacTickPeeperEye,
    tickRewindCharm: cacTickRewindCharm,
    tickRatKingWhistle: cacTickRatKingWhistle,
    tickCopperGolemSpring: cacTickCopperGolemSpring,
    unequipPeeperEye: cacUnequipPeeperEye,
    unequipRewindCharm: cacUnequipRewindCharm,
    unequipRatKingWhistle: cacUnequipRatKingWhistle,
    unequipCopperGolemSpring: cacUnequipCopperGolemSpring
}

// 鼠王哨子与铜傀儡发条接入技能轮盘：skills 提供服务端功能，skills_ui 负责轮盘显示。
ServerEvents.tags('item', event => {
    event.add('skillwheel:skills', [CAC_RAT_KING_WHISTLE_ID, CAC_COPPER_GOLEM_KEY_ID])
    event.add('skillwheel:skills_ui', [CAC_RAT_KING_WHISTLE_ID, CAC_COPPER_GOLEM_KEY_ID])
})

// 主动饰品统一接入现有技能轮盘；右键仅作为 Curios 主动触发/手持测试的补充入口。
if (typeof registerSkill === 'function') {
    registerSkill(CAC_REWIND_TALISMAN_ID, (event, player, itemStack, isSubmenu, submenuIndex, shiftDown) => {
        try {
            if (player == null || player.level.isClientSide()) return
            let stack = getCuriosItem(player, CAC_REWIND_TALISMAN_ID)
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

    registerSkill(CAC_COPPER_GOLEM_KEY_ID, (event, player, itemStack) => {
        try {
            if (player == null || player.level.isClientSide()) return
            cacUseCopperGolemSpring(player)
        } catch (e) {
            console.log('[铜傀儡发条] 技能触发失败: ' + e)
        }
    })
}

ItemEvents.rightClicked(CAC_REWIND_TALISMAN_ID, event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        let stack = getCuriosItem(player, CAC_REWIND_TALISMAN_ID)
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

ItemEvents.rightClicked(CAC_COPPER_GOLEM_KEY_ID, event => {
    try {
        let player = event.player
        if (player == null || player.level.isClientSide()) return
        cacUseCopperGolemSpring(player)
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
                let expire = data.getDouble('CACCurioExpire')
                if (expire <= 0 || expire > now) continue
                entity.discard()
            }
        }
    } catch (e) {
        console.log('[CAC Curios] 过期召唤物清理失败: ' + e)
    }
})
