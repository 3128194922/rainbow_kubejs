// priority: 0
// 后室巡逻队、撤离增援与 GatewaysJS 挑战门。
// 脚本只读取原生 AI 的目标；不调用 setTarget，不把玩家设为寻路目标。

const BACKROOM_PATROL_CONFIG_PATH = 'kubejs/config/backroom/patrols.json'
const BACKROOM_PATROL_STATE_KEY = 'rainbow_backroom_patrols'
const BACKROOM_PATROL_PORTAL_PREFIX = 'rainbow:backroom_portal_'
const BACKROOM_PATROL_TEAM_ID = 'backroom_mobs'
const BACKROOM_PATROL_TAU = 6.283185307179586
const BACKROOM_PATROL_FALLBACK = {
  normalPatrol: {
    firstSpawnDelayTicks: 1200,
    cooldownTicks: 6000,
    retryTicks: 200,
    squadSize: 3,
    spawnMinDistance: 20,
    spawnMaxDistance: 32,
    maxLifetimeTicks: 2400,
    profileWeights: { mixed_standard: 1 }
  },
  extractionPatrol: {
    startDelayTicks: 400,
    cooldownTicks: 200,
    retryTicks: 40,
    squadSize: 3,
    maxActiveEntities: 24,
    spawnMinDistance: 20,
    spawnMaxDistance: 32,
    maxLifetimeTicks: 200,
    profileWeights: { mixed_standard: 1 },
    phases: []
  },
  profiles: [],
  portals: { spawnMinDistance: 2.5, spawnMaxDistance: 8.0, leashSafetyMargin: 16, leashRange: 1024, profiles: [] }
}

let backroomPatrolConfigErrors = {}

function backroomPatrolLog(key, error) {
    let now = Date.now()
    if (backroomPatrolConfigErrors[key] != null && now - backroomPatrolConfigErrors[key] < 60000) return
    backroomPatrolConfigErrors[key] = now
    console.log('[后室巡逻队] ' + key + ': ' + error)
}

function backroomPatrolLoadConfig() {
    try {
        let parsed = JsonIO.read(BACKROOM_PATROL_CONFIG_PATH)
        if (parsed == null) return BACKROOM_PATROL_FALLBACK
        return parsed
    } catch (error) {
        backroomPatrolLog('读取配置', error)
        return BACKROOM_PATROL_FALLBACK
    }
}

const BACKROOM_PATROL_CONFIG = backroomPatrolLoadConfig()

function backroomPatrolNumber(value, fallback) {
    let parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
}

function backroomPatrolState(level) {
    let data = level.persistentData
    if (!data.contains(BACKROOM_PATROL_STATE_KEY)) data.put(BACKROOM_PATROL_STATE_KEY, new CompoundTag())
    return data.getCompound(BACKROOM_PATROL_STATE_KEY)
}

function backroomPatrolRun(player, now) {
    if (BackroomRunData == null || player == null || !player.isAlive() || player.isCreative() || player.isSpectator()) {
        return null
    }
    if (String(player.getLevel().dimension) != 'backroomroguelike:backroom') return null
    let run = BackroomRunData.get(player.getLevel()).get(player.uuid)
    if (run == null) return null
    let state = String(run.state())
    if (state != 'ACTIVE' && state != 'ENTERING') return null
    let enteredAt = Number(run.enteredAt())
    let deadlineAt = Number(run.deadlineAt())
    if (!Number.isFinite(enteredAt) || enteredAt <= 0 || !Number.isFinite(deadlineAt) || now >= deadlineAt) return null
    return { id: String(enteredAt), elapsedTicks: Math.max(0, Math.floor((now - enteredAt) / 50)) }
}

function backroomPatrolIsExtractionGateway(gatewayId) {
    return typeof gatewayId === 'string' && gatewayId.indexOf(BACKROOM_PATROL_PORTAL_PREFIX) === 0
}

// GatewaysJS 动态门在 waveEntitySpawned 中可能返回 gatewayId=unknown；按门实体 UUID 与本次撤离状态对账。
global.backroomGatewayIsBackroomPortal = function (gatewayEntity) {
    try {
        if (gatewayEntity == null) return false
        let portalUuid = String(gatewayEntity.uuid)
        let owner = String(gatewayEntity.getSummonerUuid())
        if (portalUuid == '' || owner == '' || owner == 'null') return false
        let state = backroomPatrolState(gatewayEntity.serverLevel).getCompound(owner)
        return state.getBoolean('PortalSpawned') && state.getString('PortalUuid') == portalUuid
    } catch (error) {
        backroomPatrolLog('识别动态挑战门', error)
        return false
    }
}

function backroomPatrolWeightedChoice(entries, weights, fallbackId) {
    if (entries == null || entries.length == 0) return null
    let total = 0
    let resolved = []
    if (weights != null) {
        for (let id in weights) {
            let weight = backroomPatrolNumber(weights[id], 0)
            if (weight <= 0) continue
            for (let entry of entries) {
                if (entry != null && String(entry.id) == String(id)) {
                    resolved.push({ entry: entry, weight: weight })
                    total += weight
                    break
                }
            }
        }
    } else {
        for (let entry of entries) {
            if (entry == null) continue
            let weight = backroomPatrolNumber(entry.weight, 1)
            if (weight <= 0) continue
            resolved.push({ entry: entry, weight: weight })
            total += weight
        }
    }
    if (total <= 0 || resolved.length == 0) {
        if (fallbackId == null) return null
        for (let entry of entries) {
            if (entry != null && String(entry.id) == String(fallbackId)) return entry
        }
        return entries[0]
    }
    let roll = Math.random() * total
    for (let item of resolved) {
        roll -= item.weight
        if (roll < 0) return item.entry
    }
    return resolved[resolved.length - 1].entry
}

function backroomPatrolFindProfile(profiles, id) {
    for (let profile of profiles) {
        if (profile != null && String(profile.id) == String(id)) return profile
    }
    return null
}

