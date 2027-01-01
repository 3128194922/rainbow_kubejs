// priority: 1000
// ==========================================
// 潮湿效果：雨天暴露或处于水中的生物获得 3 秒 cataclysm:wetness。
// 玩家雨天戴着头部装备（头盔槽非空）时视为遮雨，不附着潮湿；
// 入水分支优先判断，因此玩家在水中仍会湿润，不受头盔影响。
// 方案 B 结构（WetBTuned 性能优化版）：
// 1. 入水/离水由 startup_scripts/weather_wetness/main.js 转发的 MoreCallback
//    LivingEnterWaterEvent / LivingLeaveWaterEvent 驱动：入水立即附着，离水只取消续期，让效果自然衰减。
// 2. 40 槽时间轮：水中实体按实体 id 稳定分桶，每 40 tick 仅在水中续期；
//    主世界干燥生物按实体 id 稳定分 40 桶，仅主世界下雨时检查真实 isRainingAt；
//    其他维度完全不查雨，晴天不遍历干燥生物。
// 3. 水中轮与雨轮互斥：水中实体只留在水轮续期，不再同时留在雨轮被重复检测；
//    入水/离水事件与槽位自愈负责在两轮之间迁移，离水后主世界实体回到雨轮等待按雨续期。
// 4. 性能：槽位循环内联判定与附着（减少 Rhino 逐实体 JS 函数调用），
//    桶内记录缓存实体 id/轮位/是否玩家（避免重复跨语言读取），
//    雨坐标缓存改为相邻实体数值比较（去掉逐实体维度字符串拼接与缓存对象分配）。
// 5. 实体加入/离开世界、死亡、跨维度、维度卸载与一次性重载重建负责生命周期与引用清理。
// 6. 保留冻结中禁止重湿、解冻后由时间轮下一次槽位及时恢复，以及 global.isWet / removeWetness。
// 7. 保留总耗时埋点 weather-wetness-serverTick，便于与旧版对比。
// ==========================================

const WETNESS_EFFECT_ID = 'cataclysm:wetness';
const WETNESS_DURATION_TICKS = 60;
const WETNESS_INTERVAL_TICKS = 40;
const WETNESS_SLOT_COUNT = WETNESS_INTERVAL_TICKS;
const WETNESS_REFRESH_THRESHOLD_TICKS = WETNESS_INTERVAL_TICKS;
const WETNESS_OVERWORLD_ID = 'minecraft:overworld';

// 效果对象只在首次访问时查询，避免反复访问注册表。
let wetnessEffectCache = null;
let wetnessEffectResolved = false;

// 40 槽时间轮：water 只保存水中续期实体（任意维度），rain 只保存主世界且不在水中的雨水检测候选。
// 桶内条目为记录对象 { e: 实体, k: 键, s: 槽位, p: 是否玩家 }，两个轮互斥不重复收录。
let wetnessWaterBuckets = [];
let wetnessRainBuckets = [];
let wetnessWaterSlots = {};
let wetnessRainSlots = {};
let wetnessOverworldLevel = null;
let wetnessInitialized = false;

function wetnessGetEffect() {
    if (wetnessEffectResolved) return wetnessEffectCache;
    wetnessEffectResolved = true;
    try {
        let parts = WETNESS_EFFECT_ID.split(':');
        wetnessEffectCache = ForgeRegistries.MOB_EFFECTS.getValue(new ResourceLocation(parts[0], parts[1]));
        if (wetnessEffectCache == null) {
            console.log('[潮湿] 未找到效果 ' + WETNESS_EFFECT_ID);
        }
    } catch (error) {
        console.log('[潮湿] 读取效果失败 ' + WETNESS_EFFECT_ID + ': ' + error);
        wetnessEffectCache = null;
    }
    return wetnessEffectCache;
}

// 供冻结系统读取/消耗潮湿；效果对象只解析一次。
global.isWet = function (entity) {
    if (entity == null) return false;
    let effect = wetnessGetEffect();
    if (effect == null) return false;
    try {
        return entity.hasEffect(effect);
    } catch (error) {
        return false;
    }
};

global.removeWetness = function (entity) {
    if (entity == null) return false;
    let effect = wetnessGetEffect();
    if (effect == null) return false;
    try {
        return entity.removeEffect(effect);
    } catch (error) {
        return false;
    }
};

