// priority: 1000
// ==========================================
// 潮湿效果：雨天暴露或处于水中的生物获得 3 秒 cataclysm:wetness。
// 玩家雨天戴着头部装备（头盔槽非空）时视为遮雨，不附着潮湿；
// 入水分支优先判断，因此玩家在水中仍会湿润，不受头盔影响。
// 方案 B + 批量环境查询（WetAD1448 阶段 D）：
// 1. 入水/离水由 startup_scripts/weather_wetness/main.js 转发的 MoreCallback
//    LivingEnterWaterEvent / LivingLeaveWaterEvent 驱动：入水立即附着，离水只取消续期，让效果自然衰减。
// 2. 40 槽时间轮：水中实体按实体 id 稳定分桶，每 40 tick 仅在水中续期；
//    主世界干燥生物按实体 id 稳定分 40 桶，仅主世界下雨时检查真实 isRainingAt；
//    其他维度完全不查雨，晴天不遍历干燥生物。
// 3. 水中轮与雨轮互斥：水中实体只留在水轮续期，不再同时留在雨轮被重复检测；
//    入水/离水事件与槽位自愈负责在两轮之间迁移，离水后主世界实体回到雨轮等待按雨续期。
// 4. 热路径环境检测走 MoreCallback 通用批量查询：水槽 FLAG_WATER（有效性 + 跨维度水状态），
//    雨槽 FLAG_ALL（有效性 + 维度 + 水状态 + 实际 isRainingAt，兼顾漏事件迁移）。
//    每槽一次 copyFrom + query，避免逐实体 JS 到 Java 的环境查询往返；
//    查询容器复用会清空输入并覆盖旧结果，脚本使用独立源批次并按索引立即读取结果，不跨查询保存结果对象。
//    未找到查询类或查询失败时明确记录并停止热路径处理，不静默退回逐实体检测。
// 5. 性能：槽位循环内联业务判定（冻结/头盔/效果读取/附着），保留 A 低开销思路，
//    不再在热循环里做逐实体有效性/维度/水雨环境读取与重复检查。
// 6. 实体加入/离开世界、死亡、跨维度、维度卸载与一次性重载重建负责生命周期与引用清理；
//    多维度水槽使用主世界（缺失时回退首个服务端维度）作为查询参考维度，雨槽只使用主世界。
// 7. 保留冻结中禁止重湿、解冻后由时间轮下一次槽位及时恢复，以及 global.isWet / removeWetness。
// 8. 保留总耗时埋点 weather-wetness-serverTick 及子埋点；首次真正执行批量查询时输出一次日志，
//    并提供 global.wetnessBatchReport() 计数。
// 9. 独立分段诊断默认关闭；禁用态热循环不含任何分段判断/计时，开启后走独立诊断路径。
// 10. 潮湿↔着火抵消：带潮湿的实体每 tick 由独立的小集合（wetnessFireWatch）检查一次；
//     同时存在潮湿与着火时按剩余时长做减法 c = min(潮湿剩余, 着火剩余)，两侧各减 c，
//     先耗尽的一侧立即失效：潮湿归零移除效果，着火归零清理原版剩余火 tick 与 MoreFire 火焰。
//     集合只记录已附着潮湿的实体，无潮湿时零开销；潮湿自然到期按记录 tick 惰性清理。
// ==========================================

const WETNESS_EFFECT_ID = 'cataclysm:wetness';
const WETNESS_DURATION_TICKS = 60;
const WETNESS_INTERVAL_TICKS = 40;
const WETNESS_SLOT_COUNT = WETNESS_INTERVAL_TICKS;
const WETNESS_REFRESH_THRESHOLD_TICKS = WETNESS_INTERVAL_TICKS;
const WETNESS_OVERWORLD_ID = 'minecraft:overworld';
const WETNESS_QUERY_CLASS_ID = 'com.morecallback.EntityEnvironmentQuery';
const WETNESS_BATCH_CLASS_ID = 'com.morecallback.EntityEnvironmentBatch';

// 独立分段诊断默认关闭；基准复测保持关闭，开启/复原方法见 README 潮湿系统一节。
const WETNESS_DIAG_DEFAULT_ENABLED = false;
const WETNESS_DIAG_SAMPLE_STRIDE = 8;
const WETNESS_DIAG_SEGMENTS = [
    'envQuery',
    'resultRead',
    'helmet',
    'freeze',
    'effectRead',
    'attach',
    'maintenance'
];

// MoreCallback 通用批量环境查询类与位标志。
let wetnessQueryClass = null;
let wetnessBatchClass = null;
let wetnessFlagWater = 1;
let wetnessFlagAll = 3;
let wetnessResultInvalid = 2;
let wetnessResultNonReferenceDimension = 4;
let wetnessResultInWater = 8;
let wetnessResultRainingAt = 32;

try {
    if (typeof Java !== 'undefined' && Java != null && typeof Java.tryLoadClass === 'function') {
        wetnessQueryClass = Java.tryLoadClass(WETNESS_QUERY_CLASS_ID);
        wetnessBatchClass = Java.tryLoadClass(WETNESS_BATCH_CLASS_ID);
    }
} catch (error) {
    wetnessQueryClass = null;
    wetnessBatchClass = null;
    console.log('[潮湿] 加载批量环境查询类失败: ' + error);
}