function backroomPatrolSelectProfile(section) {
    let profiles = BACKROOM_PATROL_CONFIG.profiles
    let fallbackId = null
    if (section != null && section.profileWeights != null) {
        for (let id in section.profileWeights) {
            fallbackId = id
            break
        }
    }
    return backroomPatrolWeightedChoice(profiles, section == null ? null : section.profileWeights, fallbackId)
}

// 同一队按随机顺序轮转配置成员，保证 3 人队包含骷髅、僵尸、小僵尸各一只，6 人队各两只。
function backroomPatrolBuildSquad(profile, squadSize) {
    let pool = []
    if (profile == null || profile.members == null) return pool
    for (let member of profile.members) {
        if (member == null) continue
        if (backroomPatrolNumber(member.weight, 1) <= 0) continue
        pool.push(member)
    }
    if (pool.length == 0) return pool
    for (let index = pool.length - 1; index > 0; index--) {
        let swapIndex = Math.floor(Math.random() * (index + 1))
        let temp = pool[index]
        pool[index] = pool[swapIndex]
        pool[swapIndex] = temp
    }
    let squad = []
    for (let index = 0; index < squadSize; index++) squad.push(pool[index % pool.length])
    return squad
}

function backroomPatrolStandable(level, pos) {
    if (!level.hasChunkAt(pos)) return false
    let supportPos = new BlockPos(pos.x, pos.y - 1, pos.z)
    let support = level.getBlockState(supportPos)
    if (support.getFluidState() != null && !support.getFluidState().isEmpty()) return false
    if (!support.isFaceSturdy(level, supportPos, Direction.UP)) return false
    return level.getBlockState(pos).isAir() && level.getBlockState(pos.above()).isAir()
}

function backroomPatrolEntitySafe(level, entity) {
    let box = entity.getBoundingBox()
    let feetY = Math.floor(Number(entity.y))
    if (feetY <= level.getMinBuildHeight() || Number(box.maxY) >= level.getMaxBuildHeight()) return false
    return level.noCollision(entity, box) && !level.containsAnyLiquid(box)
}

function backroomPatrolUnseen(level, player, x, y, z, probe) {
    if (probe == null) return true
    probe.setPos(x, y, z)
    let dx = x - Number(player.x)
    let dz = z - Number(player.z)
    let distance = Math.sqrt(dx * dx + dz * dz)
    if (distance <= 0.001) return false
    let look = player.getLookAngle()
    let dot = (dx * Number(look.x()) + dz * Number(look.z())) / distance
    if (dot > 0.15 && player.hasLineOfSight(probe)) return false
    return !player.hasLineOfSight(probe)
}

function backroomPatrolProbe(level, player) {
    try {
        let probe = level.createEntity('minecraft:marker')
        if (probe != null) {
            probe.setPos(player.x, player.y, player.z)
            return probe
        }
    } catch (error) {
        backroomPatrolLog('创建可见性探针', error)
    }
    return null
}

function backroomPatrolFindGroup(level, player, section) {
    let minDistance = backroomPatrolNumber(section.spawnMinDistance, 20)
    let maxDistance = backroomPatrolNumber(section.spawnMaxDistance, 32)
    let squadSize = Math.max(1, Math.floor(backroomPatrolNumber(section.squadSize, 3)))
    let px = Number(player.x)
    let py = Math.floor(Number(player.y))
    let pz = Number(player.z)
    let probe = backroomPatrolProbe(level, player)
    try {
        for (let attempt = 0; attempt < 128; attempt++) {
            let angle = Math.random() * BACKROOM_PATROL_TAU
            let radius = minDistance + Math.random() * Math.max(0.01, maxDistance - minDistance)
            let anchorX = Math.floor(px + Math.cos(angle) * radius)
            let anchorZ = Math.floor(pz + Math.sin(angle) * radius)
            let anchorY = null
            for (let dy = -4; dy <= 4; dy++) {
                let candidate = new BlockPos(anchorX, py + dy, anchorZ)
                if (!backroomPatrolStandable(level, candidate)) continue
                if (!backroomPatrolUnseen(level, player, candidate.x + 0.5, candidate.y, candidate.z + 0.5, probe)) continue
                anchorY = candidate.y
                break
            }
            if (anchorY == null) continue
            let positions = [{ x: anchorX, y: anchorY, z: anchorZ }]
            for (let slot = 1; slot < squadSize; slot++) {
                let placed = false
                for (let localAttempt = 0; localAttempt < 24; localAttempt++) {
                    let localAngle = Math.random() * BACKROOM_PATROL_TAU
                    let localRadius = 1 + Math.random() * 2.5
                    let x = Math.floor(anchorX + 0.5 + Math.cos(localAngle) * localRadius)
                    let z = Math.floor(anchorZ + 0.5 + Math.sin(localAngle) * localRadius)
                    for (let dy = -2; dy <= 2; dy++) {
                        let candidate = new BlockPos(x, anchorY + dy, z)
                        if (!backroomPatrolStandable(level, candidate)) continue
                        if (!backroomPatrolUnseen(level, player, candidate.x + 0.5, candidate.y, candidate.z + 0.5, probe)) continue
                        let duplicate = false
                        for (let existing of positions) {
                            if (existing.x == candidate.x && existing.y == candidate.y && existing.z == candidate.z) duplicate = true
                        }
                        if (duplicate) continue
                        positions.push({ x: candidate.x, y: candidate.y, z: candidate.z })
                        placed = true
                        break
                    }
                    if (placed) break
                }
                if (!placed) {
                    positions = []
                    break
                }
            }
            if (positions.length == squadSize) {
                let endX = px * 2.0 - (anchorX + 0.5)
                let endZ = pz * 2.0 - (anchorZ + 0.5)
                let directionX = endX - (anchorX + 0.5)
                let directionZ = endZ - (anchorZ + 0.5)
                let length = Math.sqrt(directionX * directionX + directionZ * directionZ)
                if (length < 0.001) continue
                return {
                    positions: positions,
                    route: {
                        startX: anchorX + 0.5,
                        startZ: anchorZ + 0.5,
                        endX: endX,
                        endZ: endZ,
                        dirX: directionX / length,
                        dirZ: directionZ / length
                    }
                }
            }
        }
    } finally {
        if (probe != null) probe.discard()
    }
    return null
}

