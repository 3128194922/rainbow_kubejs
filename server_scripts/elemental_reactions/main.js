// priority: 200
// 火冰融化、电冰超导的统一结算入口：
// 1. 只允许直接元素攻击触发，环境火与周期跳伤只保留原有融冰。
// 2. 火命中同时带感电和冻结的目标时，让超载优先，不额外触发融化。
// 3. 超导复制实际硬控剩余时间，仅传播一跳并限制目标数量。

const ELEMENTAL_REACTION_MELT_BUFF_ID = 'rainbow:melting_vulnerability'
const ELEMENTAL_REACTION_MELT_BUFF_TICKS = 100
const ELEMENTAL_REACTION_MELT_LOCK_TICKS = 5
const ELEMENTAL_REACTION_SUPERCONDUCTION_RADIUS = 4.0
const ELEMENTAL_REACTION_SUPERCONDUCTION_MAX_TARGETS = 6
const ELEMENTAL_REACTION_SUPERCONDUCTION_LOCK_TICKS = 10

const ELEMENTAL_REACTION_TEXT_COLORS = {
  overload: 0xFFFFFF,
  melt: 0xFFFFFF,
  superconduction: 0xFFFFFF
}

const ELEMENTAL_REACTION_KEYS = {
  meltAppliedTick: 'ElementalMeltAppliedTick',
  meltLastTick: 'ElementalMeltReactionTick',
  superconductionLastTick: 'ElementalSuperconductionReactionTick',
  overloadTextTick: 'ElementalOverloadTextTick',
  preAttackTick: 'ElementalFirePreAttackTick',
  preAttackAttacker: 'ElementalFirePreAttackAttacker',
  preAttackShock: 'ElementalFirePreAttackShock'
}

function reactionReadLong(entity, key) {
  try {
    if (entity != null && entity.persistentData != null
        && typeof entity.persistentData.getLong === 'function') {
      return entity.persistentData.getLong(key)
    }
  } catch (e) {
    console.log('[元素反应] 读取持久数据失败(' + key + '): ' + e)
  }
  return 0
}

function reactionWriteLong(entity, key, value) {
  try {
    if (entity != null && entity.persistentData != null
        && typeof entity.persistentData.putLong === 'function') {
      entity.persistentData.putLong(key, value)
    }
  } catch (e) {
    console.log('[元素反应] 写入持久数据失败(' + key + '): ' + e)
  }
}

function reactionReadInt(entity, key) {
  try {
    if (entity != null && entity.persistentData != null
        && typeof entity.persistentData.getInt === 'function') {
      return entity.persistentData.getInt(key)
    }
  } catch (e) {
    console.log('[元素反应] 读取整数数据失败(' + key + '): ' + e)
  }
  return 0
}

function reactionReadBoolean(entity, key) {
  try {
    if (entity != null && entity.persistentData != null
        && typeof entity.persistentData.getBoolean === 'function') {
      return entity.persistentData.getBoolean(key) === true
    }
  } catch (e) {
    console.log('[元素反应] 读取布尔数据失败(' + key + '): ' + e)
  }
  return false
}

function reactionNowTick(entity) {
  try {
    if (entity != null && entity.level != null
        && typeof entity.level.getTime === 'function') {
      return entity.level.getTime()
    }
  } catch (e) {
    console.log('[元素反应] 读取世界时间失败: ' + e)
  }
  return 0
}

function reactionTryLock(entity, key, lockTicks, now) {
  if (reactionIsLocked(entity, key, lockTicks, now)) return false
  reactionMarkLock(entity, key, now)
  return true
}

function reactionIsLocked(entity, key, lockTicks, now) {
  let nowTick = now == null ? reactionNowTick(entity) : now
  let last = reactionReadLong(entity, key)
  return last > 0 && nowTick - last < lockTicks
}

function reactionMarkLock(entity, key, now) {
  let nowTick = now == null ? reactionNowTick(entity) : now
  reactionWriteLong(entity, key, nowTick)
}

function reactionIsDirectAttacker(victim, source) {
  try {
    if (victim == null || source == null) return false
    let actual = source.getActual()
    if (actual == null) return false
    if (typeof actual.isLiving === 'function' && !actual.isLiving()) return false
    if (typeof actual.isLiving !== 'function' && !(actual instanceof LivingEntity)) return false
    return actual.getId() !== victim.getId()
  } catch (e) {
    console.log('[元素反应] 判定直接攻击者失败: ' + e)
    return false
  }
}

function reactionHasElectrified(entity) {
  try {
    return entity != null && entity.hasEffect('eeeabsmobs:electrified_effect')
  } catch (e) {
    return false
  }
}

// 只读命中前快照；当前感电位由调用方先检查，避免同 tick 重复 hasEffect。
function reactionHadElectrifiedSnapshot(victim, source, now) {
  try {
    let recordedTick = reactionReadLong(victim, ELEMENTAL_REACTION_KEYS.preAttackTick)
    if (recordedTick <= 0 || recordedTick !== now) return false
    if (source == null) return false
    let actual = source.getActual()
    let actualId = actual != null ? actual.getId() : -1
    if (actualId !== reactionReadInt(victim, ELEMENTAL_REACTION_KEYS.preAttackAttacker)) {
      return false
    }
    return reactionReadBoolean(victim, ELEMENTAL_REACTION_KEYS.preAttackShock)
  } catch (e) {
    console.log('[元素反应] 读取命中前感电快照失败: ' + e)
    return false
  }
}

