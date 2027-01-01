// priority: 100
// 冻结工具函数 — FreezableMob 统一由 server_scripts/CONST.js 提供。
// 设计前提：原版 TicksFrozen 是唯一积累值；阈值由实体碰撞箱体积动态决定，不封顶；
// 硬控时长与阈值成正比；免疫、抗性、UV、定时器统一收口在本文件。

const FREEZE_PAINT_ID = 'freeze_ice'
const FREEZE_GEN_TAG = 'RainbowFreezeGen'
const FREEZE_END_TICK_TAG = 'RainbowFreezeEndTick'
const FREEZE_EXTERNAL_END_TICK_TAG = 'RainbowExternalFreezeEstimateEnd'
const FREEZE_EXTERNAL_GEN_TAG = 'RainbowExternalFreezeEstimateGen'
const FREEZE_STUN_DIVISOR = 6
const FREEZE_PLAYER_CAP = 140
const FREEZE_TEMP_SLOPE = 0.35
const FREEZE_TEMP_FACTOR_MIN = 0.65
const FREEZE_TEMP_FACTOR_MAX = 1.35
const FREEZE_WET_REDUCTION = 0.10

function freezeTags() {
  if (global.__freezeTags == null) {
    global.__freezeTags = {
      immune: TagKey.create(Registries.ENTITY_TYPE, new ResourceLocation('minecraft', 'freeze_immune_entity_types')),
      boss: TagKey.create(Registries.ENTITY_TYPE, new ResourceLocation('forge', 'bosses')),
      resistant: TagKey.create(Registries.ENTITY_TYPE, new ResourceLocation('rainbow', 'freeze_resistant'))
    }
  }
  return global.__freezeTags
}

function freezeReadLong(entity, key) {
  try {
    if (entity.persistentData != null && typeof entity.persistentData.getLong === 'function') {
      return entity.persistentData.getLong(key)
    }
  } catch (e) {
    console.log('[冻结] 读取计时数据失败(' + key + '): ' + e)
  }
  return 0
}

function freezeWriteLong(entity, key, value) {
  try {
    if (entity.persistentData != null && typeof entity.persistentData.putLong === 'function') {
      entity.persistentData.putLong(key, value)
    }
  } catch (e) {
    console.log('[冻结] 写入计时数据失败(' + key + '): ' + e)
  }
}

// 同一次同步结算内世界时间不会前进；调用方可传入已读取的本 tick 值。
function freezeNowTick(entity, now) {
  if (now != null) return now
  try {
    if (entity.level != null && typeof entity.level.getTime === 'function') {
      return entity.level.getTime()
    }
  } catch (e) {
    console.log('[冻结] 读取世界时间失败: ' + e)
  }
  return 0
}

function freezeSetEndTick(entity, tick) {
  freezeWriteLong(entity, FREEZE_END_TICK_TAG, tick)
}

function freezeClearEndTick(entity) {
  freezeWriteLong(entity, FREEZE_END_TICK_TAG, 0)
}

function freezeClearExternalEstimate(entity) {
  try {
    freezeWriteLong(entity, FREEZE_EXTERNAL_END_TICK_TAG, 0)
    if (entity.persistentData != null && typeof entity.persistentData.getInt === 'function'
        && typeof entity.persistentData.putInt === 'function') {
      entity.persistentData.putInt(
        FREEZE_EXTERNAL_GEN_TAG,
        entity.persistentData.getInt(FREEZE_EXTERNAL_GEN_TAG) + 1
      )
    }
  } catch (e) {
    console.log('[冻结] 清理外部冻结估算失败: ' + e)
  }
}

function freezeIsLiving(entity) {
  try {
    if (entity == null) return false
    if (typeof entity.isLiving === 'function') return entity.isLiving() === true
    return entity instanceof LivingEntity
  } catch (e) {
    console.log('[冻结] 判定生物实体失败: ' + e)
    return false
  }
}

// KubeJS 的 Java 包装对象不能用 instanceof 识别 Tide 混入接口，改查方法是否存在。
function freezeHasTideControl(entity) {
  try {
    return entity != null
      && typeof entity.tide$isFrozen === 'function'
      && typeof entity.tide$setFrozen === 'function'
  } catch (e) {
    return false
  }
}