function backroomPatrolApplyEquipment(entity, equipment) {
    if (equipment == null) return
    for (let slot in equipment) {
        try {
            let spec = equipment[slot]
            let stack
            if (typeof spec === 'string') {
                stack = Item.of(spec)
            } else if (spec != null) {
                if (spec.nbt != null) stack = Item.of(String(spec.item), String(spec.nbt))
                else stack = Item.of(String(spec.item))
                if (spec.enchantments != null) {
                    for (let enchantmentId in spec.enchantments) {
                        stack.enchant(String(enchantmentId), Math.max(1, Math.floor(backroomPatrolNumber(spec.enchantments[enchantmentId], 1))))
                    }
                }
            }
            if (stack != null && !stack.isEmpty()) entity.setItemSlot(String(slot), stack)
        } catch (error) {
            backroomPatrolLog('装备配置 ' + slot, error)
        }
    }
}

function backroomPatrolApplyAttributes(entity, attributes) {
    if (attributes == null) return
    for (let attributeId in attributes) {
        try {
            let instance = entity.getAttribute(String(attributeId))
            if (instance != null) instance.setBaseValue(backroomPatrolNumber(attributes[attributeId], instance.getValue()))
        } catch (error) {
            backroomPatrolLog('属性配置 ' + attributeId, error)
        }
    }
}

function backroomPatrolApplyElite(entity, member) {
    try {
        if (MiniBossApi == null) return
        let powers = member == null ? null : member.powers
        let added = 0
        // 明确配置词条时只写入这些词条，避免先随机转化再清空留下属性或效果副作用。
        // 巡逻队强制全部转为 MiniBoss，配置里漏写 miniboss 也不会退化为普通怪。
        MiniBossApi.clear(entity)
        if (powers != null) {
            for (let power of powers) {
                if (power == null) continue
                if (MiniBossApi.addPower(entity, String(power.id),
                    Math.max(1, Math.floor(backroomPatrolNumber(power.level, 1))))) added++
            }
        }
        if (added == 0) {
            global.convertToMiniBoss(entity)
        }
    } catch (error) {
        backroomPatrolLog('精英词条', error)
    }
}

// 与血月精英一致的 Dyeing 滚动护甲特效；必须在实体 spawn 后调用才能按 UUID 命中。
function backroomPatrolApplyDyeing(entity) {
    try {
        if (typeof global !== 'undefined' && typeof global.applyMiniBossDyeing === 'function') {
            global.applyMiniBossDyeing(entity)
        }
    } catch (error) {
        backroomPatrolLog('精英特效', error)
    }
}

function backroomPatrolApplyLoadout(entity, member) {
    backroomPatrolApplyEquipment(entity, member.equipment)
    backroomPatrolApplyAttributes(entity, member.attributes)
    backroomPatrolApplyElite(entity, member)
    try {
        entity.setHealth(entity.getMaxHealth())
    } catch (error) {
        backroomPatrolLog('重置生命值', error)
    }
}

function backroomPatrolSpawnSquad(level, player, run, kind, state, target, sectionOverride) {
    let section = sectionOverride != null
        ? sectionOverride
        : (kind == 'extraction' ? BACKROOM_PATROL_CONFIG.extractionPatrol : BACKROOM_PATROL_CONFIG.normalPatrol)
    if (section == null) return false
    let profile = backroomPatrolSelectProfile(section)
    if (profile == null) {
        backroomPatrolLog('巡逻配置', '没有可用 profile')
        return false
    }
    let group = backroomPatrolFindGroup(level, player, section)
    if (group == null) return false
    let squadSize = Math.max(1, Math.floor(backroomPatrolNumber(section.squadSize, 3)))
    let squadMembers = backroomPatrolBuildSquad(profile, squadSize)
    if (squadMembers.length == 0) return false
    let expiresAt = Number(level.getTime()) + backroomPatrolNumber(section.maxLifetimeTicks, 2400)
    let spawned = 0
    for (let index = 0; index < squadSize; index++) {
        let member = squadMembers[index]
        if (member == null) continue
        let entity = null
        try {
            entity = level.createEntity(String(member.entity))
            if (entity == null) throw new Error('无法创建 ' + member.entity)
            let position = group.positions[index]
            entity.setPos(position.x + 0.5, position.y, position.z + 0.5)
            if (!backroomPatrolEntitySafe(level, entity)) {
                entity.discard()
                continue
            }
            let spawnBlock = new BlockPos(position.x, position.y, position.z)
            ForgeEventFactory.onFinalizeSpawn(entity, level, level.getCurrentDifficultyAt(spawnBlock), MobSpawnType.EVENT, null, null)
            if (member.baby === true) {
                try {
                    entity.setNbt('{IsBaby:1b}')
                    entity.setPos(position.x + 0.5, position.y, position.z + 0.5)
                } catch (babyError) {
                    backroomPatrolLog('小僵尸形态', babyError)
                }
            }
            if (!backroomPatrolEntitySafe(level, entity)) {
                entity.discard()
                continue
            }
            backroomPatrolApplyLoadout(entity, member)
            entity.setPersistenceRequired()
            let data = entity.persistentData
            data.putBoolean('backroomPatrolEntity', true)
            data.putString('backroomPatrolOwner', String(player.uuid))
            data.putString('backroomPatrolRun', run.id)
            data.putString('backroomPatrolKind', kind)
            data.putString('backroomPatrolAttempt', String(state.getLong('Attempt')))
            data.putBoolean('backroomPatrolBaby', member.baby === true)
            data.putLong('backroomPatrolExpiresAt', expiresAt)
            data.putDouble('backroomPatrolDirX', group.route.dirX)
            data.putDouble('backroomPatrolDirZ', group.route.dirZ)
            data.putDouble('backroomPatrolEndX', group.route.endX)
            data.putDouble('backroomPatrolEndZ', group.route.endZ)
            data.putDouble('backroomPatrolAnchorX', group.route.startX)
            data.putDouble('backroomPatrolAnchorZ', group.route.startZ)
            if (kind == 'extraction' && target != null) {
                data.putDouble('backroomPatrolTargetX', Number(target.getX()) + 0.5)
                data.putDouble('backroomPatrolTargetY', Number(target.getY()) + 0.5)
                data.putDouble('backroomPatrolTargetZ', Number(target.getZ()) + 0.5)
            }
            if (typeof global !== 'undefined' && typeof global.backroomMobTeamJoin === 'function') {
                global.backroomMobTeamJoin(level.getServer(), entity)
            }
            entity.spawn()
            if (level.getEntity(UUID.fromString(String(entity.uuid))) != null) {
                backroomPatrolApplyDyeing(entity)
                spawned++
            }
            else entity.discard()
        } catch (error) {
            if (entity != null) entity.discard()
            backroomPatrolLog('生成成员', error)
        }
    }
    return spawned > 0
}

