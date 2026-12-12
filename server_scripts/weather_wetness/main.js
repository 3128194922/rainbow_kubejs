// priority: 1000
// ==========================================
// 潮湿效果：雨天暴露或处于液体中的生物每秒获得 3 秒 cataclysm:wetness。
// 1. 雨天判定使用 Level#isRainingAt，已包含“露天 + 当前群系有降水”。
// 2. 液体判定覆盖水、岩浆和 Forge 自定义流体。
// 3. 每秒刷新一次，持续 60 tick；已有更长剩余时间不会被 addEffect 缩短。
// ==========================================

const WETNESS_EFFECT_ID = 'cataclysm:wetness';
const WETNESS_DURATION_TICKS = 60;
const WETNESS_INTERVAL_TICKS = 20;

// 效果对象只在首次 tick 时查询，避免每秒访问注册表。
let wetnessEffectCache = null;
let wetnessEffectResolved = false;
// isInFluidType 在异常或不支持时关闭，缺口退回水/岩浆判定，避免每秒刷错误日志。
let wetnessFluidTypeDisabled = false;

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

function wetnessIsInLiquid(entity) {
    if (entity.isInWater() || entity.isInLava()) return true;
    if (wetnessFluidTypeDisabled) return false;
    try {
        return entity.isInFluidType();
    } catch (error) {
        wetnessFluidTypeDisabled = true;
        console.log('[潮湿] isInFluidType 不可用，退回水/岩浆判定: ' + error);
        return false;
    }
}

ServerEvents.tick(event => {
    try {
        let server = event.server;
        if (server == null) return;
        if (server.getTickCount() % WETNESS_INTERVAL_TICKS !== 0) return;

        let effect = wetnessGetEffect();
        if (effect == null) return;

        global.perfTime('weather-wetness-serverTick', () => {
            for (let level of server.getAllLevels()) {
                if (level == null) continue;
                let raining = level.isRaining();
                for (let entity of level.getAllEntities()) {
                    if (entity == null || !entity.isLiving() || !entity.isAlive()) continue;

                    let wet = wetnessIsInLiquid(entity);
                    if (!wet && raining) {
                        wet = level.isRainingAt(entity.blockPosition());
                    }
                    if (!wet) continue;

                    // 隐藏粒子避免雨天全场景生物持续产生效果粒子；HUD 图标仍显示。
                    entity.addEffect(new MobEffectInstance(effect, WETNESS_DURATION_TICKS, 0, false, false, true));
                }
            }
        });
    } catch (error) {
        console.log('[潮湿] 每秒刷新失败: ' + error);
    }
});