if (wetnessQueryClass == null || wetnessBatchClass == null) {
    console.log('[潮湿] 批量环境查询类不可用(' + WETNESS_QUERY_CLASS_ID + ', ' + WETNESS_BATCH_CLASS_ID + ')；热路径将停止处理且不退回逐实体检测');
} else {
    try {
        let flagWater = wetnessQueryClass.FLAG_WATER;
        let flagAll = wetnessQueryClass.FLAG_ALL;
        let resultInvalid = wetnessQueryClass.RESULT_INVALID;
        let resultNonReference = wetnessQueryClass.RESULT_NON_REFERENCE_DIMENSION;
        let resultInWater = wetnessQueryClass.RESULT_IN_WATER;
        let resultRainingAt = wetnessQueryClass.RESULT_RAINING_AT;
        if (typeof flagWater === 'number') wetnessFlagWater = flagWater;
        if (typeof flagAll === 'number') wetnessFlagAll = flagAll;
        if (typeof resultInvalid === 'number') wetnessResultInvalid = resultInvalid;
        if (typeof resultNonReference === 'number') wetnessResultNonReferenceDimension = resultNonReference;
        if (typeof resultInWater === 'number') wetnessResultInWater = resultInWater;
        if (typeof resultRainingAt === 'number') wetnessResultRainingAt = resultRainingAt;
    } catch (error) {
        console.log('[潮湿] 读取批量查询位标志失败: ' + error);
    }
}

// 效果对象只在首次访问时查询，避免反复访问注册表。
let wetnessEffectCache = null;
let wetnessEffectResolved = false;

// 40 槽时间轮：water 只保存水中续期实体（任意维度），rain 只保存主世界且不在水中的雨水检测候选。
// 桶内条目为记录对象 { e: 实体, k: 键, s: 槽位, p: 是否玩家, f: 冻结能力 }，两个轮互斥不重复收录。
// f 取值：1 可冻结（使用 tide$isFrozen 快路径）、0 不可冻结、-1 未探测到冻结接口（回退 global.isFrozen）。
// 每槽另有独立 MoreCallback EntityEnvironmentBatch 作为批量查询源，与记录数组严格同序。
let wetnessWaterBuckets = [];
let wetnessRainBuckets = [];
let wetnessWaterSlots = {};
let wetnessRainSlots = {};
let wetnessWaterEntityBatches = [];
let wetnessRainEntityBatches = [];
let wetnessEnvQuery = null;
let wetnessQueryBatch = null;
let wetnessQueryReady = false;
let wetnessQueryState = wetnessNewQueryState();
let wetnessOverworldLevel = null;
let wetnessFallbackLevel = null;
let wetnessInitialized = false;

// 潮湿↔着火抵消监视集合：键为 'i' + 实体 id，值 { e: 实体, k: 键, t: 预计失效服务端 tick }。
// 只在实体带潮湿期间存在，避免每 tick 遍历全服生物；wetnessNowTick 由 ServerEvents.tick 每 tick 刷新。
let wetnessFireWatch = {};
let wetnessFireWatchCount = 0;
let wetnessNowTick = 0;

// 诊断状态与开关；默认关闭时热路径不读取、不调用任何诊断函数。
let wetnessDiagEnabled = WETNESS_DIAG_DEFAULT_ENABLED;
let wetnessDiagState = wetnessDiagCreateState();

function wetnessNewQueryState() {
    return {
        queryClass: WETNESS_QUERY_CLASS_ID,
        waterQueries: 0,
        rainQueries: 0,
        entitiesQueried: 0,
        failures: 0,
        unavailableEvents: 0,
        loggedWater: false,
        loggedRain: false,
        loggedUnavailable: false,
        loggedFailure: false
    };
}

global.wetnessBatchReport = function () {
    let state = wetnessQueryState;
    return {
        ready: wetnessQueryReady,
        queryClass: state.queryClass,
        waterQueries: state.waterQueries,
        rainQueries: state.rainQueries,
        entitiesQueried: state.entitiesQueried,
        failures: state.failures,
        unavailableEvents: state.unavailableEvents,
        loggedWater: state.loggedWater,
        loggedRain: state.loggedRain
    };
};

function wetnessDiagCreateState() {
    let segments = {};
    for (let i = 0; i < WETNESS_DIAG_SEGMENTS.length; i++) {
        segments[WETNESS_DIAG_SEGMENTS[i]] = { hits: 0, totalNs: 0, maxNs: 0 };
    }
    return { samples: 0, records: 0, cursor: 0, segments: segments };
}

function wetnessDiagNow() {
    try {
        if (typeof MCUtil !== 'undefined' && MCUtil != null && typeof MCUtil.getNanos === 'function') {
            return MCUtil.getNanos();
        }
    } catch (error) {}
    return Date.now() * 1000000;
}

// 记录采样命中的分段耗时并返回当前时间戳，供下一段继续计时。
function wetnessDiagRecord(state, segment, startNs) {
    let now = wetnessDiagNow();
    let seg = state.segments[segment];
    let elapsed = now - startNs;
    if (elapsed < 0) elapsed = 0;
    seg.hits++;
    seg.totalNs += elapsed;
    if (elapsed > seg.maxNs) seg.maxNs = elapsed;
    return now;
}

function wetnessDiagAddElapsed(state, segment, startNs) {
    let now = wetnessDiagNow();
    let seg = state.segments[segment];
    let elapsed = now - startNs;
    if (elapsed < 0) elapsed = 0;
    seg.hits++;
    seg.totalNs += elapsed;
    if (elapsed > seg.maxNs) seg.maxNs = elapsed;
}

global.wetnessDiagSetEnabled = function (enabled) {
    wetnessDiagEnabled = enabled === true;
    if (wetnessDiagEnabled && wetnessDiagState == null) {
        wetnessDiagState = wetnessDiagCreateState();
    }
    return wetnessDiagEnabled;
};

global.wetnessDiagIsEnabled = function () {
    return wetnessDiagEnabled;
};