function backroomPatrolFindRouteFloor(level, x, y, z) {
    let best = null
    let bestScore = Number.MAX_VALUE
    for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
            for (let dy = -2; dy <= 2; dy++) {
                let pos = new BlockPos(x + dx, y + dy, z + dz)
                if (!backroomPatrolStandable(level, pos)) continue
                let score = dx * dx + dz * dz + dy * dy * 2
                if (score < bestScore) {
                    best = pos
                    bestScore = score
                }
            }
        }
    }
    return best
}

function backroomPatrolAdvance(level, entity) {
    try {
        if (!entity.isAlive()) return
        if (entity.getTarget() != null) return
        let data = entity.persistentData
        let navigation = entity.getNavigation()
        let kind = data.getString('backroomPatrolKind')
        if (kind == 'extraction') {
            let targetX = data.getDouble('backroomPatrolTargetX')
            let targetY = data.getDouble('backroomPatrolTargetY')
            let targetZ = data.getDouble('backroomPatrolTargetZ')
            let dx = targetX - Number(entity.x)
            let dz = targetZ - Number(entity.z)
            if (dx * dx + dz * dz <= 4.0) {
                navigation.stop()
                return
            }
            navigation.moveTo(targetX, targetY, targetZ, 1.0)
            return
        }
        let dirX = data.getDouble('backroomPatrolDirX')
        let dirZ = data.getDouble('backroomPatrolDirZ')
        let endX = data.getDouble('backroomPatrolEndX')
        let endZ = data.getDouble('backroomPatrolEndZ')
        let remaining = (endX - Number(entity.x)) * dirX + (endZ - Number(entity.z)) * dirZ
        if (remaining <= 2.0) {
            navigation.stop()
            return
        }
        let routeX = data.getDouble('backroomPatrolWaypointX')
        let routeY = data.getDouble('backroomPatrolWaypointY')
        let routeZ = data.getDouble('backroomPatrolWaypointZ')
        let hasWaypoint = data.getBoolean('backroomPatrolHasWaypoint')
        let waypointDistance = hasWaypoint
            ? (routeX - Number(entity.x)) * (routeX - Number(entity.x)) + (routeZ - Number(entity.z)) * (routeZ - Number(entity.z))
            : Number.MAX_VALUE
        if (!hasWaypoint || waypointDistance <= 4.0) {
            let step = Math.min(6.0, remaining)
            let proposedX = Math.floor(Number(entity.x) + dirX * step)
            let proposedZ = Math.floor(Number(entity.z) + dirZ * step)
            let floor = backroomPatrolFindRouteFloor(level, proposedX, Math.floor(Number(entity.y)), proposedZ)
            if (floor == null) {
                navigation.stop()
                return
            }
            routeX = floor.x + 0.5
            routeY = floor.y
            routeZ = floor.z + 0.5
            data.putDouble('backroomPatrolWaypointX', routeX)
            data.putDouble('backroomPatrolWaypointY', routeY)
            data.putDouble('backroomPatrolWaypointZ', routeZ)
            data.putBoolean('backroomPatrolHasWaypoint', true)
        }
        navigation.moveTo(routeX, routeY, routeZ, 1.0)
    } catch (error) {
        backroomPatrolLog('巡逻寻路', error)
    }
}

function backroomPatrolDiscardEntity(entity) {
    try {
        if (entity != null && entity.isAlive()) entity.discard()
    } catch (error) {
        backroomPatrolLog('清理实体', error)
    }
}

function backroomPatrolCleanupOwner(level, owner) {
    let removed = []
    for (let entity of level.entities) {
        try {
            let data = entity.persistentData
            if (data.getString('backroomPatrolOwner') == owner ||
                data.getString('backroomPortalOwner') == owner ||
                data.getString('backroomPortalMobOwner') == owner) {
                removed.push(entity)
            }
        } catch (error) {
            backroomPatrolLog('扫描清理', error)
        }
    }
    for (let entity of removed) backroomPatrolDiscardEntity(entity)
}