global.isFreezableEntity = freezeHasTideControl

// KubeJS 的 EntityType 在部分版本没有暴露 is(TagKey)，这里优先用 is，
// 失败时回退到 ForgeRegistries 的 tag 集合，避免整段冻结逻辑被 TypeError 吞掉。
function isInEntityTag(entity, tag) {
  try {
    let type = entity.getType()
    if (type != null && typeof type.is === 'function') {
      try {
        return type.is(tag)
      } catch (ignored) {}
    }

    let typeId = String(type)
    let tagSet = ForgeRegistries.ENTITY_TYPES.tags().getTag(tag)
    if (tagSet == null) return false
    let iterator = tagSet.iterator()
    while (iterator.hasNext()) {
      if (String(iterator.next()) === typeId) return true
    }
  } catch (e) {
    console.log('[冻结] 实体 tag 判定失败: ' + e)
  }
  return false
}

// 温度系数：Tide 气候计原始温度 -1..1 线性映射到 0.65..1.35。
// 极寒降低冻结阈值，极热提高冻结阈值；缺失 Tide 或采样失败时回退 1.0。
global.freezeTemperatureFactor = function (temp) {
  if (temp == null || isNaN(temp)) return 1
  let t = Math.max(-1, Math.min(1, temp))
  return Math.max(
    FREEZE_TEMP_FACTOR_MIN,
    Math.min(FREEZE_TEMP_FACTOR_MAX, 1 + t * FREEZE_TEMP_SLOPE)
  )
}

function entityHasWetness(entity) {
  try {
    if (global.isWet != null) return global.isWet(entity) === true
    return entity.hasEffect('cataclysm:wetness')
  } catch (e) {
    return false
  }
}

function entityIsAquaticInWater(entity) {
  try {
    return entity.isInWater() === true && entity.canBreatheUnderwater() === true
  } catch (e) {
    return false
  }
}

// 潮湿固定降低 10% 阈值，与 Tide 温度系数相互独立。
// 水栖生物在水中不享受该加成，避免鱼/溺尸天然更容易被冻结。
global.freezeWetnessFactor = function (entity) {
  if (!entityHasWetness(entity)) return 1
  if (entityIsAquaticInWater(entity)) return 1
  return 1 - FREEZE_WET_REDUCTION
}

// 阈值：碰撞箱体积 × 3 后取整，再 × 60 tick，最后乘 Tide 温度系数与潮湿系数；不封顶。
global.freezeThreshold = function (entity) {
  let aabb = entity.getBoundingBox()
  let volume = aabb.getXsize() * aabb.getYsize() * aabb.getZsize() * 3
  volume = Math.round(volume)
  if (volume < 1) volume = 1

  let base = volume * 60
  let temp = null
  try {
    if (global.getTideRawTemperature != null) {
      temp = global.getTideRawTemperature(entity.blockPosition(), entity.level)
    }
  } catch (e) {
    temp = null
  }

  let factor = global.freezeTemperatureFactor(temp)
  let wetFactor = global.freezeWetnessFactor(entity)
  return Math.max(1, Math.round(base * factor * wetFactor))
}

// 仅在同一次 applyHardFreezeForTicks 内把已算出的阈值暂存在调用方记录上。
// 冻结/解冻写入不改变温度与潮湿阈值，因此不需要用实体对象作缓存键。
function freezeThresholdCached(entity, cache) {
  if (cache != null && cache.freezeThresholdValue != null) {
    return cache.freezeThresholdValue
  }
  let threshold = global.freezeThreshold(entity)
  if (cache != null) cache.freezeThresholdValue = threshold
  return threshold
}

// 硬控时长与阈值成正比，保持原有 1/6 比例。
global.freezeStunTicks = function (threshold) {
  return Math.max(1, Math.floor(threshold / FREEZE_STUN_DIVISOR))
}

