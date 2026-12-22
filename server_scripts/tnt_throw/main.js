// priority: 500
// ==========================================
// 🧨 TNT 点火投掷
// 副手为打火石、主手为整合包 TNT 类物品时，右键直接点燃并丢出。
// ==========================================

// 整合包 TNT 类物品：原版 TNT 与自爆背包三件套中的模组炸弹。
const TNT_THROW_ITEMS = {
    'minecraft:tnt': true,
    'oreganized:shrapnel_bomb': true,
    'savage_and_ravage:spore_bomb': true
};
const TNT_THROW_OFFHAND_ID = 'minecraft:flint_and_steel';
const TNT_THROW_SPEED = 1.15;
const TNT_THROW_LIFT = 0.15;

// KubeJS 不同事件里 hand 可能表现为 MAIN_HAND 或 main_hand，统一归一化判断。
function tntThrowIsMainHand(hand) {
    if (hand == null) return false;
    let name = String(hand).toUpperCase();
    return name === 'MAIN_HAND' || name === 'MAINHAND';
}

// 按物品创建对应的引信实体；模组实体类缺失时回退为原版 TNT，保证仍可点燃丢出。
function tntThrowCreateEntity(level, x, y, z, player, itemId) {
    if (itemId === 'oreganized:shrapnel_bomb' && ShrapnelBomb != null) {
        return new ShrapnelBomb(level, x, y, z, player);
    }
    if (itemId === 'savage_and_ravage:spore_bomb' && SporeBomb != null) {
        return new SporeBomb(level, x, y, z, player);
    }
    return new PrimedTnt(level, x, y, z, player);
}

// 尝试执行点火投掷，成功返回 true；event.cancel() 放在 try/catch 之外调用，
// 避免 EventExit 被本地 catch 吞掉导致原版方块放置/交互未被取消。
function tntThrowTry(event, hand, item) {
    try {
        if (event == null) return false;
        let level = event.level;
        if (level == null || level.isClientSide()) return false;
        if (!tntThrowIsMainHand(hand)) return false;

        let player = event.player;
        if (player == null) return false;
        if (player.isShiftKeyDown()) return false;
        if (item == null || item.isEmpty()) return false;

        let itemId = String(item.id);
        if (TNT_THROW_ITEMS[itemId] !== true) return false;

        let offhand = player.getOffhandItem();
        if (offhand == null || offhand.isEmpty() || String(offhand.id) !== TNT_THROW_OFFHAND_ID) return false;

        let look = player.getLookAngle();
        let x = player.getX() + look.x() * 0.5;
        let y = player.getEyeY() - 0.15;
        let z = player.getZ() + look.z() * 0.5;

        let entity = tntThrowCreateEntity(level, x, y, z, player, itemId);
        if (entity == null) return false;
        // 生产 SRG 下 Entity 只有 setDeltaMovement(Vec3)，三数字重载会报 m_20256_ 找不到；
        // 使用 KubeJS 提供的 setMotion(x, y, z) 别名保持三轴速度设置。
        entity.setMotion(
            look.x() * TNT_THROW_SPEED,
            look.y() * TNT_THROW_SPEED + TNT_THROW_LIFT,
            look.z() * TNT_THROW_SPEED
        );
        level.addFreshEntity(entity);

        if (!player.isCreative()) {
            item.shrink(1);
        }
        level.playSound(null, player.getX(), player.getY(), player.getZ(), 'minecraft:item.flintandsteel.use', 'players', 1.0, 1.0);
        return true;
    } catch (error) {
        console.log('[TNT点火投掷] 处理右键失败: ' + error);
        return false;
    }
}

// 对空气/实体右键时走 ItemEvents。
ItemEvents.rightClicked(event => {
    if (tntThrowTry(event, event.hand, event.item)) {
        event.cancel();
    }
});

// 对方块右键时走 BlockEvents，成功时取消原版方块放置/交互。
BlockEvents.rightClicked(event => {
    if (tntThrowTry(event, event.hand, event.item)) {
        event.cancel();
    }
});