function backroomPatrolCleanupAttempt(level, owner, attempt) {
    let removed = []
    for (let entity of level.entities) {
        try {
            let data = entity.persistentData
            let entityAttempt = String(data.getLong('backroomPatrolAttempt'))
            if (data.getString('backroomPatrolOwner') == owner &&
                data.getString('backroomPatrolKind') == 'extraction' &&
                entityAttempt != String(attempt)) removed.push(entity)
            if (data.getString('backroomPortalOwner') == owner &&
                String(data.getLong('backroomPortalAttempt')) != String(attempt)) removed.push(entity)
            if (data.getString('backroomPortalMobOwner') == owner &&
                String(data.getLong('backroomPortalMobAttempt')) != String(attempt)) removed.push(entity)
        } catch (error) {
            backroomPatrolLog('按尝试清理', error)
        }
    }
    for (let entity of removed) backroomPatrolDiscardEntity(entity)
}

function backroomPatrolPortalClearance(level, x, y, z, width, height) {
    let half = Math.max(0, Math.ceil(width / 2.0))
    for (let dx = -half; dx <= half; dx++) {
        for (let dz = -half; dz <= half; dz++) {
            let support = new BlockPos(x + dx, y - 1, z + dz)
            if (!level.hasChunkAt(support)) return false
            let supportState = level.getBlockState(support)
            if (supportState.getFluidState() != null && !supportState.getFluidState().isEmpty()) return false
            if (!supportState.isFaceSturdy(level, support, Direction.UP)) return false
            for (let dy = 0; dy < Math.max(2, Math.ceil(height)); dy++) {
                if (!level.getBlockState(new BlockPos(x + dx, y + dy, z + dz)).isAir()) return false
            }
        }
    }
    return true
}

function backroomPatrolTryPortalMobAt(level, entity, x, baseY, z) {
    for (let dy = -5; dy <= 5; dy++) {
        let pos = new BlockPos(x, baseY + dy, z)
        if (!backroomPatrolStandable(level, pos)) continue
        entity.setPos(x + 0.5, pos.y, z + 0.5)
        if (backroomPatrolEntitySafe(level, entity)) return pos
    }
    return null
}

// 挑战门波次怪只能落在撤离点 3×3 区块的外围 8 个区块，严禁回到电台所在中心区块。
function backroomPatrolFindPortalMobPos(level, entity, extractionPos) {
    let centerChunkX = Math.floor(Number(extractionPos.getX()) / 16.0)
    let centerChunkZ = Math.floor(Number(extractionPos.getZ()) / 16.0)
    let baseY = Math.floor(Number(extractionPos.getY()))
    for (let attempt = 0; attempt < 192; attempt++) {
        let offsetX = Math.floor(Math.random() * 3) - 1
        let offsetZ = Math.floor(Math.random() * 3) - 1
        if (offsetX == 0 && offsetZ == 0) continue
        let chunkX = centerChunkX + offsetX
        let chunkZ = centerChunkZ + offsetZ
        let x = chunkX * 16 + 1 + Math.floor(Math.random() * 14)
        let z = chunkZ * 16 + 1 + Math.floor(Math.random() * 14)
        if (!BackroomRunManager.isInExtractionOuterZone(extractionPos, x, z)) continue
        let pos = backroomPatrolTryPortalMobAt(level, entity, x, baseY, z)
        if (pos != null) return pos
    }
    // 极端情况下做一次确定性兜底扫描；所有候选仍必须属于外围 8 区块。
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
        for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
            if (offsetX == 0 && offsetZ == 0) continue
            let chunkX = centerChunkX + offsetX
            let chunkZ = centerChunkZ + offsetZ
            for (let localX = 1; localX <= 14; localX += 2) {
                for (let localZ = 1; localZ <= 14; localZ += 2) {
                    let x = chunkX * 16 + localX
                    let z = chunkZ * 16 + localZ
                    if (!BackroomRunManager.isInExtractionOuterZone(extractionPos, x, z)) continue
                    let pos = backroomPatrolTryPortalMobAt(level, entity, x, baseY, z)
                    if (pos != null) return pos
                }
            }
        }
    }
    return null
}

function backroomPatrolFindPortalPos(level, player, extractionPos, profile) {
    let config = BACKROOM_PATROL_CONFIG.portals
    let minDistance = backroomPatrolNumber(config.spawnMinDistance, 2.5)
    let maxDistance = backroomPatrolNumber(config.spawnMaxDistance, 8.0)
    let size = String(profile.size == null ? 'small' : profile.size)
    let width = size == 'large' ? 2.5 : (size == 'medium' ? 2.0 : 1.0)
    let height = size == 'large' ? 5.5 : (size == 'medium' ? 4.0 : 2.0)
    let centerX = Number(extractionPos.getX()) + 0.5
    let centerZ = Number(extractionPos.getZ()) + 0.5
    for (let attempt = 0; attempt < 160; attempt++) {
        let angle = Math.random() * BACKROOM_PATROL_TAU
        let radius = minDistance + Math.random() * Math.max(0.01, maxDistance - minDistance)
        let x = Math.floor(centerX + Math.cos(angle) * radius)
        let z = Math.floor(centerZ + Math.sin(angle) * radius)
        let px = Math.floor(Number(player.x))
        let pz = Math.floor(Number(player.z))
        if (Math.abs(x - px) <= 1 && Math.abs(z - pz) <= 1) continue
        for (let dy = -3; dy <= 4; dy++) {
            let y = Math.floor(Number(player.y)) + dy
            if (!backroomPatrolPortalClearance(level, x, y, z, width, height)) continue
            return new BlockPos(x, y, z)
        }
    }
    return null
}