function wetnessResetState() {
    wetnessWaterBuckets = [];
    wetnessRainBuckets = [];
    for (let i = 0; i < WETNESS_SLOT_COUNT; i++) {
        wetnessWaterBuckets.push([]);
        wetnessRainBuckets.push([]);
    }
    wetnessWaterSlots = {};
    wetnessRainSlots = {};
    wetnessOverworldLevel = null;
    wetnessInitialized = false;
}

// 实体 id 为服务端唯一且生命周期内不变，用它做桶键，避免 getUuid()/字符串化开销。
function wetnessEntityId(entity) {
    try {
        let id = entity.getId();
        if (id == null || isNaN(id)) return null;
        return id;
    } catch (error) {
        return null;
    }
}

function wetnessSlotForId(id) {
    let slot = id % WETNESS_SLOT_COUNT;
    if (slot < 0) slot += WETNESS_SLOT_COUNT;
    return slot;
}

// 轮内记录：缓存实体、桶键、槽位与是否玩家，热点循环只做 JS 属性读取。
function wetnessAddRecord(buckets, slotMap, entity, id, isPlayer) {
    let key = 'i' + id;
    if (slotMap[key] !== undefined) return false;
    let slot = wetnessSlotForId(id);
    let record = { e: entity, k: key, s: slot, p: isPlayer };
    buckets[slot].push(record);
    slotMap[key] = record;
    return true;
}

function wetnessRemoveRecord(buckets, slotMap, entity) {
    let id = wetnessEntityId(entity);
    if (id == null) return false;
    let key = 'i' + id;
    let record = slotMap[key];
    if (record === undefined) return false;
    delete slotMap[key];
    let list = buckets[record.s];
    if (list != null) {
        for (let i = 0; i < list.length; i++) {
            if (list[i] === record) {
                list.splice(i, 1);
                break;
            }
        }
    }
    return true;
}

function wetnessDropRecord(buckets, slotMap, slot, index, record) {
    let list = buckets[slot];
    if (list == null) return;
    list.splice(index, 1);
    if (record != null && slotMap[record.k] === record) delete slotMap[record.k];
}

function wetnessIsLivingEntity(entity) {
    try {
        return entity != null && entity.isLiving() === true;
    } catch (error) {
        return false;
    }
}

function wetnessIsAliveEntity(entity) {
    try {
        return entity != null && entity.isAlive() === true;
    } catch (error) {
        return false;
    }
}

function wetnessIsRemovedEntity(entity) {
    try {
        if (entity == null) return true;
        if (typeof entity.isRemoved === 'function') return entity.isRemoved() === true;
    } catch (error) {
        return true;
    }
    return false;
}

function wetnessEntityIsInWater(entity) {
    try {
        return entity != null && entity.isInWater() === true;
    } catch (error) {
        return false;
    }
}

function wetnessEntityIsPlayer(entity) {
    try {
        return entity != null && entity.isPlayer() === true;
    } catch (error) {
        return false;
    }
}

function wetnessIsServerEntity(entity) {
    try {
        if (entity == null) return false;
        let level = entity.level;
        if (level == null) return false;
        return level.isClientSide() !== true;
    } catch (error) {
        return false;
    }
}

function wetnessIsOverworldLevel(level) {
    if (level == null) return false;
    try {
        return String(level.dimension) === WETNESS_OVERWORLD_ID;
    } catch (error) {
        return false;
    }
}

// 仅玩家受头盔遮雨规则影响；其他生物仍按雨天正常湿润。
function wetnessPlayerHasHelmet(entity) {
    if (!wetnessEntityIsPlayer(entity)) return false;
    try {
        let helmet = entity.getItemBySlot('head');
        return helmet != null && !helmet.isEmpty();
    } catch (error) {
        console.log('[潮湿] 读取玩家头盔失败: ' + error);
        return false;
    }
}

// 附着/续期潮湿：冻结中跳过；剩余时间足够撑到下一次槽位时不再重复附着，减少对象分配和 addEffect 调用。
function wetnessApplyEntity(entity, effect, frozenCheck) {
    if (effect == null) return false;
    // 冻结中的实体不再重新附着潮湿；解冻后由时间轮下一次槽位处理按环境恢复。
    if (frozenCheck != null) {
        try {
            if (frozenCheck(entity)) return false;
        } catch (error) {}
    }
    let existing = entity.getEffect(effect);
    if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) return false;
    // 隐藏粒子避免雨天全场景生物持续产生效果粒子；HUD 图标仍显示。
    entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
    return true;
}