global.wetnessDiagReset = function () {
    wetnessDiagState = wetnessDiagCreateState();
    return true;
};

global.wetnessDiagReport = function () {
    let state = wetnessDiagState;
    let scale = state.samples > 0 ? state.records / state.samples : 0;
    let segments = {};
    for (let i = 0; i < WETNESS_DIAG_SEGMENTS.length; i++) {
        let name = WETNESS_DIAG_SEGMENTS[i];
        let seg = state.segments[name];
        segments[name] = {
            hits: seg.hits,
            totalNs: seg.totalNs,
            totalMs: seg.totalNs / 1000000,
            avgNs: seg.hits > 0 ? seg.totalNs / seg.hits : 0,
            maxNs: seg.maxNs,
            estTotalMs: seg.totalNs * scale / 1000000
        };
    }
    return {
        enabled: wetnessDiagEnabled,
        records: state.records,
        samples: state.samples,
        stride: WETNESS_DIAG_SAMPLE_STRIDE,
        segments: segments
    };
};

global.wetnessDiagLog = function () {
    let report = global.wetnessDiagReport();
    console.log('[潮湿诊断] enabled=' + report.enabled + ' records=' + report.records + ' samples=' + report.samples + ' stride=' + report.stride);
    for (let i = 0; i < WETNESS_DIAG_SEGMENTS.length; i++) {
        let name = WETNESS_DIAG_SEGMENTS[i];
        let seg = report.segments[name];
        console.log('[潮湿诊断] ' + name + ' hits=' + seg.hits + ' avgUs=' + (seg.avgNs / 1000).toFixed(2) + ' maxMs=' + (seg.maxNs / 1000000).toFixed(3) + ' estTotalMs=' + seg.estTotalMs.toFixed(3));
    }
    return report;
};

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
    let removed = false;
    try {
        removed = entity.removeEffect(effect);
    } catch (error) {
        removed = false;
    }
    wetnessFireWatchRemove(entity);
    return removed;
};

function wetnessClearBatchArray(batches) {
    if (batches == null) return;
    for (let i = 0; i < batches.length; i++) {
        let batch = batches[i];
        if (batch == null) continue;
        try {
            batch.clear();
        } catch (error) {}
    }
}

