// priority: -100
// 必须在 Skillwheel.js 的 registerSkill 定义之后加载。
// ==========================================
// 17 件补充饰品的服务端逻辑
// ==========================================

const CGF_BEASTMASTER_COLLAR_ID = 'rainbow:beastmaster_collar'
const CGF_PACK_SIGIL_ID = 'rainbow:pack_sigil'
const CGF_GUARDIAN_ECHO_ID = 'rainbow:guardian_echo'
const CGF_SANCTUARY_WARD_ID = 'rainbow:sanctuary_ward'
const CGF_HORN_OF_PLENTY_ID = 'rainbow:horn_of_plenty'
const CGF_SCAVENGER_MAGNET_ID = 'rainbow:scavenger_magnet'
const CGF_TIDAL_GILLS_ID = 'rainbow:tidal_gills'
const CGF_MOLTEN_WARD_ID = 'rainbow:molten_ward'
const CGF_DAWN_RING_ID = 'rainbow:dawn_ring'
const CGF_DUSK_RING_ID = 'rainbow:dusk_ring'
const CGF_STORM_BAROMETER_ID = 'rainbow:storm_barometer'
const CGF_EMBER_ECHO_ID = 'rainbow:ember_echo'
const CGF_PACK_HUNTER_ID = 'rainbow:pack_hunter'
const CGF_HUNTERS_MARK_ID = 'rainbow:hunters_mark'
const CGF_TERRAIN_WEAVER_ID = 'rainbow:terrain_weaver'
const CGF_ARCANE_PRISM_ID = 'rainbow:arcane_prism'
const CGF_TWO_HANDED_OATH_ID = 'rainbow:two_handed_oath'
const CGF_VOID_ANCHOR_ID = 'rainbow:void_anchor'
const CGF_SANCTUARY_RADIUS = 6
const CGF_SANCTUARY_DURATION_TICKS = 160
const CGF_SANCTUARY_DYEING_ID = 'sanctuary_ward_range'

const CGF_UUID_PACK_ARMOR = 'c1f0e3a1-0001-4a00-9000-000000000001'
const CGF_UUID_PACK_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000002'
const CGF_UUID_PACK_DAMAGE = 'c1f0e3a1-0001-4a00-9000-000000000003'
const CGF_UUID_DAWN_ATTACK = 'c1f0e3a1-0001-4a00-9000-000000000011'
const CGF_UUID_DAWN_ARMOR = 'c1f0e3a1-0001-4a00-9000-000000000012'
const CGF_UUID_DAWN_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000013'
const CGF_UUID_DUSK_CRIT = 'c1f0e3a1-0001-4a00-9000-000000000021'
const CGF_UUID_DUSK_CRIT_DAMAGE = 'c1f0e3a1-0001-4a00-9000-000000000022'
const CGF_UUID_DUSK_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000023'
const CGF_UUID_PAIR_CRIT = 'c1f0e3a1-0001-4a00-9000-000000000031'
const CGF_UUID_PAIR_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000032'
const CGF_UUID_STORM_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000041'
const CGF_UUID_STORM_LUCK = 'c1f0e3a1-0001-4a00-9000-000000000042'
const CGF_UUID_STORM_ARROW_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000043'
const CGF_UUID_STORM_ARROW_DAMAGE = 'c1f0e3a1-0001-4a00-9000-000000000044'
const CGF_UUID_STORM_CRIT_DAMAGE = 'c1f0e3a1-0001-4a00-9000-000000000045'
const CGF_UUID_OATH_DAMAGE = 'c1f0e3a1-0001-4a00-9000-000000000051'
const CGF_UUID_OATH_PIERCE = 'c1f0e3a1-0001-4a00-9000-000000000052'
const CGF_UUID_OATH_ATTACK_SPEED = 'c1f0e3a1-0001-4a00-9000-000000000053'
const CGF_UUID_OATH_ARMOR = 'c1f0e3a1-0001-4a00-9000-000000000054'

const CGF_EMBER_STACKS = 'CGFEmberStacks'
const CGF_EMBER_UNTIL = 'CGFEmberUntil'
const CGF_EMBER_NEXT_GAIN = 'CGFEmberNextGain'
const CGF_HUNT_STACKS = 'CGFHuntStacks'
const CGF_HUNT_UNTIL = 'CGFHuntUntil'
const CGF_VOID_SAFE_X = 'CGFVoidSafeX'
const CGF_VOID_SAFE_Y = 'CGFVoidSafeY'
const CGF_VOID_SAFE_Z = 'CGFVoidSafeZ'
const CGF_VOID_SAFE_DIM = 'CGFVoidSafeDim'
const CGF_MARK_OWNER = 'CGFMarkOwner'
const CGF_MARK_UNTIL = 'CGFMarkUntil'

if (global.CGFSanctuaryAreas == null) global.CGFSanctuaryAreas = []

function cgfNow(player) {
    try {
        return player.level.getTime()
    } catch (e) {
        return 0
    }
}

function cgfDayTime(player) {
    try {
        return Number(player.level.dayTime())
    } catch (e) {
        return 0
    }
}