function backroomPatrolSpawnPortal(level, player, extractionPos, state) {
    let portalConfig = BACKROOM_PATROL_CONFIG.portals
    let profile = backroomPatrolWeightedChoice(portalConfig.profiles, null, null)
    if (profile == null) return null
    let gatewayId = BACKROOM_PATROL_PORTAL_PREFIX + String(profile.id)
    if (!Gateway.exists(gatewayId)) {
        backroomPatrolLog('挑战门未注册', gatewayId)
        return null
    }
    let pos = backroomPatrolFindPortalPos(level, player, extractionPos, profile)
    if (pos == null) return null
    let portal = null
    try {
        portal = Gateway.builder(gatewayId)
            .pos(Number(pos.getX()) + 0.5, Number(pos.getY()), Number(pos.getZ()) + 0.5)
            .summoner(player)
            .spawn(level)
    } catch (error) {
        backroomPatrolLog('生成挑战门', error)
        return null
    }
    if (portal == null) return null
    portal.persistentData.putString('backroomPortalOwner', String(player.uuid))
    portal.persistentData.putLong('backroomPortalAttempt', state.getLong('Attempt'))
    state.putString('PortalUuid', String(portal.uuid))
    state.putDouble('PortalX', Number(portal.x))
    state.putDouble('PortalY', Number(portal.y))
    state.putDouble('PortalZ', Number(portal.z))
    return portal
}

// 3×3 区块从电台所在中心区块任一角到最远外角最多 32√2 格；再加传送门偏移与移动余量，避免拉脱关门。
function backroomPatrolPortalMinimumLeashRange(portalConfig) {
    let portalOffset = Math.max(
        Math.abs(backroomPatrolNumber(portalConfig.spawnMinDistance, 2.5)),
        Math.abs(backroomPatrolNumber(portalConfig.spawnMaxDistance, 8.0))
    )
    let safetyMargin = Math.max(0, backroomPatrolNumber(portalConfig.leashSafetyMargin, 16))
    return Math.ceil(32.0 * 1.4142135623730951 + portalOffset + safetyMargin)
}

function backroomPatrolPortalLeashRange(portalConfig, spawnRange) {
    let configured = Math.max(spawnRange, backroomPatrolNumber(portalConfig.leashRange, 1024))
    let required = backroomPatrolPortalMinimumLeashRange(portalConfig)
    if (configured < required) {
        backroomPatrolLog('提升挑战门防脱战范围', '配置=' + configured + '，按外围刷怪距离提升到=' + required)
        return required
    }
    return configured
}

function backroomPatrolRegisterPortals() {
    let portalConfig = BACKROOM_PATROL_CONFIG.portals
    if (portalConfig == null || portalConfig.profiles == null) return
    let spawnRange = Math.max(1, backroomPatrolNumber(portalConfig.spawnRange, 8))
    let leashRange = backroomPatrolPortalLeashRange(portalConfig, spawnRange)
    for (let profile of portalConfig.profiles) {
        if (profile == null || profile.id == null) continue
        try {
            let gatewayId = BACKROOM_PATROL_PORTAL_PREFIX + String(profile.id)
            let builder = Gateway.customBuilder(gatewayId)
                .name(String(profile.name == null ? profile.id : profile.name))
                .tooltipText(String(profile.tooltip == null ? '后室挑战门' : profile.tooltip))
                .size(String(profile.size == null ? 'small' : profile.size))
                .color(backroomPatrolNumber(profile.color, 9133302))
                .bossEvent('name_plate', false)
                .spawnAlgorithm('inward_spiral')
                // 后室入口门不提供奖励、失败效果或怪物原生物品掉落；超大 leash 防止玩家拉扯导致门失败。
                .rules(spawnRange, leashRange, true, false, true, true, true, 2, 0, 0)
            let waves = profile.waves
            if (waves == null || waves.length == 0) throw new Error('至少需要一波怪物')
            for (let waveConfig of waves) {
                builder.addWave(wave => {
                    if (waveConfig.mobs != null) {
                        for (let mob of waveConfig.mobs) {
                            if (mob != null) wave.addEntity(String(mob.entity), Math.max(1, Math.floor(backroomPatrolNumber(mob.count, 1))))
                        }
                    }
                    wave.setupTime(Math.max(0, Math.floor(backroomPatrolNumber(waveConfig.setupTime, 10))))
                    wave.maxTime(Math.max(20, Math.floor(backroomPatrolNumber(waveConfig.maxTime, 3600))))
                })
            }
            builder.register()
        } catch (error) {
            backroomPatrolLog('注册挑战门 ' + profile.id, error)
        }
    }
}

// 按音乐波段配置切换撤离阶段：普通段、第一次副歌(42-57.5s)、终章高潮(100.5-127.5s)。
function backroomPatrolExtractionPhase(elapsedTicks) {
    let base = BACKROOM_PATROL_CONFIG.extractionPatrol
    if (base == null) return null
    let phases = base.phases
    if (phases != null) {
        for (let phase of phases) {
            if (phase == null) continue
            let startTicks = backroomPatrolNumber(phase.startTicks, -1)
            let endTicks = backroomPatrolNumber(phase.endTicks, -1)
            if (startTicks < 0 || endTicks <= startTicks) continue
            if (elapsedTicks < startTicks || elapsedTicks >= endTicks) continue
            let section = {}
            for (let key in base) section[key] = base[key]
            if (phase.cooldownTicks != null) section.cooldownTicks = phase.cooldownTicks
            if (phase.retryTicks != null) section.retryTicks = phase.retryTicks
            if (phase.squadSize != null) section.squadSize = phase.squadSize
            if (phase.spawnMinDistance != null) section.spawnMinDistance = phase.spawnMinDistance
            if (phase.spawnMaxDistance != null) section.spawnMaxDistance = phase.spawnMaxDistance
            if (phase.maxLifetimeTicks != null) section.maxLifetimeTicks = phase.maxLifetimeTicks
            if (phase.profileWeights != null) section.profileWeights = phase.profileWeights
            return {
                phaseId: String(phase.id == null ? 'phase' : phase.id),
                section: section,
                climax: phase.climax === true
            }
        }
    }
    return { phaseId: 'base', section: base, climax: false }
}