function wetnessResetState() {
    // 重建/重载前先清掉源批次和查询批次持有的实体引用，避免旧维度/旧世界对象残留。
    wetnessClearBatchArray(wetnessWaterEntityBatches);
    wetnessClearBatchArray(wetnessRainEntityBatches);
    if (wetnessQueryBatch != null) {
        try {
            wetnessQueryBatch.clear();
        } catch (error) {}
    }
    wetnessWaterBuckets = [];
    wetnessRainBuckets = [];
    wetnessWaterEntityBatches = [];
    wetnessRainEntityBatches = [];
    for (let i = 0; i < WETNESS_SLOT_COUNT; i++) {
        wetnessWaterBuckets.push([]);
        wetnessRainBuckets.push([]);
        if (wetnessBatchClass != null) {
            try {
                wetnessWaterEntityBatches.push(new wetnessBatchClass());
                wetnessRainEntityBatches.push(new wetnessBatchClass());
            } catch (error) {
                wetnessWaterEntityBatches.push(null);
                wetnessRainEntityBatches.push(null);
            }
        } else {
            wetnessWaterEntityBatches.push(null);
            wetnessRainEntityBatches.push(null);
        }
    }
    wetnessWaterSlots = {};
    wetnessRainSlots = {};
    wetnessOverworldLevel = null;
    wetnessFallbackLevel = null;
    wetnessInitialized = false;
    wetnessFireWatch = {};
    wetnessFireWatchCount = 0;
    wetnessQueryReady = false;
    wetnessEnvQuery = null;
    wetnessQueryBatch = null;
    if (wetnessQueryClass != null && wetnessBatchClass != null) {
        try {
            wetnessEnvQuery = new wetnessQueryClass();
            wetnessQueryBatch = new wetnessBatchClass();
            wetnessQueryReady = true;
        } catch (error) {
            wetnessQueryReady = false;
            wetnessEnvQuery = null;
            wetnessQueryBatch = null;
            console.log('[潮湿] 批量环境查询初始化失败: ' + error);
        }
    }
    wetnessQueryState = wetnessNewQueryState();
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

// ---- 潮湿与实体着火互相抵消 ----

// 登记/刷新带潮湿实体；t 为预计自然失效的服务端 tick，用于惰性清理过期条目。
function wetnessFireWatchAdd(entity, durationTicks) {
    if (entity == null) return false;
    let id = wetnessEntityId(entity);
    if (id == null) return false;
    let duration = typeof durationTicks === 'number' && durationTicks > 0
        ? durationTicks
        : WETNESS_DURATION_TICKS;
    let key = 'i' + id;
    let expireTick = wetnessNowTick + duration;
    let record = wetnessFireWatch[key];
    if (record === undefined) {
        wetnessFireWatch[key] = { e: entity, k: key, t: expireTick };
        wetnessFireWatchCount++;
        return true;
    }
    record.e = entity;
    record.k = key;
    record.t = expireTick;
    return true;
}

function wetnessFireWatchRemove(entity) {
    if (entity == null) return false;
    let id = wetnessEntityId(entity);
    if (id == null) return false;
    let key = 'i' + id;
    if (wetnessFireWatch[key] === undefined) return false;
    delete wetnessFireWatch[key];
    wetnessFireWatchCount--;
    if (wetnessFireWatchCount < 0) wetnessFireWatchCount = 0;
    return true;
}

// 维度卸载时清掉该维度实体的监视条目，避免持有已卸载世界的实体引用。
function wetnessFireWatchPruneLevel(unloadDim) {
    if (unloadDim == null) return;
    for (let key in wetnessFireWatch) {
        let record = wetnessFireWatch[key];
        if (record == null) continue;
        let dim = null;
        try {
            if (record.e != null && record.e.level != null) dim = record.e.level.dimension;
        } catch (error) {
            dim = null;
        }
        if (dim == null || wetnessDimensionsEqual(dim, unloadDim)) {
            delete wetnessFireWatch[key];
            wetnessFireWatchCount--;
        }
    }
    if (wetnessFireWatchCount < 0) wetnessFireWatchCount = 0;
}

// 着火被完全抵消时清理原版剩余火 tick；冻结系统提供的熄火入口同时清理 MoreFire 自定义火焰。
function wetnessExtinguishFire(entity) {
    let extinguish = global.extinguishEntityFire;
    if (typeof extinguish === 'function') {
        try {
            if (extinguish(entity) === true) return true;
        } catch (error) {
            console.log('[潮湿] 调用熄火接口失败: ' + error);
        }
    }
    try {
        entity.setRemainingFireTicks(0);
        return true;
    } catch (error) {
        console.log('[潮湿] 清除原版火焰失败: ' + error);
        return false;
    }
}

// 潮湿只被削短时保留原效果的等级/环境/可见性与图标参数，移除后按缩短时长重新附着。
function wetnessSetEffectDuration(entity, effect, instance, newDuration) {
    try {
        let amplifier = instance.getAmplifier();
        let ambient = instance.isAmbient() === true;
        let visible = instance.isVisible() === true;
        let showIcon = instance.showIcon() === true;
        entity.removeEffect(effect);
        entity.addEffect(new MobEffectInstance(effect, newDuration, amplifier, ambient, visible, showIcon));
        return true;
    } catch (error) {
        console.log('[潮湿] 回写缩短后的潮湿时长失败: ' + error);
        return false;
    }
}

// 减法抵消：c = min(着火剩余 tick, 潮湿剩余 tick)，两侧各减 c；先耗尽的一侧立即失效。
function wetnessCancelFire(entity, effect, instance) {
    try {
        let fire = entity.getRemainingFireTicks();
        if (fire == null || !(fire > 0)) return false;
        let wet = instance.getDuration();
        if (wet == null || !(wet > 0)) return false;
        let cancel = fire < wet ? fire : wet;
        let newFire = fire - cancel;
        let newWet = wet - cancel;

        if (newFire <= 0) {
            wetnessExtinguishFire(entity);
        } else {
            try {
                entity.setRemainingFireTicks(newFire);
            } catch (error) {
                console.log('[潮湿] 回写缩短后的着火时长失败: ' + error);
            }
        }

        if (newWet <= 0) {
            try {
                entity.removeEffect(effect);
            } catch (error) {
                console.log('[潮湿] 移除耗尽潮湿失败: ' + error);
            }
            wetnessFireWatchRemove(entity);
        } else if (wetnessSetEffectDuration(entity, effect, instance, newWet)) {
            wetnessFireWatchAdd(entity, newWet);
        }
        return true;
    } catch (error) {
        console.log('[潮湿] 潮湿与着火抵消失败: ' + error);
        return false;
    }
}

// 每 tick 只遍历当前带潮湿的小集合；未着火时只读一次剩余火 tick，不查效果详情。
function wetnessTickFireCancel(effect, now) {
    if (wetnessFireWatchCount <= 0) return;
    for (let key in wetnessFireWatch) {
        let record = wetnessFireWatch[key];
        if (record == null) continue;
        if (record.t <= now) {
            delete wetnessFireWatch[key];
            wetnessFireWatchCount--;
            continue;
        }
        let entity = record.e;
        if (entity == null) {
            delete wetnessFireWatch[key];
            wetnessFireWatchCount--;
            continue;
        }
        let fire = 0;
        try {
            fire = entity.getRemainingFireTicks();
        } catch (error) {
            continue;
        }
        if (fire == null || !(fire > 0)) continue;
        let instance = null;
        try {
            instance = entity.getEffect(effect);
        } catch (error) {
            instance = null;
        }
        if (instance == null) {
            delete wetnessFireWatch[key];
            wetnessFireWatchCount--;
            continue;
        }
        wetnessCancelFire(entity, effect, instance);
    }
    if (wetnessFireWatchCount < 0) wetnessFireWatchCount = 0;
}

// 冻结能力只在入桶时探测一次；生产环境提供 global.isFreezableEntity，测试/自定义环境回退。
function wetnessFreezeCapability(entity) {
    let check = global.isFreezableEntity;
    if (typeof check !== 'function') return -1;
    try {
        return check(entity) === true ? 1 : 0;
    } catch (error) {
        return -1;
    }
}

// 轮内记录：缓存实体、桶键、槽位、是否玩家与冻结能力，热点循环只做 JS 属性读取。
function wetnessAddRecord(buckets, slotMap, entityBatches, entity, id, isPlayer) {
    let key = 'i' + id;
    if (slotMap[key] !== undefined) return false;
    let slot = wetnessSlotForId(id);
    let record = { e: entity, k: key, s: slot, p: isPlayer, f: wetnessFreezeCapability(entity) };
    buckets[slot].push(record);
    let batch = entityBatches != null ? entityBatches[slot] : null;
    if (batch != null) {
        try {
            batch.add(entity);
        } catch (error) {
            buckets[slot].pop();
            console.log('[潮湿] 批量容器加入实体失败: ' + error);
            return false;
        }
    }
    slotMap[key] = record;
    return true;
}

function wetnessRemoveRecord(buckets, slotMap, entityBatches, entity) {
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
                let batch = entityBatches != null ? entityBatches[record.s] : null;
                if (batch != null) {
                    try {
                        batch.removeAt(i);
                    } catch (error) {
                        console.log('[潮湿] 批量容器移除实体失败: ' + error);
                    }
                }
                break;
            }
        }
    }
    return true;
}