function cgfHas(player, itemId) {
    try {
        if (player == null || player.level == null || player.level.isClientSide()) return false
        return hasCurios(player, itemId)
    } catch (e) {
        return false
    }
}

function cgfStack(player, itemId) {
    try {
        return getCuriosItem(player, itemId)
    } catch (e) {
        return null
    }
}

function cgfUuid(player) {
    try {
        return player.getUuid().toString()
    } catch (e) {
        return String(player.uuid)
    }
}

function cgfOwnerOf(entity) {
    if (entity == null) return null
    try {
        let ownerName = entity.persistentData == null ? null : entity.persistentData.OwnerName
        if (ownerName != null && String(ownerName).length > 0) {
            let ownerUuid = String(ownerName)
            try {
                let owner = entity.server.getPlayerList().getPlayer(UUID.fromString(ownerUuid))
                if (owner != null && owner.isPlayer()) return owner
            } catch (uuidError) {
                try {
                    let ownerByName = entity.server.getPlayerList().getPlayer(ownerUuid)
                    if (ownerByName != null && ownerByName.isPlayer()) return ownerByName
                } catch (nameError) {
                }
            }
        }
    } catch (e) {
    }
    try {
        if (entity.owner != null && entity.owner.isPlayer()) return entity.owner
    } catch (e) {
    }
    try {
        let owner = entity.getOwner()
        if (owner != null && owner.isPlayer()) return owner
    } catch (e) {
    }
    return null
}

function cgfIsMelee(source, attacker) {
    if (source == null || attacker == null) return false
    let direct = null
    try {
        direct = source.getImmediate()
    } catch (e) {
        direct = null
    }
    if (direct == null) {
        try {
            direct = source.getDirectEntity()
        } catch (e) {
            direct = null
        }
    }
    return direct != null && direct.getId() == attacker.getId()
}

function cgfIsAlly(player, target) {
    if (player == null || target == null) return false
    if (target.getId() == player.getId()) return true
    try {
        let uuid = cgfUuid(player)
        if (target.persistentData != null && String(target.persistentData.OwnerName) === uuid) return true
    } catch (e) {
    }
    try {
        if (target.owner != null && target.owner.getId() == player.getId()) return true
    } catch (e) {
    }
    try {
        if (target.isPlayer() && player.team != null && target.team != null
            && String(player.team.getName()) === String(target.team.getName())) return true
    } catch (e) {
    }
    return false
}

function cgfAttribute(player, attributeId) {
    let attribute = null
    try {
        attribute = player.getAttribute(attributeId)
    } catch (e) {
        attribute = null
    }
    if (attribute != null) return attribute
    try {
        let registered = ForgeRegistries.ATTRIBUTES.getValue(new ResourceLocation(attributeId))
        if (registered != null) return player.getAttribute(registered)
    } catch (e) {
    }
    return null
}

function cgfSetModifier(player, attributeId, uuidText, name, amount, operation, active) {
    try {
        let attribute = cgfAttribute(player, attributeId)
        if (attribute == null) return
        let uuid = UUID.fromString(uuidText)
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
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, operation))
            return
        }
        if (Math.abs(existing.getAmount() - amount) > 0.000001
            || String(existing.getOperation()) !== String(operation)) {
            attribute.removeModifier(uuid)
            attribute.addTransientModifier(new AttributeModifier(uuid, name, amount, operation))
        }
    } catch (e) {
        console.log('[补充饰品] 属性修改失败 ' + attributeId + ': ' + e)
    }
}

function cgfRemoveModifier(player, attributeId, uuidText) {
    cgfSetModifier(player, attributeId, uuidText, '', 0, AttributeModifierOperation.ADDITION, false)
}

function cgfCountAllies(player, radius) {
    let count = 0
    try {
        let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(radius))
        for (let target of entities) {
            if (target == null || target.getId() == player.getId()) continue
            if (!target.isPlayer()) continue
            if (cgfIsAlly(player, target)) count++
        }
    } catch (e) {
        return 0
    }
    return count
}

function cgfTickPackSigil(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 40 !== 0) return

    let hasAlly = cgfCountAllies(player, 12) > 0
    cgfSetModifier(player, 'minecraft:generic.armor', CGF_UUID_PACK_ARMOR,
        'cgf_pack_armor', 2, AttributeModifierOperation.ADDITION, hasAlly)
    cgfSetModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PACK_SPEED,
        'cgf_pack_speed', 0.05, AttributeModifierOperation.MULTIPLY_TOTAL, hasAlly)
    cgfSetModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_PACK_DAMAGE,
        'cgf_pack_damage', 0.08, AttributeModifierOperation.MULTIPLY_TOTAL, !hasAlly)
}

function cgfUnequipPackSigil(slotContext) {
    let player = slotContext.entity()
    if (player == null) return
    cgfRemoveModifier(player, 'minecraft:generic.armor', CGF_UUID_PACK_ARMOR)
    cgfRemoveModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PACK_SPEED)
    cgfRemoveModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_PACK_DAMAGE)
}

