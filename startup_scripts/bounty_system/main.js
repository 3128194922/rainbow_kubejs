// priority: 900
// 傻子村民悬赏系统委托书：物品 ID 与旧存档保持一致。
StartupEvents.registry('item', event => {
    event.create('rainbow:bounty_contract', 'basic')
        .displayName('悬赏委托书')
        .texture('rainbow:item/bounty_contract')
        .maxStackSize(1);
});