// 离水/自愈后把主世界干燥实体放回雨轮；它只在雨槽轮到且下雨时才续期。
function wetnessAddToRainWheelIfOverworld(entity) {
    try {
        if (entity == null) return false;
        let level = entity.level;
        if (!wetnessIsOverworldLevel(level)) return false;
        if (wetnessEntityIsInWater(entity) === true) return false;
        if (!wetnessIsAliveEntity(entity) || wetnessIsRemovedEntity(entity)) return false;
        let id = wetnessEntityId(entity);
        if (id == null) return false;
        return wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, entity, id, wetnessEntityIsPlayer(entity));
    } catch (error) {
        return false;
    }
}

function wetnessAttachEntity(entity, levelOverride) {
    if (entity == null) return;
    if (!wetnessIsLivingEntity(entity) || !wetnessIsAliveEntity(entity)) return;
    if (wetnessIsRemovedEntity(entity)) return;

    let level = levelOverride;
    if (level == null) {
        try {
            level = entity.level;
        } catch (error) {
            level = null;
        }
    }
    if (level == null) return;
    let serverSide = false;
    try {
        serverSide = level.isClientSide() !== true;
    } catch (error) {
        serverSide = false;
    }
    if (!serverSide) return;

    let id = wetnessEntityId(entity);
    if (id == null) return;
    wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, entity);
    wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, entity);

    if (wetnessEntityIsInWater(entity)) {
        // 水中实体只进水中轮（任意维度都续期），不再同时进入雨轮。
        wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, entity, id, false);
        let effect = wetnessGetEffect();
        if (effect != null) wetnessApplyEntity(entity, effect, global.isFrozen);
    } else if (wetnessIsOverworldLevel(level)) {
        // 干燥的主世界实体只进雨轮，雨天由雨槽检查 isRainingAt。
        wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, entity, id, wetnessEntityIsPlayer(entity));
    }
}

function wetnessDetachEntity(entity) {
    if (entity == null) return;
    wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, entity);
    wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, entity);
}

// ---- startup_scripts 转发的全局生命周期钩子 ----

// 入水立即附着，并转入水中 40 槽续期轮（同时移出雨轮避免重复检测）。
global.wetnessOnEnterWater = function (entity) {
    try {
        if (!wetnessIsServerEntity(entity)) return;
        if (!wetnessIsLivingEntity(entity) || !wetnessIsAliveEntity(entity)) return;
        if (wetnessIsRemovedEntity(entity)) return;
        if (!wetnessEntityIsInWater(entity)) return;
        let id = wetnessEntityId(entity);
        if (id == null) return;
        wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, entity);
        wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, entity, id, false);
        let effect = wetnessGetEffect();
        if (effect != null) wetnessApplyEntity(entity, effect, global.isFrozen);
    } catch (error) {
        console.log('[潮湿] 入水处理失败: ' + error);
    }
};

// 离水只取消水中续期，不主动移除效果，让已有潮湿自然衰减（主世界实体回到雨轮，雨中仍可由雨水续期）。
global.wetnessOnLeaveWater = function (entity) {
    try {
        if (entity == null) return;
        wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, entity);
        wetnessAddToRainWheelIfOverworld(entity);
    } catch (error) {
        console.log('[潮湿] 离水处理失败: ' + error);
    }
};

global.wetnessOnEntityJoinLevel = function (entity, level) {
    try {
        wetnessAttachEntity(entity, level);
    } catch (error) {
        console.log('[潮湿] 实体加入世界处理失败: ' + error);
    }
};

global.wetnessOnEntityChangedDimension = function (entity) {
    try {
        wetnessAttachEntity(entity);
    } catch (error) {
        console.log('[潮湿] 实体跨维度处理失败: ' + error);
    }
};

global.wetnessOnEntityLeaveLevel = function (entity) {
    try {
        wetnessDetachEntity(entity);
    } catch (error) {
        console.log('[潮湿] 实体离开世界处理失败: ' + error);
    }
};

global.wetnessOnEntityDeath = function (entity) {
    try {
        wetnessDetachEntity(entity);
    } catch (error) {
        console.log('[潮湿] 实体死亡处理失败: ' + error);
    }
};

global.wetnessOnLevelUnload = function (level) {
    try {
        if (level == null) return;
        let dimensionId = '';
        try {
            dimensionId = String(level.dimension);
        } catch (error) {
            dimensionId = '';
        }
        wetnessPruneWheelDimension(wetnessWaterBuckets, wetnessWaterSlots, dimensionId);
        wetnessPruneWheelDimension(wetnessRainBuckets, wetnessRainSlots, dimensionId);
        if (wetnessOverworldLevel != null) {
            let cachedId = '';
            try {
                cachedId = String(wetnessOverworldLevel.dimension);
            } catch (error) {
                cachedId = '';
            }
            if (cachedId === dimensionId) wetnessOverworldLevel = null;
        }
    } catch (error) {
        console.log('[潮湿] 维度卸载清理失败: ' + error);
    }
};