function cgfTickDawnRing(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return

    let isDay = (cgfDayTime(player) % 24000) < 12000
    cgfSetModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_DAWN_ATTACK,
        'cgf_dawn_attack', 0.08, AttributeModifierOperation.MULTIPLY_TOTAL, isDay)
    cgfSetModifier(player, 'minecraft:generic.armor', CGF_UUID_DAWN_ARMOR,
        'cgf_dawn_armor', 1, AttributeModifierOperation.ADDITION, isDay)
    cgfSetModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_DAWN_SPEED,
        'cgf_dawn_speed', 0.05, AttributeModifierOperation.MULTIPLY_TOTAL, !isDay)

    let hasPair = cgfHas(player, CGF_DAWN_RING_ID) && cgfHas(player, CGF_DUSK_RING_ID)
    cgfSetModifier(player, 'attributeslib:crit_chance', CGF_UUID_PAIR_CRIT,
        'cgf_celestial_pair_crit', 0.05, AttributeModifierOperation.ADDITION, hasPair)
    cgfSetModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PAIR_SPEED,
        'cgf_celestial_pair_speed', 0.03, AttributeModifierOperation.MULTIPLY_TOTAL, hasPair)
}

function cgfTickDuskRing(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return

    let isNight = (cgfDayTime(player) % 24000) >= 12000
    cgfSetModifier(player, 'attributeslib:crit_chance', CGF_UUID_DUSK_CRIT,
        'cgf_dusk_crit', 0.08, AttributeModifierOperation.ADDITION, isNight)
    cgfSetModifier(player, 'attributeslib:crit_damage', CGF_UUID_DUSK_CRIT_DAMAGE,
        'cgf_dusk_crit_damage', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, isNight)
    cgfSetModifier(player, 'minecraft:generic.attack_speed', CGF_UUID_DUSK_SPEED,
        'cgf_dusk_speed', 0.05, AttributeModifierOperation.MULTIPLY_TOTAL, !isNight)

    let hasPair = cgfHas(player, CGF_DAWN_RING_ID) && cgfHas(player, CGF_DUSK_RING_ID)
    cgfSetModifier(player, 'attributeslib:crit_chance', CGF_UUID_PAIR_CRIT,
        'cgf_celestial_pair_crit', 0.05, AttributeModifierOperation.ADDITION, hasPair)
    cgfSetModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PAIR_SPEED,
        'cgf_celestial_pair_speed', 0.03, AttributeModifierOperation.MULTIPLY_TOTAL, hasPair)
}

function cgfUnequipDawnRing(slotContext) {
    let player = slotContext.entity()
    if (player == null) return
    cgfRemoveModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_DAWN_ATTACK)
    cgfRemoveModifier(player, 'minecraft:generic.armor', CGF_UUID_DAWN_ARMOR)
    cgfRemoveModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_DAWN_SPEED)
    cgfRemoveModifier(player, 'attributeslib:crit_chance', CGF_UUID_PAIR_CRIT)
    cgfRemoveModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PAIR_SPEED)
}

function cgfUnequipDuskRing(slotContext) {
    let player = slotContext.entity()
    if (player == null) return
    cgfRemoveModifier(player, 'attributeslib:crit_chance', CGF_UUID_DUSK_CRIT)
    cgfRemoveModifier(player, 'attributeslib:crit_damage', CGF_UUID_DUSK_CRIT_DAMAGE)
    cgfRemoveModifier(player, 'minecraft:generic.attack_speed', CGF_UUID_DUSK_SPEED)
    cgfRemoveModifier(player, 'attributeslib:crit_chance', CGF_UUID_PAIR_CRIT)
    cgfRemoveModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_PAIR_SPEED)
}

function cgfTickStormBarometer(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return

    let raining = false
    let thundering = false
    try {
        raining = player.level.isRaining()
        thundering = player.level.isThundering()
    } catch (e) {
        raining = false
        thundering = false
    }

    let clear = !raining && !thundering
    cgfSetModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_STORM_SPEED,
        'cgf_storm_speed', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, clear)
    cgfSetModifier(player, 'minecraft:generic.luck', CGF_UUID_STORM_LUCK,
        'cgf_storm_luck', 1, AttributeModifierOperation.ADDITION, clear)
    cgfSetModifier(player, 'attributeslib:arrow_velocity', CGF_UUID_STORM_ARROW_SPEED,
        'cgf_storm_arrow_speed', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, raining || thundering)
    cgfSetModifier(player, 'attributeslib:arrow_damage', CGF_UUID_STORM_ARROW_DAMAGE,
        'cgf_storm_arrow_damage', 0.05, AttributeModifierOperation.MULTIPLY_TOTAL, raining || thundering)
    cgfSetModifier(player, 'attributeslib:crit_damage', CGF_UUID_STORM_CRIT_DAMAGE,
        'cgf_storm_crit_damage', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, thundering)
}