function wetnessDropRecord(buckets, slotMap, entityBatches, slot, index, record) {
    let list = buckets[slot];
    if (list == null) return;
    list.splice(index, 1);
    let batch = entityBatches != null ? entityBatches[slot] : null;
    if (batch != null) {
        batch.removeAt(index);
    }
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

// 维度比较：生产环境用 ResourceKey.equals 避免逐次 String 转换；测试/字符串维度直接比较。
function wetnessDimensionsEqual(a, b) {
    if (a == null || b == null) return false;
    if (typeof a === 'string' || typeof b === 'string') return String(a) === String(b);
    try {
        if (typeof a.equals === 'function') return a.equals(b) === true;
    } catch (error) {}
    return String(a) === String(b);
}

function wetnessIsOverworldLevel(level) {
    if (level == null) return false;
    try {
        let dim = level.dimension;
        if (typeof dim === 'string') return dim === WETNESS_OVERWORLD_ID;
        if (wetnessOverworldLevel != null) {
            let overworldDim = wetnessOverworldLevel.dimension;
            if (overworldDim != null && typeof overworldDim.equals === 'function'
                    && dim != null && typeof dim.equals === 'function') {
                return dim.equals(overworldDim) === true;
            }
        }
        return String(dim) === WETNESS_OVERWORLD_ID;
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
    if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) {
        wetnessFireWatchAdd(entity, existing.getDuration());
        return false;
    }
    // 隐藏粒子避免雨天全场景生物持续产生效果粒子；HUD 图标仍显示。
    entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
    wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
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
        return wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity, id, wetnessEntityIsPlayer(entity));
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
    wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity);
    wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity);

    if (wetnessEntityIsInWater(entity)) {
        // 水中实体只进水中轮（任意维度都续期），不再同时进入雨轮。
        wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity, id, false);
        let effect = wetnessGetEffect();
        if (effect != null) wetnessApplyEntity(entity, effect, global.isFrozen);
    } else if (wetnessIsOverworldLevel(level)) {
        // 干燥的主世界实体只进雨轮，雨天由雨槽检查 isRainingAt。
        wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity, id, wetnessEntityIsPlayer(entity));
    }
}

function wetnessDetachEntity(entity) {
    if (entity == null) return;
    wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity);
    wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity);
    wetnessFireWatchRemove(entity);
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
        wetnessRemoveRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity);
        wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity, id, false);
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
        wetnessRemoveRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity);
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
        let unloadDim = null;
        try {
            unloadDim = level.dimension;
        } catch (error) {
            unloadDim = null;
        }
        wetnessPruneWheelDimension(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, unloadDim);
        wetnessPruneWheelDimension(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, unloadDim);
        wetnessFireWatchPruneLevel(unloadDim);
        if (wetnessOverworldLevel != null) {
            let cachedDim = null;
            try {
                cachedDim = wetnessOverworldLevel.dimension;
            } catch (error) {
                cachedDim = null;
            }
            if (wetnessDimensionsEqual(cachedDim, unloadDim) || (cachedDim == null && unloadDim == null)) {
                wetnessOverworldLevel = null;
            }
        }
        if (wetnessFallbackLevel != null) {
            let fallbackDim = null;
            try {
                fallbackDim = wetnessFallbackLevel.dimension;
            } catch (error) {
                fallbackDim = null;
            }
            if (wetnessDimensionsEqual(fallbackDim, unloadDim) || (fallbackDim == null && unloadDim == null)) {
                wetnessFallbackLevel = null;
            }
        }
    } catch (error) {
        console.log('[潮湿] 维度卸载清理失败: ' + error);
    }
};

function wetnessPruneWheelDimension(buckets, slotMap, entityBatches, unloadDim) {
    let hasUnloadDim = unloadDim != null && unloadDim !== '';
    let unloadDimIsString = typeof unloadDim === 'string';
    let unloadDimHasEquals = !unloadDimIsString && hasUnloadDim && typeof unloadDim.equals === 'function';
    for (let slot = 0; slot < WETNESS_SLOT_COUNT; slot++) {
        let list = buckets[slot];
        let batch = entityBatches != null ? entityBatches[slot] : null;
        if (list == null) {
            buckets[slot] = [];
            if (batch != null) {
                try {
                    batch.clear();
                } catch (error) {}
            }
            continue;
        }
        for (let i = list.length - 1; i >= 0; i--) {
            let record = list[i];
            let drop = false;
            if (record == null || record.e == null) {
                drop = true;
            } else {
                let entity = record.e;
                if (wetnessIsRemovedEntity(entity) || !wetnessIsAliveEntity(entity)) {
                    drop = true;
                } else {
                    let entityLevel = null;
                    try {
                        entityLevel = entity.level;
                    } catch (error) {
                        entityLevel = null;
                    }
                    if (entityLevel == null) {
                        drop = true;
                    } else {
                        let sameDimension = false;
                        if (hasUnloadDim) {
                            let entityDim = null;
                            try {
                                entityDim = entityLevel.dimension;
                            } catch (error) {
                                entityDim = null;
                            }
                            if (unloadDimIsString) {
                                sameDimension = entityDim === unloadDim;
                            } else if (entityDim != null && typeof entityDim !== 'string' && unloadDimHasEquals) {
                                sameDimension = entityDim.equals(unloadDim) === true;
                            } else {
                                sameDimension = wetnessDimensionsEqual(entityDim, unloadDim);
                            }
                        }
                        if (sameDimension) drop = true;
                    }
                }
            }
            if (!drop) continue;
            list.splice(i, 1);
            if (batch != null) {
                try {
                    batch.removeAt(i);
                } catch (error) {
                    console.log('[潮湿] 维度卸载批量容器移除失败: ' + error);
                }
            }
            if (record != null && slotMap[record.k] === record) delete slotMap[record.k];
        }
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
            if (isOverworld) {
                wetnessOverworldLevel = level;
            } else if (wetnessFallbackLevel == null) {
                wetnessFallbackLevel = level;
            }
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
                    wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity, id, false);
                    wetnessApplyEntity(entity, effect, frozenCheck);
                } else {
                    if (isOverworld) {
                        wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, entity, id, wetnessEntityIsPlayer(entity));
                    }
                    // 重载前已带潮湿（含外部来源）的实体补登记，供着火抵消监视。
                    if (entity.hasEffect(effect)) wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
                }
            }
        }
    }
    wetnessInitialized = true;
}

