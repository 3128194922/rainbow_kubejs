// priority: 500
// 彩蛋物品：仅注册普通物品，不设置材质、模型或额外功能。

const WAZKII_390_ITEM_ID = 'rainbow:wazkii_390';
const WAZKII_390_ITEM_NAME = '“凋零合金碎片”';

StartupEvents.registry('item', event => {
    event.create(WAZKII_390_ITEM_ID, 'basic')
        .displayName(WAZKII_390_ITEM_NAME);
});