function reactionSendText(entity, text, color) {
  try {
    if (entity == null || global.sendParticleText == null) return false
    let y = entity.getY() + entity.getBbHeight() + 0.35
    return global.sendParticleText(
      entity,
      entity.getX(),
      y,
      entity.getZ(),
      text,
      color,
      true,
      0x282828
    )
  } catch (e) {
    console.log('[元素反应] 发送文字粒子失败(' + text + '): ' + e)
    return false
  }
}

function reactionGetServer(entity) {
  try {
    if (entity != null && entity.level != null) return entity.level.server
  } catch (e) {}
  return null
}

function reactionPlayMeltFeedback(entity) {
  let server = reactionGetServer(entity)
  if (server != null) {
    try {
      let x = entity.getX()
      let y = entity.getY() + entity.getBbHeight() * 0.55
      let z = entity.getZ()
      server.runCommandSilent(
        '/playsound minecraft:block.fire.extinguish player @a '
        + x + ' ' + y + ' ' + z + ' 0.8 1.0'
      )
      server.runCommandSilent(
        '/particle minecraft:cloud ' + x + ' ' + y + ' ' + z
        + ' 0.25 0.35 0.25 0.03 16'
      )
    } catch (e) {
      console.log('[元素反应] 播放融化反馈失败: ' + e)
    }
  }
  reactionSendText(entity, '融化', ELEMENTAL_REACTION_TEXT_COLORS.melt)
}

function reactionPlaySuperconductionFeedback(source, targets) {
  let server = reactionGetServer(source)
  if (server != null) {
    try {
      let x = source.getX()
      let y = source.getY() + source.getBbHeight() * 0.55
      let z = source.getZ()
      server.runCommandSilent(
        '/particle minecraft:snowflake ' + x + ' ' + y + ' ' + z
        + ' 0.45 0.45 0.45 0.08 20'
      )
      for (let target of targets) {
        let tx = target.getX()
        let ty = target.getY() + target.getBbHeight() * 0.55
        let tz = target.getZ()
        server.runCommandSilent(
          '/particle minecraft:snowflake ' + tx + ' ' + ty + ' ' + tz
          + ' 0.25 0.25 0.25 0.04 8'
        )
      }
    } catch (e) {
      console.log('[元素反应] 播放超导反馈失败: ' + e)
    }
  }
  reactionSendText(source, '超导', ELEMENTAL_REACTION_TEXT_COLORS.superconduction)
}

// 融化易伤只在未生效时施加；生效期间再次融化只解除硬控，不刷新不改层数。
global.applyMeltingVulnerability = function (victim, attacker, now) {
  try {
    if (victim == null || victim.isDeadOrDying()) return false
    if (TheBuff.getInstance(victim, ELEMENTAL_REACTION_MELT_BUFF_ID) != null) return false

    let applied = TheBuff.apply(
      victim,
      ELEMENTAL_REACTION_MELT_BUFF_ID,
      ELEMENTAL_REACTION_MELT_BUFF_TICKS,
      0
    )
    if (!applied) return false

    try {
      TheBuff.setDuration(
        victim,
        ELEMENTAL_REACTION_MELT_BUFF_ID,
        ELEMENTAL_REACTION_MELT_BUFF_TICKS
      )
    } catch (durationError) {
      console.log('[元素反应] 写入融化易伤时长失败: ' + durationError)
    }

    let instance = TheBuff.getInstance(victim, ELEMENTAL_REACTION_MELT_BUFF_ID)
    if (instance != null && attacker != null) {
      try {
        instance.setSource(attacker.getUuid(), attacker.getDisplayName().getString())
      } catch (sourceError) {
        console.log('[元素反应] 写入融化易伤来源失败: ' + sourceError)
      }
    }
    reactionWriteLong(
      victim,
      ELEMENTAL_REACTION_KEYS.meltAppliedTick,
      now == null ? reactionNowTick(victim) : now
    )
    return true
  } catch (e) {
    console.log('[元素反应] 施加融化易伤失败: ' + e)
    return false
  }
}