function wetnessReportBatchUnavailable(kind, reason) {
    let state = wetnessQueryState;
    state.unavailableEvents++;
    if (!state.loggedUnavailable) {
        state.loggedUnavailable = true;
        console.log('[潮湿] 批量环境查询不可用(' + kind + '): ' + reason + '；热路径停止处理，不静默退回逐实体检测');
    }
}

function wetnessReportBatchFailure(kind, message) {
    let state = wetnessQueryState;
    state.failures++;
    if (!state.loggedFailure) {
        state.loggedFailure = true;
        console.log('[潮湿] 批量环境查询失败(' + kind + '): ' + message);
    }
}

function wetnessRunEnvironmentQuery(sourceBatch, referenceLevel, flags, kind) {
    if (!wetnessQueryReady || sourceBatch == null || referenceLevel == null
            || wetnessEnvQuery == null || wetnessQueryBatch == null) {
        wetnessReportBatchUnavailable(kind, referenceLevel == null ? '缺少参考维度' : '查询器未就绪');
        return null;
    }
    try {
        wetnessQueryBatch.copyFrom(sourceBatch);
        let result = wetnessEnvQuery.query(wetnessQueryBatch, referenceLevel, flags);
        let state = wetnessQueryState;
        let count = result.size();
        state.entitiesQueried += count;
        if (kind === 'water') {
            state.waterQueries++;
            if (!state.loggedWater) {
                state.loggedWater = true;
                console.log('[潮湿] 批量环境查询已生效(water): flags=' + flags + ' entities=' + count + ' queries=' + state.waterQueries);
            }
        } else {
            state.rainQueries++;
            if (!state.loggedRain) {
                state.loggedRain = true;
                console.log('[潮湿] 批量环境查询已生效(rain): flags=' + flags + ' entities=' + count + ' queries=' + state.rainQueries);
            }
        }
        return result;
    } catch (error) {
        wetnessReportBatchFailure(kind, String(error));
        try {
            if (wetnessQueryBatch != null) wetnessQueryBatch.clear();
        } catch (clearError) {}
        return null;
    }
}

function wetnessResolveWaterReference(bucket) {
    if (wetnessOverworldLevel != null) return wetnessOverworldLevel;
    if (wetnessFallbackLevel != null) return wetnessFallbackLevel;
    if (bucket != null) {
        for (let i = 0; i < bucket.length; i++) {
            let record = bucket[i];
            if (record == null || record.e == null) continue;
            try {
                let level = record.e.level;
                if (level != null) return level;
            } catch (error) {}
        }
    }
    return null;
}

// 水中续期快路径：每 tick 只处理一个槽位；环境检测一次批量完成，循环内联冻结/效果/附着。
function wetnessProcessWaterSlot(slot, effect, frozenCheck) {
    let bucket = wetnessWaterBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    let referenceLevel = wetnessResolveWaterReference(bucket);
    let result = wetnessRunEnvironmentQuery(
        wetnessWaterEntityBatches[slot], referenceLevel, wetnessFlagWater, 'water');
    if (result == null) return;
    if (result.size() !== bucket.length) {
        wetnessReportBatchFailure('water', '结果长度不一致 ' + result.size() + ' != ' + bucket.length);
        return;
    }
    let referenceIsOverworld = wetnessOverworldLevel != null;
    if (!referenceIsOverworld) referenceIsOverworld = wetnessIsOverworldLevel(referenceLevel);
    for (let i = bucket.length - 1; i >= 0; i--) {
        let record = bucket[i];
        let flags = result.getFlags(i);
        if ((flags & wetnessResultInvalid) !== 0) {
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, slot, i, record);
            continue;
        }
        let entity = record.e;
        // 水槽只认水状态；跨维度（NON_REFERENCE_DIMENSION）仍可续期，主世界判定仅用于漏离水事件回落雨轮。
        if ((flags & wetnessResultInWater) === 0) {
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, slot, i, record);
            if (referenceIsOverworld) {
                if ((flags & wetnessResultNonReferenceDimension) === 0) {
                    let movedId = wetnessEntityId(entity);
                    if (movedId != null) {
                        wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches,
                            entity, movedId, wetnessEntityIsPlayer(entity));
                    }
                }
            } else {
                wetnessAddToRainWheelIfOverworld(entity);
            }
            continue;
        }
        // 冻结判定：入桶时已缓存能力，生产快路径直接读取 tide$isFrozen；其他环境回退 global.isFrozen。
        let frozen = false;
        if (record.f === 1) {
            frozen = entity.tide$isFrozen() === true;
        } else if (record.f !== 0 && frozenCheck != null) {
            frozen = frozenCheck(entity) ? true : false;
        }
        if (frozen) continue;
        let existing = entity.getEffect(effect);
        if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) {
            wetnessFireWatchAdd(entity, existing.getDuration());
            continue;
        }
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
        wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
    }
}