function cgfUnequipStormBarometer(slotContext) {
    let player = slotContext.entity()
    if (player == null) return
    cgfRemoveModifier(player, 'minecraft:generic.movement_speed', CGF_UUID_STORM_SPEED)
    cgfRemoveModifier(player, 'minecraft:generic.luck', CGF_UUID_STORM_LUCK)
    cgfRemoveModifier(player, 'attributeslib:arrow_velocity', CGF_UUID_STORM_ARROW_SPEED)
    cgfRemoveModifier(player, 'attributeslib:arrow_damage', CGF_UUID_STORM_ARROW_DAMAGE)
    cgfRemoveModifier(player, 'attributeslib:crit_damage', CGF_UUID_STORM_CRIT_DAMAGE)
}

function cgfTickTwoHandedOath(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return

    let mainHand = player.mainHandItem
    let offHand = player.offhandItem
    let twoHanded = false
    let holdingShield = false
    try {
        twoHanded = mainHand != null && !mainHand.isEmpty() && mainHand.hasTag('shiledattack:is_hands')
        holdingShield = offHand != null && !offHand.isEmpty()
            && (offHand.hasTag('minecraft:shields') || offHand.hasTag('forge:tools/shields'))
    } catch (e) {
        twoHanded = false
        holdingShield = false
    }
    let twoHandedActive = twoHanded && (offHand == null || offHand.isEmpty())

    cgfSetModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_OATH_DAMAGE,
        'cgf_two_handed_damage', 0.10, AttributeModifierOperation.MULTIPLY_TOTAL, twoHandedActive)
    cgfSetModifier(player, 'attributeslib:armor_pierce', CGF_UUID_OATH_PIERCE,
        'cgf_two_handed_pierce', 1, AttributeModifierOperation.ADDITION, twoHandedActive)
    cgfSetModifier(player, 'minecraft:generic.attack_speed', CGF_UUID_OATH_ATTACK_SPEED,
        'cgf_two_handed_attack_speed', -0.05, AttributeModifierOperation.MULTIPLY_TOTAL, twoHandedActive)
    cgfSetModifier(player, 'minecraft:generic.armor', CGF_UUID_OATH_ARMOR,
        'cgf_two_handed_shield_armor', 2, AttributeModifierOperation.ADDITION, holdingShield)
}

function cgfUnequipTwoHandedOath(slotContext) {
    let player = slotContext.entity()
    if (player == null) return
    cgfRemoveModifier(player, 'minecraft:generic.attack_damage', CGF_UUID_OATH_DAMAGE)
    cgfRemoveModifier(player, 'attributeslib:armor_pierce', CGF_UUID_OATH_PIERCE)
    cgfRemoveModifier(player, 'minecraft:generic.attack_speed', CGF_UUID_OATH_ATTACK_SPEED)
    cgfRemoveModifier(player, 'minecraft:generic.armor', CGF_UUID_OATH_ARMOR)
}

function cgfTickScavengerMagnet(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 10 !== 0) return
    try {
        let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(5))
        for (let entity of entities) {
            if (entity == null || !(entity instanceof ItemEntity) || !entity.isAlive()) continue
            let dx = player.getX() - entity.getX()
            let dy = player.getY() + 0.5 - entity.getY()
            let dz = player.getZ() - entity.getZ()
            let distanceSq = dx * dx + dy * dy + dz * dz
            if (distanceSq > 25 || distanceSq < 0.0001) continue
            if (distanceSq < 1.44) {
                entity.playerTouch(player)
                continue
            }
            let distance = Math.sqrt(distanceSq)
            entity.setDeltaMovement(new Vec3(dx / distance * 0.28, dy / distance * 0.18, dz / distance * 0.28))
            entity.hurtMarked = true
        }
    } catch (e) {
        console.log('[拾荒者磁石] 吸附失败: ' + e)
    }
}

function cgfTickTidalGills(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return
    let inWater = false
    try {
        inWater = player.isInWater()
    } catch (e) {
        inWater = false
    }
    if (!inWater) return
    player.potionEffects.add('minecraft:water_breathing', 80, 0, false, false)
    player.potionEffects.add('minecraft:dolphins_grace', 80, 0, false, false)
    if (player.age % 100 === 0) player.heal(1)
}

function cgfTickVoidAnchor(slotContext, stack) {
    let player = slotContext.entity()
    if (player == null || !player.isPlayer() || player.level.isClientSide()) return
    if (player.age % 20 !== 0) return
    let now = cgfNow(player)
    let y = player.getY()
    if (y >= -60) {
        let grounded = false
        try {
            grounded = player.onGround()
        } catch (e) {
            grounded = false
        }
        if (grounded) {
            let dim = ''
            try {
                dim = String(player.level.dimension().location())
            } catch (e) {
                dim = String(player.level.dimension)
            }
            player.persistentData.putDouble(CGF_VOID_SAFE_X, player.getX())
            player.persistentData.putDouble(CGF_VOID_SAFE_Y, player.getY())
            player.persistentData.putDouble(CGF_VOID_SAFE_Z, player.getZ())
            player.persistentData.putString(CGF_VOID_SAFE_DIM, dim)
        }
        return
    }
    if (player.cooldowns.isOnCooldown(CGF_VOID_ANCHOR_ID)) return
    if (player.persistentData.getString(CGF_VOID_SAFE_DIM).length === 0) {
        player.setStatusMessage('§7[虚空锚] 尚未记录安全位置')
        return
    }
    let dim = player.persistentData.getString(CGF_VOID_SAFE_DIM)
    let x = player.persistentData.getDouble(CGF_VOID_SAFE_X)
    let safeY = player.persistentData.getDouble(CGF_VOID_SAFE_Y)
    let z = player.persistentData.getDouble(CGF_VOID_SAFE_Z)
    player.teleportTo(dim, x, safeY, z, player.yaw, player.pitch)
    player.setDeltaMovement(new Vec3(0, 0, 0))
    player.hurtMarked = true
    player.cooldowns.addCooldown(CGF_VOID_ANCHOR_ID, 6000)
    player.setStatusMessage('§d[虚空锚] 已返回最近安全位置')
    try {
        player.level.playSound(null, player.getX(), player.getY(), player.getZ(),
            'minecraft:item.chorus_fruit.teleport', 'players', 1.0, 1.0)
    } catch (e) {
    }
}

