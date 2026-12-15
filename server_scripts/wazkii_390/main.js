// priority: 500
// 彩蛋触发：任意玩家击杀用户名为 wazkii_390 的玩家后，在其死亡地点生成“凋零合金碎片”。

const WAZKII_390_TARGET_USERNAME = 'wazkii_390';
const WAZKII_390_DROP_ITEM_ID = 'rainbow:wazkii_390';

EntityEvents.death(event => {
    try {
        let victim = event.getEntity();
        if (victim == null || victim.level == null || victim.level.isClientSide()) return;
        if (!victim.isPlayer()) return;
        if (String(victim.username) !== WAZKII_390_TARGET_USERNAME) return;

        let killer = event.getSource().getPlayer();
        if (killer == null || !killer.isPlayer()) return;

        victim.spawnAtLocation(Item.of(WAZKII_390_DROP_ITEM_ID, 1));
    } catch (e) {
        console.log('[wazkii_390彩蛋] 生成凋零合金碎片失败: ' + e);
    }
});