// 雨天错峰快路径：每 tick 只处理一个槽位；雨轮只含主世界且不在水中的生物。
// FLAG_ALL 一次批量得到有效性、维度、水状态与实际 isRainingAt；漏掉入水事件的实体由水状态标记迁移回水轮。
function wetnessProcessRainSlot(slot, level, effect, frozenCheck) {
    if (level == null) return;
    let bucket = wetnessRainBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    let result = wetnessRunEnvironmentQuery(
        wetnessRainEntityBatches[slot], level, wetnessFlagAll, 'rain');
    if (result == null) return;
    if (result.size() !== bucket.length) {
        wetnessReportBatchFailure('rain', '结果长度不一致 ' + result.size() + ' != ' + bucket.length);
        return;
    }
    for (let i = bucket.length - 1; i >= 0; i--) {
        let record = bucket[i];
        let flags = result.getFlags(i);
        if ((flags & wetnessResultInvalid) !== 0) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            continue;
        }
        // 跨维度兜底：漏掉跨维度事件时在此剔除，其他维度完全不查雨。
        if ((flags & wetnessResultNonReferenceDimension) !== 0) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            continue;
        }
        let entity = record.e;
        // 兜底自愈：漏掉入水事件时转入水轮并立即附着，不再在雨轮重复检测。
        if ((flags & wetnessResultInWater) !== 0) {
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            let movedId = wetnessEntityId(entity);
            if (movedId != null) {
                wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity, movedId, false);
                wetnessApplyEntity(entity, effect, frozenCheck);
            }
            continue;
        }
        if ((flags & wetnessResultRainingAt) === 0) continue;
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
        // 冻结判定：与水中轮一致，生产快路径直接读取 tide$isFrozen。
        let frozen = false;
        if (record.f === 1) {
            frozen = entity.tide$isFrozen() === true;
        } else if (record.f !== 0 && frozenCheck != null) {
            frozen = frozenCheck(entity) ? true : false;
        }
        if (frozen) continue;
        let existing = entity.getEffect(effect);
        if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) {
            wetnessFireWatchAdd(entity, existing.getDuration());
            continue;
        }
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
        wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
    }
}

// 诊断路径（默认关闭时才不会进入）：沿用相同批量查询与业务判定，按采样记录各段耗时。
function wetnessProcessWaterSlotDiag(slot, effect, frozenCheck) {
    let bucket = wetnessWaterBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    let referenceLevel = wetnessResolveWaterReference(bucket);
    let diag = wetnessDiagState;
    let queryStart = wetnessDiagNow();
    let result = wetnessRunEnvironmentQuery(
        wetnessWaterEntityBatches[slot], referenceLevel, wetnessFlagWater, 'water');
    wetnessDiagAddElapsed(diag, 'envQuery', queryStart);
    if (result == null) return;
    if (result.size() !== bucket.length) {
        wetnessReportBatchFailure('water', '结果长度不一致 ' + result.size() + ' != ' + bucket.length);
        return;
    }
    let referenceIsOverworld = wetnessOverworldLevel != null;
    if (!referenceIsOverworld) referenceIsOverworld = wetnessIsOverworldLevel(referenceLevel);
    for (let i = bucket.length - 1; i >= 0; i--) {
        let diagHit = false;
        let diagStart = 0;
        diag.records++;
        if ((diag.cursor++ % WETNESS_DIAG_SAMPLE_STRIDE) === 0) {
            diagHit = true;
            diag.samples++;
            diagStart = wetnessDiagNow();
        }
        let record = bucket[i];
        let flags = result.getFlags(i);
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'resultRead', diagStart);
        if ((flags & wetnessResultInvalid) !== 0) {
            let maintenanceStart = diagHit ? wetnessDiagNow() : 0;
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, slot, i, record);
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'maintenance', maintenanceStart);
            continue;
        }
        let entity = record.e;
        if ((flags & wetnessResultInWater) === 0) {
            let maintenanceStart = diagHit ? wetnessDiagNow() : 0;
            wetnessDropRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, slot, i, record);
            if (referenceIsOverworld) {
                if ((flags & wetnessResultNonReferenceDimension) === 0) {
                    let movedId = wetnessEntityId(entity);
                    if (movedId != null) {
                        wetnessAddRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches,
                            entity, movedId, wetnessEntityIsPlayer(entity));
                    }
                }
            } else {
                wetnessAddToRainWheelIfOverworld(entity);
            }
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'maintenance', maintenanceStart);
            continue;
        }
        let freezeStart = diagHit ? wetnessDiagNow() : 0;
        let frozen = false;
        if (record.f === 1) {
            frozen = entity.tide$isFrozen() === true;
        } else if (record.f !== 0 && frozenCheck != null) {
            frozen = frozenCheck(entity) ? true : false;
        }
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'freeze', freezeStart);
        if (frozen) continue;
        let effectStart = diagHit ? wetnessDiagNow() : 0;
        let existing = entity.getEffect(effect);
        let skipEffect = existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS;
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'effectRead', effectStart);
        if (skipEffect) {
            wetnessFireWatchAdd(entity, existing.getDuration());
            continue;
        }
        let attachStart = diagHit ? wetnessDiagNow() : 0;
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
        wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'attach', attachStart);
    }
}