function cgfEmberBurst(player, event, victim) {
    if (player == null || event == null || victim == null) return
    if (player.cooldowns.isOnCooldown(CGF_EMBER_ECHO_ID)) return
    let stacks = player.persistentData.getInt(CGF_EMBER_STACKS)
    if (stacks <= 0) return
    let until = player.persistentData.getLong(CGF_EMBER_UNTIL)
    if (until > 0 && cgfNow(player) > until) {
        player.persistentData.putInt(CGF_EMBER_STACKS, 0)
        return
    }
    if (!cgfIsMelee(event.getSource(), player)) return
    event.setAmount(event.getAmount() * (1.0 + stacks * 0.06))
    try {
        victim.setSecondsOnFire(3)
    } catch (e) {
    }
    player.persistentData.putInt(CGF_EMBER_STACKS, 0)
    player.cooldowns.addCooldown(CGF_EMBER_ECHO_ID, 300)
    player.setStatusMessage('§6[余烬回响] 释放 ' + stacks + ' 层余烬')
}

function cgfAddEmberStack(player) {
    if (player == null) return
    let now = cgfNow(player)
    let nextGain = player.persistentData.getLong(CGF_EMBER_NEXT_GAIN)
    if (nextGain > 0 && now < nextGain) return
    let stacks = player.persistentData.getInt(CGF_EMBER_STACKS)
    if (stacks < 5) stacks++
    player.persistentData.putInt(CGF_EMBER_STACKS, stacks)
    player.persistentData.putLong(CGF_EMBER_UNTIL, now + 200)
    player.persistentData.putLong(CGF_EMBER_NEXT_GAIN, now + 20)
}

function cgfPackHunterDamage(player, event) {
    if (player == null || event == null) return
    let now = cgfNow(player)
    let until = player.persistentData.getLong(CGF_HUNT_UNTIL)
    let stacks = player.persistentData.getInt(CGF_HUNT_STACKS)
    if (stacks <= 0 || (until > 0 && now > until)) {
        player.persistentData.putInt(CGF_HUNT_STACKS, 0)
        return
    }
    event.setAmount(event.getAmount() * (1.0 + stacks * 0.02))
    if (stacks >= 5) {
        event.setAmount(event.getAmount() * 1.20)
        player.persistentData.putInt(CGF_HUNT_STACKS, 0)
        player.setStatusMessage('§a[兽群猎手] 满层猎杀，召唤物下一击强化')
    }
}

function cgfOnLivingHurt(event) {
    try {
        if (event == null || event.isCanceled()) return
        let amount = event.getAmount()
        if (!(amount > 0)) return
        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        let source = event.getSource()
        if (source == null) return

        let attacker = null
        try {
            attacker = source.getActual()
        } catch (e) {
            attacker = null
        }
        if (attacker == null) {
            try {
                attacker = source.getEntity()
            } catch (e) {
                attacker = null
            }
        }

        if (attacker != null && attacker.getId() != victim.getId()) {
            if (attacker.isPlayer()) {
                if (cgfHas(attacker, CGF_EMBER_ECHO_ID)) cgfEmberBurst(attacker, event, victim)
                if (cgfHas(attacker, CGF_HUNTERS_MARK_ID)) {
                    let markOwner = victim.persistentData.getString(CGF_MARK_OWNER)
                    let markUntil = victim.persistentData.getLong(CGF_MARK_UNTIL)
                    if (markOwner === cgfUuid(attacker)
                        && markUntil > 0 && cgfNow(attacker) <= markUntil) {
                        event.setAmount(event.getAmount() * 1.15)
                    }
                }
            } else {
                let owner = cgfOwnerOf(attacker)
                if (owner != null) {
                    if (cgfHas(owner, CGF_BEASTMASTER_COLLAR_ID)) {
                        event.setAmount(event.getAmount() * 1.10)
                    }
                    if (cgfHas(owner, CGF_PACK_HUNTER_ID)) cgfPackHunterDamage(owner, event)
                }
            }
        }

        if (victim.isPlayer()) {
            if (cgfHas(victim, CGF_MOLTEN_WARD_ID)) {
                let isFire = false
                try {
                    isFire = source.is(DamageTypeTags.IS_FIRE)
                } catch (e) {
                    isFire = false
                }
                if (isFire) {
                    let typeText = ''
                    try {
                        typeText = String(source.getType())
                    } catch (e) {
                    }
                    let multiplier = typeText.toLowerCase().indexOf('lava') >= 0 ? 0.5 : 0.7
                    event.setAmount(event.getAmount() * multiplier)
                    if (!victim.cooldowns.isOnCooldown(CGF_MOLTEN_WARD_ID)) {
                        victim.potionEffects.add('minecraft:fire_resistance', 60, 0, false, true)
                        victim.cooldowns.addCooldown(CGF_MOLTEN_WARD_ID, 600)
                    }
                }
            }
            if (cgfHas(victim, CGF_EMBER_ECHO_ID)) {
                let isFire = false
                try {
                    isFire = source.is(DamageTypeTags.IS_FIRE)
                } catch (e) {
                    isFire = false
                }
                if (isFire) cgfAddEmberStack(victim)
            }
        }
    } catch (e) {
        console.log('[补充饰品] LivingHurt 处理失败: ' + e)
    }
}

