// priority: 1000
// ==========================================
// 潮湿效果：雨天暴露或处于水中的生物获得 3 秒 cataclysm:wetness。
// 玩家雨天戴着头部装备（头盔槽非空）时视为遮雨，不附着潮湿；
// 入水分支优先判断，因此玩家在水中仍会湿润，不受头盔影响。
// 性能策略：
// 1. 每 2 秒开启一轮刷新；已有剩余超过 40 tick 时不重复 addEffect。
// 2. 每轮实体快照分成 4 片，连续 4 tick 处理，削平单 tick 尖峰。
// 3. 判断顺序为水 -> 雨天（按方块位置缓存）；岩浆和自定义流体不再触发。
// ==========================================

const WETNESS_EFFECT_ID = 'cataclysm:wetness';
const WETNESS_DURATION_TICKS = 60;
const WETNESS_INTERVAL_TICKS = 40;
const WETNESS_SHARD_COUNT = 4;
// 阈值等于刷新间隔：保证效果至少撑到下一次刷新，避免跳过导致断档。
const WETNESS_REFRESH_THRESHOLD_TICKS = WETNESS_INTERVAL_TICKS;

// 效果对象只在首次 tick 时查询，避免反复访问注册表。
let wetnessEffectCache = null;
let wetnessEffectResolved = false;
// 每轮刷新的实体快照与分片游标；下一轮开始前保持为空闲。
let wetnessNextCycleTick = -1;
let wetnessCandidates = [];
let wetnessShardSize = 0;
let wetnessShardIndex = 0;
let wetnessRainCache = {};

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
}

global.removeWetness = function (entity) {
    if (entity == null) return false;
    let effect = wetnessGetEffect();
    if (effect == null) return false;
    try {
        return entity.removeEffect(effect);
    } catch (error) {
        return false;
    }
}

function wetnessCollectCandidates(server) {
    let candidates = [];
    for (let level of server.getAllLevels()) {
        if (level == null) continue;
        for (let entity of level.getAllEntities()) {
            if (entity != null && entity.isLiving()) candidates.push(entity);
        }
    }
    return candidates;
}

// 仅玩家受头盔遮雨规则影响；其他生物仍按雨天正常湿润。
function wetnessPlayerHasHelmet(entity) {
    if (!entity.isPlayer()) return false;
    try {
        let helmet = entity.getItemBySlot('head');
        return helmet != null && !helmet.isEmpty();
    } catch (error) {
        console.log('[潮湿] 读取玩家头盔失败: ' + error);
        return false;
    }
}

function wetnessIsWet(entity, rainCache) {
    // 只有水触发液体分支；岩浆和其他自定义流体不再触发。
    // 入水优先返回，保证玩家在水中即使戴头盔也会湿润。
    if (entity.isInWater()) return true;

    // 雨天按维度 + 方块坐标缓存；同一轮分片共享，避免密集实体重复查高度图。
    let level = entity.level;
    if (level != null && level.isRaining()) {
        let pos = entity.blockPosition();
        let key = String(level.dimension) + '|' + pos.getX() + ',' + pos.getY() + ',' + pos.getZ();
        let cached = rainCache[key];
        if (cached === undefined) {
            cached = level.isRainingAt(pos);
            rainCache[key] = cached;
        }
        // 玩家头部装备栏非空时视为戴头盔遮雨，不再附着潮湿。
        if (cached) return !wetnessPlayerHasHelmet(entity);
    }

    return false;
}

function wetnessApply(entity, effect) {
    // 冻结中的实体不再重新附着潮湿；解冻后由下一轮扫描按环境重新判定。
    try {
        if (global.isFrozen != null && global.isFrozen(entity)) return;
    } catch (error) {}

    let existing = entity.getEffect(effect);
    // 剩余时间足够撑到下一轮时不再重复附着，减少对象分配和 addEffect 调用。
    if (existing != null && existing.getDuration() > WETNESS_REFRESH_THRESHOLD_TICKS) return;
    // 隐藏粒子避免雨天全场景生物持续产生效果粒子；HUD 图标仍显示。
    entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
}

ServerEvents.tick(event => {
    try {
        let server = event.server;
        if (server == null) return;
        let effect = wetnessGetEffect();
        if (effect == null) return;

        let tick = server.getTickCount();
        let isBuildTick = wetnessNextCycleTick < 0 || tick >= wetnessNextCycleTick;
        let isShardTick = !isBuildTick && wetnessCandidates.length > 0 && wetnessShardIndex < WETNESS_SHARD_COUNT;
        if (!isBuildTick && !isShardTick) return;

        global.perfTime('weather-wetness-serverTick', () => {
            if (isBuildTick) {
                global.perfTime('weather-wetness-cycle-build', () => {
                    wetnessCandidates = wetnessCollectCandidates(server);
                    wetnessShardSize = wetnessCandidates.length > 0
                        ? Math.ceil(wetnessCandidates.length / WETNESS_SHARD_COUNT)
                        : 0;
                    wetnessShardIndex = 0;
                    wetnessRainCache = {};
                    wetnessNextCycleTick = tick + WETNESS_INTERVAL_TICKS;
                });
                return;
            }

            global.perfTime('weather-wetness-shard', () => {
                let start = wetnessShardIndex * wetnessShardSize;
                let end = start + wetnessShardSize;
                if (end > wetnessCandidates.length) end = wetnessCandidates.length;
                for (let i = start; i < end; i++) {
                    let entity = wetnessCandidates[i];
                    if (entity == null || !entity.isAlive()) continue;
                    if (!wetnessIsWet(entity, wetnessRainCache)) continue;
                    wetnessApply(entity, effect);
                }
                wetnessShardIndex++;
            });
        });
    } catch (error) {
        console.log('[潮湿] 本轮刷新失败: ' + error);
    }
});