function wetnessProcessRainSlotDiag(slot, level, effect, frozenCheck) {
    if (level == null) return;
    let bucket = wetnessRainBuckets[slot];
    if (bucket == null || bucket.length === 0) return;
    let diag = wetnessDiagState;
    let queryStart = wetnessDiagNow();
    let result = wetnessRunEnvironmentQuery(
        wetnessRainEntityBatches[slot], level, wetnessFlagAll, 'rain');
    wetnessDiagAddElapsed(diag, 'envQuery', queryStart);
    if (result == null) return;
    if (result.size() !== bucket.length) {
        wetnessReportBatchFailure('rain', '结果长度不一致 ' + result.size() + ' != ' + bucket.length);
        return;
    }
    for (let i = bucket.length - 1; i >= 0; i--) {
        let diagHit = false;
        let diagStart = 0;
        diag.records++;
        if ((diag.cursor++ % WETNESS_DIAG_SAMPLE_STRIDE) === 0) {
            diagHit = true;
            diag.samples++;
            diagStart = wetnessDiagNow();
        }
        let record = bucket[i];
        let flags = result.getFlags(i);
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'resultRead', diagStart);
        if ((flags & wetnessResultInvalid) !== 0) {
            let maintenanceStart = diagHit ? wetnessDiagNow() : 0;
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'maintenance', maintenanceStart);
            continue;
        }
        if ((flags & wetnessResultNonReferenceDimension) !== 0) {
            let maintenanceStart = diagHit ? wetnessDiagNow() : 0;
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'maintenance', maintenanceStart);
            continue;
        }
        let entity = record.e;
        if ((flags & wetnessResultInWater) !== 0) {
            let maintenanceStart = diagHit ? wetnessDiagNow() : 0;
            wetnessDropRecord(wetnessRainBuckets, wetnessRainSlots, wetnessRainEntityBatches, slot, i, record);
            let movedId = wetnessEntityId(entity);
            if (movedId != null) {
                wetnessAddRecord(wetnessWaterBuckets, wetnessWaterSlots, wetnessWaterEntityBatches, entity, movedId, false);
                wetnessApplyEntity(entity, effect, frozenCheck);
            }
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'maintenance', maintenanceStart);
            continue;
        }
        if ((flags & wetnessResultRainingAt) === 0) continue;
        if (record.p) {
            let helmetStart = diagHit ? wetnessDiagNow() : 0;
            let helmeted = false;
            try {
                let helmet = entity.getItemBySlot('head');
                helmeted = helmet != null && !helmet.isEmpty();
            } catch (error) {
                console.log('[潮湿] 读取玩家头盔失败: ' + error);
                helmeted = false;
            }
            if (diagHit) diagStart = wetnessDiagRecord(diag, 'helmet', helmetStart);
            if (helmeted) continue;
        }
        let freezeStart = diagHit ? wetnessDiagNow() : 0;
        let frozen = false;
        if (record.f === 1) {
            frozen = entity.tide$isFrozen() === true;
        } else if (record.f !== 0 && frozenCheck != null) {
            frozen = frozenCheck(entity) ? true : false;
        }
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'freeze', freezeStart);
        if (frozen) continue;
        let effectStart = diagHit ? wetnessDiagNow() : 0;
        let existing = entity.getEffect(effect);
        let skipEffect = existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS;
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'effectRead', effectStart);
        if (skipEffect) {
            wetnessFireWatchAdd(entity, existing.getDuration());
            continue;
        }
        let attachStart = diagHit ? wetnessDiagNow() : 0;
        entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
        wetnessFireWatchAdd(entity, WETNESS_DURATION_TICKS);
        if (diagHit) diagStart = wetnessDiagRecord(diag, 'attach', attachStart);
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
        wetnessNowTick = tick;
        let isRebuild = !wetnessInitialized;
        let slot = tick % WETNESS_SLOT_COUNT;
        if (slot < 0) slot += WETNESS_SLOT_COUNT;

        let waterBucket = wetnessWaterBuckets[slot];
        let rainBucket = wetnessRainBuckets[slot];
        let hasWater = waterBucket != null && waterBucket.length > 0;
        let hasRainCandidates = rainBucket != null && rainBucket.length > 0;

        let rainActive = false;
        if (!isRebuild && hasRainCandidates && wetnessOverworldLevel != null) {
            try {
                rainActive = wetnessOverworldLevel.isRaining() === true;
            } catch (error) {
                rainActive = false;
            }
        }
        let runWheel = isRebuild || hasWater || (hasRainCandidates && rainActive);

        if (runWheel) {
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
                        if (wetnessDiagEnabled) {
                            wetnessProcessWaterSlotDiag(slot, effect, frozenCheck);
                        } else {
                            wetnessProcessWaterSlot(slot, effect, frozenCheck);
                        }
                    });
                }
                if (rainActive && rainBucket != null && rainBucket.length > 0) {
                    global.perfTime('weather-wetness-rain-slot', () => {
                        if (wetnessDiagEnabled) {
                            wetnessProcessRainSlotDiag(slot, wetnessOverworldLevel, effect, frozenCheck);
                        } else {
                            wetnessProcessRainSlot(slot, wetnessOverworldLevel, effect, frozenCheck);
                        }
                    });
                }
            });
        }

        // 潮湿与着火抵消独立于 40 槽刷新；只在存在带潮湿实体时遍历小集合。
        if (wetnessFireWatchCount > 0) {
            global.perfTime('weather-wetness-fireCancel', () => {
                wetnessTickFireCancel(effect, tick);
            });
        }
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