// 所有火焰路径统一进入这里：命中感电时让超载优先；否则任意火源融化硬控目标。
global.handleElementalFireReaction = function (victim, source) {
  try {
    if (victim == null || victim.isDeadOrDying()) return false
    let wasFrozen = global.isFrozen != null && global.isFrozen(victim)

    // 命中前已有感电时由原版/MoreFire 路径触发超载；即使第三方监听器已先清除感电，
    // 仍按快照阻止本次火伤同时触发融化，避免一次命中双反应。
    if (reactionHasElectrified(victim)) return false
    let now = reactionNowTick(victim)
    if (reactionHadElectrifiedSnapshot(victim, source, now)) return false

    // 环境火（火焰方块、燃烧等）没有直接攻击者，也允许触发融化和融化易伤。
    if (wasFrozen) {
      let canReact = reactionTryLock(
        victim,
        ELEMENTAL_REACTION_KEYS.meltLastTick,
        ELEMENTAL_REACTION_MELT_LOCK_TICKS,
        now
      )
      if (global.meltFreeze == null || !global.meltFreeze(victim, wasFrozen)) return false

      if (canReact) {
        let attacker = source != null ? source.getActual() : null
        global.applyMeltingVulnerability(victim, attacker, now)
        reactionPlayMeltFeedback(victim)
      }
      return true
    }

    return global.meltFreeze != null ? global.meltFreeze(victim, wasFrozen) : false
  } catch (e) {
    console.log('[元素反应] 处理火冰融化失败: ' + e)
    return false
  }
}

global.showElementalReactionOverload = function (victim) {
  try {
    if (victim == null) return false
    let now = reactionNowTick(victim)
    if (reactionReadLong(victim, ELEMENTAL_REACTION_KEYS.overloadTextTick) === now) return false
    reactionWriteLong(victim, ELEMENTAL_REACTION_KEYS.overloadTextTick, now)
    return reactionSendText(victim, '超载', ELEMENTAL_REACTION_TEXT_COLORS.overload)
  } catch (e) {
    console.log('[元素反应] 显示超载提示失败: ' + e)
    return false
  }
}

function reactionCollectSuperconductionTargets(source, radius) {
  let targets = []
  try {
    let sx = source.getX()
    let sy = source.getY() + source.getBbHeight() * 0.5
    let sz = source.getZ()
    let radiusSquared = radius * radius
    let sourceId = source.getId()
    let nearby = source.level.getEntitiesWithin(source.getBoundingBox().inflate(radius))
    for (let entity of nearby) {
      if (entity == null) continue

      let dx = entity.getX() - sx
      let dy = entity.getY() + entity.getBbHeight() * 0.5 - sy
      let dz = entity.getZ() - sz
      let distanceSquared = dx * dx + dy * dy + dz * dz
      if (distanceSquared > radiusSquared) continue
      // 掉落物等非生物包装没有 LivingEntity 方法，需先按几何距离筛选再查存活/玩家状态。
      if (typeof entity.isDeadOrDying !== 'function'
          || typeof entity.isPlayer !== 'function'
          || typeof entity.isSpectator !== 'function') continue
      if (entity.isDeadOrDying()) continue
      if (entity.getId() === sourceId) continue
      if (entity.isPlayer() || entity.isSpectator()) continue
      targets.push({ entity: entity, distanceSquared: distanceSquared })
    }
  } catch (e) {
    console.log('[元素反应] 收集超导目标失败: ' + e)
    return []
  }

  targets.sort(function (left, right) {
    return left.distanceSquared - right.distanceSquared
  })
  return targets
}

// 超导只传播实际硬控剩余时间，不复制霜冻积累值；新冻结目标不会自动触发下一跳。
global.handleElementalSuperconduction = function (victim, source) {
  try {
    if (victim == null || victim.isDeadOrDying() || victim.isPlayer()) return false
    if (!reactionIsDirectAttacker(victim, source)) return false
    if (global.isFrozen == null || !global.isFrozen(victim)) return false
    if (global.getRemainingHardFreezeTicks == null || global.applyHardFreezeForTicks == null) return false

    let now = reactionNowTick(victim)
    let remaining = global.getRemainingHardFreezeTicks(victim, true, now)
    if (remaining <= 0) return false

    if (reactionIsLocked(
      victim,
      ELEMENTAL_REACTION_KEYS.superconductionLastTick,
      ELEMENTAL_REACTION_SUPERCONDUCTION_LOCK_TICKS,
      now
    )) return false

    let candidates = reactionCollectSuperconductionTargets(
      victim,
      ELEMENTAL_REACTION_SUPERCONDUCTION_RADIUS
    )
    if (candidates.length <= 0) return false

    let affected = []
    let eligibleCount = 0
    let locked = false
    for (let candidate of candidates) {
      let entity = candidate.entity
      // 按距离依次做实时准入；最多取 6 个合格目标，不合格目标不占名额。
      if (global.canFreezeEntity == null || !global.canFreezeEntity(entity)) continue
      if (global.isFreezableEntity == null || !global.isFreezableEntity(entity)) continue
      if (!locked) {
        reactionMarkLock(victim, ELEMENTAL_REACTION_KEYS.superconductionLastTick, now)
        locked = true
      }
      eligibleCount++
      if (global.applyHardFreezeForTicks(entity, remaining, true, now, candidate)) {
        affected.push(entity)
      }
      if (eligibleCount >= ELEMENTAL_REACTION_SUPERCONDUCTION_MAX_TARGETS) break
    }
    if (eligibleCount <= 0) return false
    if (affected.length > 0) reactionPlaySuperconductionFeedback(victim, affected)
    return affected.length > 0
  } catch (e) {
    console.log('[元素反应] 处理电冰超导失败: ' + e)
    return false
  }
}