// 统一免疫判定：只保留原版细雪语义（冻结免疫实体标签 + 皮革甲）。
// 2026-12-13 起停用 Boss / 自定义抗性 / 迷你 Boss 的额外免疫；原判定注释保留，便于回滚。
global.canFreezeEntity = function (entity) {
  if (entity == null) return false
  if (!freezeIsLiving(entity)) return false
  if (entity.isDeadOrDying()) return false

  let vanillaCanFreeze = true
  try {
    vanillaCanFreeze = entity.canFreeze()
  } catch (ignored) {
    vanillaCanFreeze = true
  }
  if (!vanillaCanFreeze) return false

  let slots = ['head', 'chest', 'legs', 'feet']
  for (let slot of slots) {
    try {
      let stack = entity.getItemBySlot(slot)
      if (stack != null && stack.hasTag('minecraft:freeze_immune_wearables')) return false
    } catch (ignored) {}
  }

  // 已停用：霜冻抗性效果不再作为额外免疫，只认原版细雪免疫。
  // if (entity.hasEffect('windswept:frost_resistance')) return false
  // if (entity.hasEffect('alexsmobsdelight:frost_resistance')) return false

  let tags = freezeTags()
  if (isInEntityTag(entity, tags.immune)) return false
  // 已停用：Boss / 自定义抗性 / 迷你 Boss 不再阻止冻结。
  // if (isInEntityTag(entity, tags.boss)) return false
  // if (isInEntityTag(entity, tags.resistant)) return false
  // if (entity.persistentData != null && entity.persistentData.getBoolean('isMiniBoss')) return false
  return true
}

global.isFrozen = function (entity) {
  return freezeHasTideControl(entity) && entity.tide$isFrozen()
}

// 供元素反应读取已经生效的硬控剩余时间；0 表示当前没有可传播的硬控。
// knownFrozen/now 仅用于同一同步调用链已读取的值，避免重复查询；默认仍按原签名自行读取。
global.getRemainingHardFreezeTicks = function (entity, knownFrozen, now, cache) {
  if (entity == null) return 0
  if (knownFrozen == null) {
    if (!global.isFrozen(entity)) return 0
  } else if (knownFrozen !== true) {
    return 0
  }
  let nowTick = freezeNowTick(entity, now)
  let endTick = freezeReadLong(entity, FREEZE_END_TICK_TAG)
  if (endTick > 0) {
    let remaining = endTick - nowTick
    return remaining > 0 ? Math.floor(remaining) : 0
  }

  // 外部来源只置了 Tide 冻结位而没有 KJS 结束时间：首次观测按该实体标准硬控时长估算，
  // 定时器只清理估算值，不会解除外部硬控。
  let externalEnd = freezeReadLong(entity, FREEZE_EXTERNAL_END_TICK_TAG)
  if (externalEnd > nowTick) return Math.floor(externalEnd - nowTick)

  let estimate = global.freezeStunTicks(freezeThresholdCached(entity, cache))
  let externalGen = 0
  try {
    if (entity.persistentData != null && typeof entity.persistentData.getInt === 'function'
        && typeof entity.persistentData.putInt === 'function') {
      externalGen = entity.persistentData.getInt(FREEZE_EXTERNAL_GEN_TAG) + 1
      entity.persistentData.putInt(FREEZE_EXTERNAL_GEN_TAG, externalGen)
      freezeWriteLong(entity, FREEZE_EXTERNAL_END_TICK_TAG, nowTick + estimate)
      let server = entity.level != null ? entity.level.server : null
      if (server != null) {
        server.scheduleInTicks(estimate, function () {
          if (entity.persistentData.getInt(FREEZE_EXTERNAL_GEN_TAG) !== externalGen) return
          freezeWriteLong(entity, FREEZE_EXTERNAL_END_TICK_TAG, 0)
        })
      }
    }
  } catch (e) {
    console.log('[冻结] 估算外部冻结剩余时间失败: ' + e)
  }
  return estimate
}

// 元素反应只能延长硬控，不能覆盖成更短时长；同时补足霜冻积累和蓝冰视觉。
// knownCanFreeze/now 为同一调用点已确认的准入和本 tick 时间，默认保持原读取流程。
global.applyHardFreezeForTicks = function (entity, ticks, knownCanFreeze, now, cache) {
  if (entity == null) return false
  if (knownCanFreeze !== true && !global.canFreezeEntity(entity)) return false
  if (!freezeHasTideControl(entity)) return false
  let duration = Math.max(1, Math.floor(ticks))
  let nowTick = freezeNowTick(entity, now)
  if (global.getRemainingHardFreezeTicks(entity, null, nowTick, cache) >= duration) return false

  let currentFrozen = entity.getTicksFrozen()
  let threshold = freezeThresholdCached(entity, cache)
  if (currentFrozen < threshold) entity.setTicksFrozen(threshold)
  if (!global.freezeEntityForTicks(
    entity,
    duration,
    FREEZE_PAINT_ID,
    true,
    nowTick
  )) return false
  global.applyIceUV(entity)
  return true
}