function wetnessPruneWheelDimension(buckets, slotMap, dimensionId) {
    let kept = [];
    for (let slot = 0; slot < WETNESS_SLOT_COUNT; slot++) {
        let list = buckets[slot];
        if (list == null) {
            buckets[slot] = [];
            continue;
        }
        let remaining = [];
        for (let i = 0; i < list.length; i++) {
            let record = list[i];
            if (record == null || record.e == null) continue;
            let entity = record.e;
            if (wetnessIsRemovedEntity(entity) || !wetnessIsAliveEntity(entity)) continue;
            let entityLevel = null;
            try {
                entityLevel = entity.level;
            } catch (error) {
                entityLevel = null;
            }
            if (entityLevel == null) continue;
            let entityDimension = '';
            try {
                entityDimension = String(entityLevel.dimension);
            } catch (error) {
                entityDimension = '';
            }
            if (dimensionId !== '' && entityDimension === dimensionId) continue;
            remaining.push(record);
            kept.push(record);
        }
        buckets[slot] = remaining;
    }
    for (let key of Object.keys(slotMap)) delete slotMap[key];
    for (let i = 0; i < kept.length; i++) {
        let record = kept[i];
        slotMap[record.k] = record;
    }
}

// 脚本加载或 /reload 后首次 tick 一次性扫描当前世界重建全部时间轮。
function wetnessRebuild(server, effect, frozenCheck) {
    wetnessResetState();
    if (effect == null) {
        wetnessInitialized = true;
        return;
    }
    let levels = null;
    try {
        levels = server.getAllLevels();
    } catch (error) {
        levels = null;
    }
    if (levels != null) {
        for (let level of levels) {
            if (level == null) continue;
            let serverSide = true;
            try {
                serverSide = level.isClientSide() !== true;
            } catch (error) {
                serverSide = true;
            }
            if (!serverSide) continue;
            let isOverworld = wetnessIsOverworldLevel(level);
            if (isOverworld) wetnessOverworldLevel = level;
            let entities = null;
            try {
                entities = level.getAllEntities();
            } catch (error) {
                entities = null;
            }
            if (entities == null) continue;
            for (let entity of entities) {
                if (entity == null) continue;
                if (!wetnessIsLivingEntity(entity) || !wetnessIsAliveEntity(entity)) continue;
                if (wetnessIsRemovedEntity(entity)) continue;
                let id = wetnessEntityId(entity);
                if (id == null) continue;
                if (wetnessEntityIsInWater(entity)) {
                    // 水中实体只进水轮；与雨轮互斥。
                    wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, entity, id, false);
                    wetnessApplyEntity(entity, effect, frozenCheck);
                } else if (isOverworld) {
                    wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, entity, id, wetnessEntityIsPlayer(entity));
                }
            }
        }
    }
    wetnessInitialized = true;
}

// 水中续期：每 tick 只处理一个槽位；循环内联判定与附着，减少逐实体 JS 调用。
function wetnessProcessWaterSlot(slot, effect, frozenCheck) {
    let bucket = wetnessWaterBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    for (let i = bucket.length - 1; i >= 0; i--) {
        let record = bucket[i];
        let entity = record.e;
        if (entity == null) {
            bucket.splice(i, 1);
            continue;
        }
        if (entity.isAlive() !== true) {
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, slot, i, record);
            continue;
        }
        // 兜底自愈：漏掉离水事件时移除续期让效果自然衰减，主世界实体回到雨轮。
        if (entity.isInWater() !== true) {
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, slot, i, record);
            wetnessAddToRainWheelIfOverworld(entity);
            continue;
        }
        if (frozenCheck != null) {
            if (frozenCheck(entity)) continue;
        }
        let existing = entity.getEffect(effect);
        if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) continue;
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
    }
}