function cgfOnLivingDeath(event) {
    try {
        if (event == null) return
        let victim = event.getEntity()
        if (victim == null || victim.level == null || victim.level.isClientSide()) return
        let source = event.getSource()
        let attacker = null
        try {
            attacker = source.getActual()
        } catch (e) {
            attacker = null
        }
        if (attacker == null) {
            try {
                attacker = source.getEntity()
            } catch (e) {
                attacker = null
            }
        }
        if (attacker == null) return

        let owner = attacker.isPlayer() ? attacker : cgfOwnerOf(attacker)
        if (owner == null) return
        if (!attacker.isPlayer() && cgfHas(owner, CGF_PACK_HUNTER_ID)) {
            let stacks = owner.persistentData.getInt(CGF_HUNT_STACKS)
            if (stacks < 5) stacks++
            owner.persistentData.putInt(CGF_HUNT_STACKS, stacks)
            owner.persistentData.putLong(CGF_HUNT_UNTIL, cgfNow(owner) + 400)
        }
        if (attacker.isPlayer() && cgfHas(attacker, CGF_HUNTERS_MARK_ID)) {
            let markOwner = victim.persistentData.getString(CGF_MARK_OWNER)
            if (markOwner === cgfUuid(attacker)) {
                victim.persistentData.putString(CGF_MARK_OWNER, '')
                victim.persistentData.putLong(CGF_MARK_UNTIL, 0)
                try {
                    attacker.cooldowns.removeCooldown(CGF_HUNTERS_MARK_ID)
                } catch (e) {
                }
                attacker.setStatusMessage('§a[猎杀宣告] 目标已处决，冷却返还')
            }
        }
    } catch (e) {
        console.log('[补充饰品] LivingDeath 处理失败: ' + e)
    }
}

function cgfOnShieldParried(event) {
    try {
        let player = event == null ? null : event.player
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return
        if (!cgfHas(player, CGF_GUARDIAN_ECHO_ID)) return
        if (player.cooldowns.isOnCooldown(CGF_GUARDIAN_ECHO_ID)) return
        player.potionEffects.add('minecraft:absorption', 100, 0, false, true)
        let allies = player.level.getEntitiesWithin(player.boundingBox.inflate(6))
        for (let target of allies) {
            if (target == null || target.getId() == player.getId()) continue
            if (!target.isLiving() || !target.isAlive()) continue
            if (cgfIsAlly(player, target)) {
                target.potionEffects.add('minecraft:absorption', 60, 0, false, true)
            }
        }
        player.cooldowns.addCooldown(CGF_GUARDIAN_ECHO_ID, 400)
        player.setStatusMessage('§b[守势回响] 盾反护盾已展开')
    } catch (e) {
        console.log('[守势回响] 处理失败: ' + e)
    }
}

function cgfIsMatureCrop(state) {
    try {
        if (state == null) return false
        let isCrop = false
        try {
            isCrop = state.hasTag('minecraft:crops')
        } catch (e) {
            isCrop = false
        }
        if (!isCrop) {
            try {
                isCrop = state.getBlock().hasTag('minecraft:crops')
            } catch (e) {
                isCrop = false
            }
        }
        if (!isCrop) return false
        let property = state.getBlock().getStateDefinition().getProperty('age')
        if (property == null) return false
        let value = state.getValue(property)
        let values = property.getPossibleValues()
        return value >= values.size() - 1
    } catch (e) {
        return false
    }
}

function cgfOnBlockBreak(event) {
    try {
        let player = event == null ? null : event.getPlayer()
        if (player == null || !player.isPlayer() || player.level.isClientSide()) return
        if (!cgfHas(player, CGF_HORN_OF_PLENTY_ID)) return
        let state = event.getState()
        if (!cgfIsMatureCrop(state)) return

        if (Math.random() < 0.15) {
            let item = state.getBlock().asItem()
            if (item != null) player.give(Item.of(item, 1))
        }
        if (Math.random() < 0.10) {
            try {
                event.getLevel().setBlock(event.getPos(), state.getBlock().defaultBlockState(), 3)
            } catch (e) {
                console.log('[丰饶角] 自动补种失败: ' + e)
            }
        }
    } catch (e) {
        console.log('[丰饶角] 处理失败: ' + e)
    }
}