// 只置位，不负责计时；计时统一走 freezeEntityForTicks。
global.freezeEntity = function (entity) {
  if (!global.canFreezeEntity(entity)) return false
  if (!freezeHasTideControl(entity)) return false
  freezeClearEndTick(entity)
  freezeClearExternalEstimate(entity)
  entity.tide$setFrozen(true)
  return true
}

// 冻结实体指定时间（tick），带 generation token：
// 旧定时器不会解冻新冻结，也不会误删新 UV。
// knownCanFreeze/now 仅复用紧邻调用已确认的准入和本 tick 时间，默认仍重新读取。
global.freezeEntityForTicks = function (entity, ticks, paintId, knownCanFreeze, now) {
  if (knownCanFreeze !== true && !global.canFreezeEntity(entity)) return false
  if (!freezeHasTideControl(entity)) return false
  if (entity.level == null || entity.level.server == null) return false

  let duration = Math.max(1, Math.floor(ticks))
  let gen = entity.persistentData.getInt(FREEZE_GEN_TAG) + 1
  entity.persistentData.putInt(FREEZE_GEN_TAG, gen)
  freezeClearExternalEstimate(entity)
  freezeSetEndTick(entity, freezeNowTick(entity, now) + duration)
  entity.tide$setFrozen(true)

  let server = entity.level.server
  server.scheduleInTicks(duration, function () {
    if (entity.persistentData.getInt(FREEZE_GEN_TAG) !== gen) return
    entity.tide$setFrozen(false)
    freezeClearEndTick(entity)
    if (paintId != null) {
      try {
        server.runCommandSilent('/dyeing uv remove ' + entity.uuid.toString() + ' ' + paintId)
      } catch (e) {
        console.log('[冻结] 解冻移除 UV 失败: ' + e)
      }
    }
  })
  return true
}

global.unfreezeEntity = function (entity) {
  if (!freezeHasTideControl(entity)) return false
  if (!entity.tide$isFrozen()) return false
  entity.tide$setFrozen(false)
  freezeClearEndTick(entity)
  freezeClearExternalEstimate(entity)
  return true
}

global.toggleFreeze = function (entity) {
  if (!freezeHasTideControl(entity)) return false
  if (entity.tide$isFrozen()) {
    entity.tide$setFrozen(false)
    freezeClearEndTick(entity)
    freezeClearExternalEstimate(entity)
    return false
  } else {
    freezeClearEndTick(entity)
    freezeClearExternalEstimate(entity)
    entity.tide$setFrozen(true)
    return true
  }
}

global.applyIceUV = function (entity) {
  let server = entity.level != null ? entity.level.server : null
  if (server == null) return false
  server.runCommandSilent(
    '/dyeing uv add static ' + FREEZE_PAINT_ID + ' ' + entity.uuid.toString()
    + ' minecraft:textures/block/blue_ice.png 1.0 false false 8.0 8.0'
  )
  return true
}

global.removeIceUV = function (entity) {
  let server = entity.level != null ? entity.level.server : null
  if (server == null) return false
  server.runCommandSilent('/dyeing uv remove ' + entity.uuid.toString() + ' ' + FREEZE_PAINT_ID)
  return true
}

global.playFreezeFeedback = function (entity) {
  let server = entity.level != null ? entity.level.server : null
  if (server == null) return
  try {
    let x = entity.getX()
    let y = entity.getY() + entity.getBbHeight() * 0.5
    let z = entity.getZ()
    server.runCommandSilent('/playsound minecraft:entity.player.hurt_freeze player @a ' + x + ' ' + y + ' ' + z + ' 0.7 1.0')
    server.runCommandSilent('/particle minecraft:snowflake ' + x + ' ' + y + ' ' + z + ' 0.35 0.35 0.35 0.02 10')
  } catch (e) {
    console.log('[冻结] 播放冻结反馈失败: ' + e)
  }
}