// 雨天错峰：每 tick 只处理一个槽位；雨轮只含主世界且不在水中的生物。
function wetnessProcessRainSlot(slot, level, effect, frozenCheck) {
    if (level == null) return;
    let bucket = wetnessRainBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    // 相邻实体数值坐标缓存：同坐标共享 isRainingAt 结果，不再按实体拼接字符串键。
    let cacheValid = false;
    let cacheX = 0;
    let cacheY = 0;
    let cacheZ = 0;
    let cacheRain = false;
    for (let i = bucket.length - 1; i >= 0; i--) {
        let record = bucket[i];
        let entity = record.e;
        if (entity == null) {
            bucket.splice(i, 1);
            continue;
        }
        if (entity.isAlive() !== true) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, slot, i, record);
            continue;
        }
        // 跨维度兜底：漏掉跨维度事件时在此剔除，其他维度完全不查雨。
        let entityLevel = entity.level;
        if (entityLevel == null || String(entityLevel.dimension) !== WETNESS_OVERWORLD_ID) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, slot, i, record);
            continue;
        }
        // 兜底自愈：漏掉入水事件时转入水轮并立即附着，不再在雨轮重复检测。
        if (entity.isInWater() === true) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, slot, i, record);
            let movedId = wetnessEntityId(entity);
            if (movedId != null) {
                wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, entity, movedId, false);
                wetnessApplyEntity(entity, effect, frozenCheck);
            }
            continue;
        }
        let pos = entity.blockPosition();
        let px = pos.getX();
        let py = pos.getY();
        let pz = pos.getZ();
        let rainingAt = false;
        if (cacheValid && px === cacheX && py === cacheY && pz === cacheZ) {
            rainingAt = cacheRain;
        } else {
            rainingAt = entityLevel.isRainingAt(pos) === true;
            cacheX = px;
            cacheY = py;
            cacheZ = pz;
            cacheRain = rainingAt;
            cacheValid = true;
        }
        if (!rainingAt) continue;
        // 玩家头部装备栏非空时视为戴头盔遮雨；非玩家生物不查头盔槽。
        if (record.p) {
            let helmeted = false;
            try {
                let helmet = entity.getItemBySlot('head');
                helmeted = helmet != null && !helmet.isEmpty();
            } catch (error) {
                console.log('[潮湿] 读取玩家头盔失败: ' + error);
                helmeted = false;
            }
            if (helmeted) continue;
        }
        if (frozenCheck != null) {
            if (frozenCheck(entity)) continue;
        }
        let existing = entity.getEffect(effect);
        if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) continue;
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
    }
}

// 初始化时间轮结构（脚本加载/重载时执行）。
wetnessResetState();

ServerEvents.tick(event => {
    try {
        let server = event.server;
        if (server == null) return;
        let effect = wetnessGetEffect();
        if (effect == null) return;

        let tick = server.getTickCount();
        let isRebuild = !wetnessInitialized;
        let slot = tick % WETNESS_SLOT_COUNT;
        if (slot < 0) slot += WETNESS_SLOT_COUNT;

        let waterBucket = wetnessWaterBuckets[slot];
        let rainBucket = wetnessRainBuckets[slot];
        let hasWater = waterBucket != null && waterBucket.length > 0;
        let hasRainCandidates = rainBucket != null && rainBucket.length > 0;
        if (!isRebuild && !hasWater && !hasRainCandidates) return;

        let rainActive = false;
        if (!isRebuild && hasRainCandidates && wetnessOverworldLevel != null) {
            try {
                rainActive = wetnessOverworldLevel.isRaining() === true;
            } catch (error) {
                rainActive = false;
            }
        }
        if (!isRebuild && !hasWater && !rainActive) return;

        // 冻结判定每 tick 取一次全局函数引用，热点内不再逐实体查找 global。
        let frozenCheck = global.isFrozen;

        global.perfTime('weather-wetness-serverTick', () => {
            if (isRebuild) {
                global.perfTime('weather-wetness-rebuild', () => {
                    wetnessRebuild(server, effect, frozenCheck);
                });
                return;
            }
            if (waterBucket != null && waterBucket.length > 0) {
                global.perfTime('weather-wetness-water-slot', () => {
                    wetnessProcessWaterSlot(slot, effect, frozenCheck);
                });
            }
            if (rainActive && rainBucket != null && rainBucket.length > 0) {
                global.perfTime('weather-wetness-rain-slot', () => {
                    wetnessProcessRainSlot(slot, wetnessOverworldLevel, effect, frozenCheck);
                });
            }
        });
    } catch (error) {
        console.log('[潮湿] 本轮刷新失败: ' + error);
    }
});

ServerEvents.unloaded(event => {
    try {
        wetnessResetState();
    } catch (error) {
        console.log('[潮湿] 服务端卸载清理失败: ' + error);
    }
});