function cgfFindLookTarget(player, range) {
    try {
        let eye = null
        try {
            eye = player.getEyePosition()
        } catch (e) {
            eye = null
        }
        if (eye == null) {
            eye = {
                x: player.getX(),
                y: player.getY() + player.getEyeHeight(),
                z: player.getZ()
            }
        }
        let look = player.getLookAngle()
        let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(range))
        let best = null
        let bestDistance = range
        for (let target of entities) {
            if (target == null || target.getId() == player.getId()) continue
            if (!target.isLiving() || !target.isAlive() || target.isPlayer()) continue
            let dx = target.getX() - eye.x()
            let dy = target.getY() + target.getBbHeight() * 0.5 - eye.y()
            let dz = target.getZ() - eye.z()
            let distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
            if (distance <= 0.001 || distance > range) continue
            let dot = (dx * look.x() + dy * look.y() + dz * look.z()) / distance
            if (dot < 0.88) continue
            if (distance < bestDistance) {
                best = target
                bestDistance = distance
            }
        }
        return best
    } catch (e) {
        return null
    }
}

function cgfUseSanctuary(player, stack) {
    if (player == null || player.level.isClientSide()) return
    if (!cgfHas(player, CGF_SANCTUARY_WARD_ID)) return
    if (player.cooldowns.isOnCooldown(CGF_SANCTUARY_WARD_ID)) {
        player.setStatusMessage('§7[圣所结界] 冷却中')
        return
    }
    let now = cgfNow(player)
    cgfRemoveSanctuaryRange(player)
    let areas = global.CGFSanctuaryAreas
    let kept = []
    for (let area of areas) {
        if (area.owner == null || area.owner.getId() != player.getId()) kept.push(area)
    }
    global.CGFSanctuaryAreas = kept
    global.CGFSanctuaryAreas.push({
        owner: player,
        until: now + CGF_SANCTUARY_DURATION_TICKS
    })
    cgfAddSanctuaryRange(player)
    player.cooldowns.addCooldown(CGF_SANCTUARY_WARD_ID, 1200)
    player.setStatusMessage('§b[圣所结界] 已展开，持续 8 秒')
}

function cgfAddSanctuaryRange(player) {
    try {
        if (player == null || player.server == null) return
        let radius = CGF_SANCTUARY_RADIUS
        let top = radius + 2
        // Dyeing 区域绑定玩家 UUID 并跟随移动；颜色脉冲 8 次共 160 tick 后自动移除。
        player.server.runCommandSilent(
            'dyeing area add color ' + CGF_SANCTUARY_DYEING_ID + ' ' + player.getUuid().toString()
            + ' ' + (-radius) + ' ' + (-radius) + ' ' + (-radius)
            + ' ' + radius + ' ' + top + ' ' + radius
            + ' 50A8E8FF 90D8FFFF 1.0 20 8 remove'
        )
    } catch (e) {
        console.log('[圣所结界] 添加 Dyeing 范围显示失败: ' + e)
    }
}

function cgfRemoveSanctuaryRange(player) {
    try {
        if (player == null || player.server == null) return
        player.server.runCommandSilent(
            'dyeing area remove ' + player.getUuid().toString() + ' ' + CGF_SANCTUARY_DYEING_ID
        )
    } catch (e) {
        console.log('[圣所结界] 移除 Dyeing 范围显示失败: ' + e)
    }
}

function cgfTickSanctuaries() {
    let areas = global.CGFSanctuaryAreas
    if (areas == null || areas.length === 0) return
    let kept = []
    for (let area of areas) {
        let player = area.owner
        if (player == null || !player.isPlayer() || !player.isAlive()
            || player.level == null || player.level.isClientSide()) {
            cgfRemoveSanctuaryRange(player)
            continue
        }
        if (cgfNow(player) >= area.until) {
            cgfRemoveSanctuaryRange(player)
            continue
        }
        kept.push(area)
        try {
            let entities = player.level.getEntitiesWithin(player.boundingBox.inflate(CGF_SANCTUARY_RADIUS))
            for (let target of entities) {
                if (target == null || !target.isLiving() || !target.isAlive()) continue
                if (cgfIsAlly(player, target)) {
                    target.potionEffects.add('minecraft:regeneration', 50, 0, false, true)
                    target.potionEffects.add('minecraft:resistance', 50, 0, false, true)
                } else {
                    target.potionEffects.add('minecraft:slowness', 50, 0, false, true)
                }
            }
            player.level.spawnParticles('minecraft:end_rod', true,
                player.getX(), player.getY() + 0.5, player.getZ(),
                8, 5.0, 0.5, 5.0, 0.02)
        } catch (e) {
            console.log('[圣所结界] 区域结算失败: ' + e)
        }
    }
    global.CGFSanctuaryAreas = kept
}