global.playBreakFeedback = function (entity) {
  let server = entity.level != null ? entity.level.server : null
  if (server == null) return
  try {
    let x = entity.getX()
    let y = entity.getY() + entity.getBbHeight() * 0.5
    let z = entity.getZ()
    server.runCommandSilent('/playsound minecraft:block.glass.break player @a ' + x + ' ' + y + ' ' + z + ' 0.7 1.2')
    server.runCommandSilent('/particle minecraft:snowflake ' + x + ' ' + y + ' ' + z + ' 0.45 0.45 0.45 0.08 18')
  } catch (e) {
    console.log('[冻结] 播放破冰反馈失败: ' + e)
  }
}

// 阈值满足后触发：保留当前 TicksFrozen（火焰按 -50% 处理），
// 已冻结时不重复触发，避免同一次攻击刷新硬控。
global.tryTriggerFreeze = function (entity) {
  if (!global.canFreezeEntity(entity)) return false
  if (!freezeHasTideControl(entity)) return false
  if (entity.tide$isFrozen()) return false

  let threshold = global.freezeThreshold(entity)
  let frozenTicks = entity.getTicksFrozen()
  if (frozenTicks < threshold) return false

  global.extinguishEntityFire(entity)
  let stun = global.freezeStunTicks(threshold)
  if (!global.freezeEntityForTicks(entity, stun, FREEZE_PAINT_ID)) return false
  global.applyIceUV(entity)
  global.playFreezeFeedback(entity)
  try {
    if (global.removeWetness != null) global.removeWetness(entity)
  } catch (e) {}
  return true
}

// 火焰融冰：未冻结时当前积累 ×0.5；已冻结时解冻 + 当前积累 ×0.5，无额外伤害。
// 玩家也走这里（玩家不是 FreezableMob，只处理 TicksFrozen）。
// knownFrozen 仅复用紧邻火焰入口刚读取的 Tide 冻结位，默认保持原判定。
global.meltFreeze = function (entity, knownFrozen) {
  if (entity == null || entity.isDeadOrDying()) return false

  let wasFrozen = typeof knownFrozen === 'boolean'
    ? knownFrozen
    : freezeHasTideControl(entity) && entity.tide$isFrozen()
  let current = entity.getTicksFrozen()

  if (wasFrozen) {
    if (entity.persistentData != null) {
      entity.persistentData.putInt(FREEZE_GEN_TAG, entity.persistentData.getInt(FREEZE_GEN_TAG) + 1)
    }
    entity.tide$setFrozen(false)
    freezeClearEndTick(entity)
    freezeClearExternalEstimate(entity)
    entity.setTicksFrozen(Math.floor(current * 0.5))
    global.removeIceUV(entity)
    return true
  }

  if (current > 0) {
    entity.setTicksFrozen(Math.floor(current * 0.5))
    return true
  }
  return false
}

// 破冰：清除冻结与积累，用于 shiledattack 蓄力攻击。
global.breakFreeze = function (entity) {
  if (entity == null || entity.isDeadOrDying()) return false
  if (!freezeHasTideControl(entity)) return false
  if (!entity.tide$isFrozen()) return false

  if (entity.persistentData != null) {
    entity.persistentData.putInt(FREEZE_GEN_TAG, entity.persistentData.getInt(FREEZE_GEN_TAG) + 1)
  }
  entity.tide$setFrozen(false)
  freezeClearEndTick(entity)
  freezeClearExternalEstimate(entity)
  entity.setTicksFrozen(0)
  global.removeIceUV(entity)
  global.playBreakFeedback(entity)
  return true
}

// 冰熄灭火：同时清理原版燃烧与 MoreFire 自定义火焰状态。
global.extinguishEntityFire = function (entity) {
  if (entity == null || entity.isDeadOrDying()) return false
  try {
    if (typeof MoreFire !== 'undefined' && MoreFire != null && MoreFire.clearFire != null) {
      MoreFire.clearFire(entity)
    }
  } catch (e) {
    console.log('[冻结] MoreFire 灭火失败: ' + e)
  }
  entity.setRemainingFireTicks(0)
  return true
}
