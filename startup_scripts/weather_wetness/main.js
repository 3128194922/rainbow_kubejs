// priority: 1000
// ==========================================
// 潮湿系统启动端事件入口。
// 1. 监听 MoreCallback 水体进出事件（服务端 LivingEvent，只传 entity）。
// 2. 监听实体加入/离开世界、死亡、跨维度与维度卸载生命周期。
// 3. 通过 global 转发到 server_scripts/weather_wetness/main.js，启动端不保存实体引用。
// ==========================================

function wetnessStartupForward(hookName, arg, extra) {
    try {
        let handler = global[hookName];
        if (typeof handler !== 'function') return;
        handler(arg, extra);
    } catch (error) {
        console.log('[潮湿] 启动端转发失败(' + hookName + '): ' + error);
    }
}

function wetnessStartupIsServerEntity(entity) {
    try {
        if (entity == null) return false;
        let level = entity.level;
        if (level == null) return false;
        return level.isClientSide() !== true;
    } catch (error) {
        return false;
    }
}

function wetnessStartupIsServerLevel(level) {
    try {
        if (level == null) return false;
        return level.isClientSide() !== true;
    } catch (error) {
        return false;
    }
}

ForgeEvents.onEvent('com.morecallback.event.LivingEnterWaterEvent', event => {
    try {
        let entity = event.getEntity();
        if (!wetnessStartupIsServerEntity(entity)) return;
        wetnessStartupForward('wetnessOnEnterWater', entity);
    } catch (error) {
        console.log('[潮湿] LivingEnterWaterEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('com.morecallback.event.LivingLeaveWaterEvent', event => {
    try {
        let entity = event.getEntity();
        if (!wetnessStartupIsServerEntity(entity)) return;
        wetnessStartupForward('wetnessOnLeaveWater', entity);
    } catch (error) {
        console.log('[潮湿] LivingLeaveWaterEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('net.minecraftforge.event.entity.EntityJoinLevelEvent', event => {
    try {
        let level = event.getLevel();
        if (!wetnessStartupIsServerLevel(level)) return;
        let entity = event.getEntity();
        if (entity == null) return;
        wetnessStartupForward('wetnessOnEntityJoinLevel', entity, level);
    } catch (error) {
        console.log('[潮湿] EntityJoinLevelEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('net.minecraftforge.event.entity.EntityLeaveLevelEvent', event => {
    try {
        if (!wetnessStartupIsServerLevel(event.getLevel())) return;
        let entity = event.getEntity();
        if (entity == null) return;
        wetnessStartupForward('wetnessOnEntityLeaveLevel', entity);
    } catch (error) {
        console.log('[潮湿] EntityLeaveLevelEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDeathEvent', event => {
    try {
        let entity = event.getEntity();
        if (!wetnessStartupIsServerEntity(entity)) return;
        wetnessStartupForward('wetnessOnEntityDeath', entity);
    } catch (error) {
        console.log('[潮湿] LivingDeathEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent', event => {
    try {
        let entity = event.getEntity();
        if (!wetnessStartupIsServerEntity(entity)) return;
        wetnessStartupForward('wetnessOnEntityChangedDimension', entity);
    } catch (error) {
        console.log('[潮湿] PlayerChangedDimensionEvent 处理失败: ' + error);
    }
});

ForgeEvents.onEvent('net.minecraftforge.event.level.LevelEvent$Unload', event => {
    try {
        let level = event.getLevel();
        if (!wetnessStartupIsServerLevel(level)) return;
        wetnessStartupForward('wetnessOnLevelUnload', level);
    } catch (error) {
        console.log('[潮湿] LevelEvent$Unload 处理失败: ' + error);
    }
});