function cgfUseHuntersMark(player, stack) {
    if (player == null || player.level.isClientSide()) return
    if (!cgfHas(player, CGF_HUNTERS_MARK_ID)) return
    if (player.cooldowns.isOnCooldown(CGF_HUNTERS_MARK_ID)) {
        player.setStatusMessage('§7[猎杀宣告] 冷却中')
        return
    }
    let target = cgfFindLookTarget(player, 28)
    if (target == null) {
        player.setStatusMessage('§7[猎杀宣告] 视线内没有可标记目标')
        return
    }
    target.persistentData.putString(CGF_MARK_OWNER, cgfUuid(player))
    target.persistentData.putLong(CGF_MARK_UNTIL, cgfNow(player) + 200)
    player.cooldowns.addCooldown(CGF_HUNTERS_MARK_ID, 900)
    player.setStatusMessage('§c[猎杀宣告] 已标记目标，持续 10 秒')
}

function cgfUseTerrainWeaver(player, stack) {
    if (player == null || player.level.isClientSide()) return
    if (!cgfHas(player, CGF_TERRAIN_WEAVER_ID)) return
    if (player.cooldowns.isOnCooldown(CGF_TERRAIN_WEAVER_ID)) {
        player.setStatusMessage('§7[地形织者] 冷却中')
        return
    }
    let base = player.blockPosition()
    let yaw = player.yaw * 3.141592653589793 / 180.0
    let dx = -Math.sin(yaw)
    let dz = Math.cos(yaw)
    let server = player.server
    let placed = []
    for (let i = 1; i <= 5; i++) {
        let x = base.getX() + Math.round(dx * i)
        let y = base.getY() - 1
        let z = base.getZ() + Math.round(dz * i)
        placed.push([x, y, z])
        server.runCommandSilent(
            'execute if block ' + x + ' ' + y + ' ' + z + ' minecraft:air'
            + ' run setblock ' + x + ' ' + y + ' ' + z + ' minecraft:light_blue_stained_glass replace')
    }
    player.cooldowns.addCooldown(CGF_TERRAIN_WEAVER_ID, 900)
    player.setStatusMessage('§b[地形织者] 临时平台已生成')
    server.scheduleInTicks(160, () => {
        try {
            for (let pos of placed) {
                server.runCommandSilent(
                    'execute if block ' + pos[0] + ' ' + pos[1] + ' ' + pos[2]
                    + ' minecraft:light_blue_stained_glass run setblock '
                    + pos[0] + ' ' + pos[1] + ' ' + pos[2] + ' minecraft:air replace')
            }
        } catch (e) {
            console.log('[地形织者] 清理平台失败: ' + e)
        }
    })
}

if (typeof registerSkill === 'function') {
    registerSkill(CGF_SANCTUARY_WARD_ID, (event, player, itemStack) => {
        cgfUseSanctuary(player, itemStack)
    })
    registerSkill(CGF_HUNTERS_MARK_ID, (event, player, itemStack) => {
        cgfUseHuntersMark(player, itemStack)
    })
    registerSkill(CGF_TERRAIN_WEAVER_ID, (event, player, itemStack) => {
        cgfUseTerrainWeaver(player, itemStack)
    })
}

ItemEvents.rightClicked(CGF_SANCTUARY_WARD_ID, event => {
    cgfUseSanctuary(event.player, event.item)
})
ItemEvents.rightClicked(CGF_HUNTERS_MARK_ID, event => {
    cgfUseHuntersMark(event.player, event.item)
})
ItemEvents.rightClicked(CGF_TERRAIN_WEAVER_ID, event => {
    cgfUseTerrainWeaver(event.player, event.item)
})

ServerEvents.tick(event => {
    try {
        if (event.server == null) return
        if (event.server.getTickCount() % 20 !== 0) return
        cgfTickSanctuaries()
    } catch (e) {
        console.log('[补充饰品] 圣所低频维护失败: ' + e)
    }
})

ServerEvents.tags('item', event => {
    event.add('skillwheel:skills', [
        'rainbow:sanctuary_ward',
        'rainbow:hunters_mark',
        'rainbow:terrain_weaver'
    ])
    event.add('skillwheel:skills_ui', [
        'rainbow:sanctuary_ward',
        'rainbow:hunters_mark',
        'rainbow:terrain_weaver'
    ])
})

global.CGFCurios = {
    tickPackSigil: cgfTickPackSigil,
    unequipPackSigil: cgfUnequipPackSigil,
    tickDawnRing: cgfTickDawnRing,
    tickDuskRing: cgfTickDuskRing,
    unequipDawnRing: cgfUnequipDawnRing,
    unequipDuskRing: cgfUnequipDuskRing,
    tickStormBarometer: cgfTickStormBarometer,
    unequipStormBarometer: cgfUnequipStormBarometer,
    tickTwoHandedOath: cgfTickTwoHandedOath,
    unequipTwoHandedOath: cgfUnequipTwoHandedOath,
    tickScavengerMagnet: cgfTickScavengerMagnet,
    tickTidalGills: cgfTickTidalGills,
    tickVoidAnchor: cgfTickVoidAnchor,
    onLivingHurt: cgfOnLivingHurt,
    onLivingDeath: cgfOnLivingDeath,
    onShieldParried: cgfOnShieldParried,
    onBlockBreak: cgfOnBlockBreak
}