function backroomPatrolTick(level) {
    let tick = Number(level.getTime())
    if (!Number.isFinite(tick)) return
    let now = Date.now()
    let root = backroomPatrolState(level)
    let online = {}
    for (let player of level.players) {
        try {
            let run = backroomPatrolRun(player, now)
            if (run == null) continue
            let owner = String(player.uuid)
            let state = root.getCompound(owner)
            if (state.getString('Run') != run.id) {
                state = new CompoundTag()
                state.putString('Run', run.id)
                state.putLong('NextNormal', run.elapsedTicks + backroomPatrolNumber(BACKROOM_PATROL_CONFIG.normalPatrol.firstSpawnDelayTicks, 1200))
                state.putLong('Attempt', 0)
                state.putLong('ExtractionStartTick', 0)
                state.putLong('ExtractionReadyAt', 0)
                state.putLong('NextExtraction', 0)
                state.putString('ExtractionPhase', '')
                state.putBoolean('ExtractionClimax', false)
                state.putBoolean('PortalSpawned', false)
                state.putString('PortalUuid', '')
                root.put(owner, state)
            }
            online[owner] = { player: player, run: run, state: state }
        } catch (error) {
            backroomPatrolLog('读取玩家状态', error)
        }
    }
    let normalCounts = {}
    let extractionCounts = {}
    let expired = []
    for (let entity of level.entities) {
        try {
            let data = entity.persistentData
            let owner = data.getString('backroomPatrolOwner')
            if (owner != '') {
                let info = online[owner]
                if (info == null) {
                    expired.push(entity)
                    continue
                }
                let kind = data.getString('backroomPatrolKind')
                if (data.getLong('backroomPatrolExpiresAt') <= tick) {
                    // 撤离巡逻正在交战时不按寿命清理，避免玩家打到一半怪物突然消失。
                    let engagedExtraction = kind == 'extraction' && entity.getTarget() != null
                    if (!engagedExtraction) {
                        expired.push(entity)
                        continue
                    }
                }
                if (kind == 'extraction' &&
                    String(data.getString('backroomPatrolAttempt')) != String(info.state.getLong('Attempt'))) {
                    expired.push(entity)
                    continue
                }
                if (data.getString('backroomPatrolRun') != info.run.id) {
                    expired.push(entity)
                    continue
                }
                if (kind == 'extraction') extractionCounts[owner] = (extractionCounts[owner] || 0) + 1
                else normalCounts[owner] = (normalCounts[owner] || 0) + 1
                continue
            }
            let portalOwner = data.getString('backroomPortalOwner')
            if (portalOwner != '') {
                let info = online[portalOwner]
                if (info == null || data.getLong('backroomPortalAttempt') != info.state.getLong('Attempt')) expired.push(entity)
                continue
            }
            let portalMobOwner = data.getString('backroomPortalMobOwner')
            if (portalMobOwner != '') {
                let info = online[portalMobOwner]
                if (info == null || data.getLong('backroomPortalMobAttempt') != info.state.getLong('Attempt')) expired.push(entity)
            }
        } catch (error) {
            backroomPatrolLog('实体状态扫描', error)
        }
    }
    for (let entity of expired) backroomPatrolDiscardEntity(entity)

    for (let key of root.getAllKeys()) {
        let owner = String(key)
        if (online[owner] != null) continue
        try {
            let run = BackroomRunData.get(level).get(UUID.fromString(owner))
            let state = root.getCompound(owner)
            if (run == null || String(run.enteredAt()) != state.getString('Run') ||
                (String(run.state()) != 'ACTIVE' && String(run.state()) != 'ENTERING') ||
                Date.now() >= Number(run.deadlineAt())) {
                backroomPatrolCleanupOwner(level, owner)
                root.remove(owner)
            }
        } catch (error) {
            backroomPatrolLog('清理离线状态', error)
        }
    }

    for (let owner in online) {
        try {
            let info = online[owner]
            let state = info.state
            let normal = BACKROOM_PATROL_CONFIG.normalPatrol
            if ((normalCounts[owner] || 0) == 0 && info.run.elapsedTicks >= Number(state.getLong('NextNormal'))) {
                if (backroomPatrolSpawnSquad(level, info.player, info.run, 'normal', state, null)) {
                    state.putLong('NextNormal', info.run.elapsedTicks + backroomPatrolNumber(normal.cooldownTicks, 6000))
                } else {
                    state.putLong('NextNormal', info.run.elapsedTicks + backroomPatrolNumber(normal.retryTicks, 200))
                }
            }

            let attempt = Number(BackroomRunManager.getExtractionAttemptId(info.player))
            if (attempt != Number(state.getLong('Attempt'))) {
                state.putLong('Attempt', attempt)
                state.putString('ExtractionPhase', '')
                state.putBoolean('ExtractionClimax', false)
                state.putBoolean('PortalSpawned', false)
                state.putString('PortalUuid', '')
                if (attempt > 0) {
                    let delay = Math.max(0, Math.floor(backroomPatrolNumber(BACKROOM_PATROL_CONFIG.extractionPatrol.startDelayTicks, 400)))
                    state.putLong('ExtractionStartTick', tick)
                    state.putLong('ExtractionReadyAt', tick + delay)
                    state.putLong('NextExtraction', tick + delay)
                } else {
                    state.putLong('ExtractionStartTick', 0)
                    state.putLong('ExtractionReadyAt', 0)
                    state.putLong('NextExtraction', 0)
                }
                backroomPatrolCleanupAttempt(level, owner, attempt)
            }
            if (attempt <= 0) continue
            if (tick < Number(state.getLong('ExtractionReadyAt'))) continue

            let extractionPos = BackroomRunManager.getExtractionPosition(info.player)
            if (extractionPos == null) continue
            let elapsedTicks = -1
            try {
                elapsedTicks = Number(BackroomRunManager.getExtractionElapsedTicks(info.player))
            } catch (elapsedError) {
                elapsedTicks = -1
            }
            if (!Number.isFinite(elapsedTicks) || elapsedTicks < 0) {
                elapsedTicks = Math.max(0, tick - Number(state.getLong('ExtractionStartTick')))
            }
            let phaseInfo = backroomPatrolExtractionPhase(elapsedTicks)
            if (phaseInfo == null) continue
            if (state.getString('ExtractionPhase') != phaseInfo.phaseId) {
                state.putString('ExtractionPhase', phaseInfo.phaseId)
                state.putBoolean('ExtractionClimax', phaseInfo.climax)
                // 进入新阶段时立即排下一波，高潮段首波不等待上一阶段冷却。
                state.putLong('NextExtraction', tick)
            }
            if (!state.getBoolean('PortalSpawned')) {
                let portal = backroomPatrolSpawnPortal(level, info.player, extractionPos, state)
                if (portal != null) state.putBoolean('PortalSpawned', true)
            }

            let extraction = phaseInfo.section
            let extractionSquadSize = Math.max(1, Math.floor(backroomPatrolNumber(extraction.squadSize, 3)))
            let maxActiveExtraction = Math.max(extractionSquadSize,
                Math.floor(backroomPatrolNumber(extraction.maxActiveEntities, 24)))
            if (tick >= Number(state.getLong('NextExtraction')) &&
                (extractionCounts[owner] || 0) + extractionSquadSize <= maxActiveExtraction) {
                // 巡逻队直接前往玩家正在使用的撤离电台；挑战门只负责额外刷怪。
                let target = extractionPos
                if (backroomPatrolSpawnSquad(level, info.player, info.run, 'extraction', state, target, extraction)) {
                    state.putLong('NextExtraction', tick + backroomPatrolNumber(extraction.cooldownTicks, 200))
                } else {
                    state.putLong('NextExtraction', tick + backroomPatrolNumber(extraction.retryTicks, 40))
                }
            }
        } catch (error) {
            backroomPatrolLog('玩家巡逻调度 ' + owner, error)
        }
    }

    for (let entity of level.entities) {
        try {
            let data = entity.persistentData
            if (!data.getBoolean('backroomPatrolEntity')) continue
            backroomPatrolAdvance(level, entity)
        } catch (error) {
            backroomPatrolLog('巡逻推进', error)
        }
    }
}

