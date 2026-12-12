// priority: 1000
// ==========================================
// 潮湿效果：雨天暴露或处于液体中的生物获得 3 秒 cataclysm:wetness。
// 性能策略：
// 1. 每 2 秒开启一轮刷新；已有剩余超过 40 tick 时不重复 addEffect。
// 2. 每轮实体快照分成 4 片，连续 4 tick 处理，削平单 tick 尖峰。
// 3. 判断顺序为水 -> 岩浆 -> 雨天（按方块位置缓存）-> 自定义流体。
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
// isInFluidType 在异常或不支持时关闭，缺口退回水/岩浆/雨天判定，避免刷错误日志。
let wetnessFluidTypeDisabled = false;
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

function wetnessIsWet(entity, rainCache) {
    // 水/岩浆优先，命中后不再访问雨天或自定义流体判定。
    if (entity.isInWater()) return true;
    if (entity.isInLava()) return true;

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
        if (cached) return true;
    }

    if (wetnessFluidTypeDisabled) return false;
    try {
        return entity.isInFluidType();
    } catch (error) {
        wetnessFluidTypeDisabled = true;
        console.log('[潮湿] isInFluidType 不可用，退回水/岩浆/雨天判定: ' + error);
        return false;
    }
}

function wetnessApply(entity, effect) {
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
