// priority: 500
// 彩蛋物品：注册带自定义材质的普通物品，不添加额外功能。

const WAZKII_390_ITEM_ID = 'rainbow:wazkii_390';
const WAZKII_390_ITEM_NAME = '“凋零合金碎片”';

StartupEvents.registry('item', event => {
    event.create(WAZKII_390_ITEM_ID, 'basic')
        .displayName(WAZKII_390_ITEM_NAME)
        .texture('rainbow:item/wazkii_390');
});
