// priority: 500
// 炸鱼机制事件桥接：Forge 爆炸事件才能拿到直接来源实体；业务逻辑在 server_scripts/fish_bomb/main.js。

ForgeEvents.onEvent('net.minecraftforge.event.level.ExplosionEvent$Detonate', event => {
    try {
        let handler = global.fishBombOnExplosion;
        if (handler != null) handler(event);
    } catch (error) {
        console.log('[炸鱼] 事件分发失败: ' + error);
    }
});
