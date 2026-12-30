// priority: 900
// 悬赏停用后仍保留委托书 ID，供旧存档读取。
// const RAINBOW_BOUNTY_STARTUP = global.RAINBOW_BOUNTY_CONFIG;

StartupEvents.registry('item', event => {
    // event.create(RAINBOW_BOUNTY_STARTUP.contractItem, 'basic')
    event.create('rainbow:bounty_contract', 'basic')
        .displayName('悬赏委托书')
        .texture('rainbow:item/bounty_contract')
        .maxStackSize(1);
});