ServerEvents.recipes(event => {
    backroomPatrolRegisterPortals()
})

let backroomPatrolLastPlayerTickWorld = -1
let backroomPatrolPlayerTickCounters = {}

PlayerEvents.tick(event => {
    try {
        let player = event.player
        if (player == null) return
        let owner = String(player.uuid)
        // Rhino 读取 player.tickCount 不可靠，门卫改用 JS 计数器，20 tick 才读一次维度。
        let playerTicks = (backroomPatrolPlayerTickCounters[owner] || 0) + 1
        if (playerTicks < 20) {
            backroomPatrolPlayerTickCounters[owner] = playerTicks
            return
        }
        backroomPatrolPlayerTickCounters[owner] = 0
        let level = player.getLevel()
        let worldTick = Number(level.getTime())
        if (level.isClientSide() || String(level.dimension) != 'backroomroguelike:backroom') return
        if (worldTick == backroomPatrolLastPlayerTickWorld) return
        backroomPatrolLastPlayerTickWorld = worldTick
        backroomPatrolTick(level)
    } catch (error) {
        backroomPatrolLog('维度 tick', error)
    }
})

PlayerEvents.loggedOut(event => {
    if (event.player != null) delete backroomPatrolPlayerTickCounters[String(event.player.uuid)]
})

GatewaysEvents.waveEntitySpawned(event => {
    try {
        let dynamicBackroomPortal = typeof global !== 'undefined' &&
            typeof global.backroomGatewayIsBackroomPortal === 'function' &&
            global.backroomGatewayIsBackroomPortal(event.entity)
        if (!backroomPatrolIsExtractionGateway(event.gatewayId) && !dynamicBackroomPortal) return
        let owner = String(event.entity.getSummonerUuid())
        if (owner == '' || owner == 'null') return
        let player = event.entity.serverLevel.getServer().getPlayerList().getPlayer(UUID.fromString(owner))
        if (player == null) return
        let state = backroomPatrolState(event.entity.serverLevel).getCompound(owner)
        let attempt = Number(state.getLong('Attempt'))
        if (attempt <= 0) return
        let extractionPos = BackroomRunManager.getExtractionPosition(player)
        if (extractionPos != null) {
            let portalLevel = event.entity.serverLevel
            let spawnPos = backroomPatrolFindPortalMobPos(portalLevel, event.waveEntity, extractionPos)
            if (spawnPos == null) {
                // 无法在外围 8 区块找到安全点时宁可丢弃本次刷怪，也不允许落回中心区块。
                event.waveEntity.discard()
                backroomPatrolLog('限制挑战门刷怪', '外围8区块无可用安全点')
                return
            }
        }
        event.waveEntity.persistentData.putString('backroomPortalMobOwner', owner)
        event.waveEntity.persistentData.putLong('backroomPortalMobAttempt', attempt)
        if (typeof global !== 'undefined' && typeof global.backroomMobTeamJoin === 'function') {
            global.backroomMobTeamJoin(event.entity.serverLevel.getServer(), event.waveEntity)
        }
    } catch (error) {
        backroomPatrolLog('标记挑战门怪物', error)
    }
})

function backroomPatrolRejoinSavedEntity(event) {
    try {
        if (event.level.isClientSide()) return
        let data = event.entity.persistentData
        if (data.getBoolean('backroomPatrolEntity') || data.getString('backroomPortalMobOwner') != '') {
            if (typeof global !== 'undefined' && typeof global.backroomMobTeamJoin === 'function') {
                global.backroomMobTeamJoin(event.level.getServer(), event.entity)
            }
        }
    } catch (error) {
        backroomPatrolLog('重新载入编队', error)
    }
}

EntityEvents.spawned('minecraft:skeleton', event => backroomPatrolRejoinSavedEntity(event))
EntityEvents.spawned('minecraft:zombie', event => backroomPatrolRejoinSavedEntity(event))
