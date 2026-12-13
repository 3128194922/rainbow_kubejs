// priority: 500
// ==========================================
// 🌪️ 风暴精华槽位标签
// 只把 cataclysm:essence_of_the_storm 加入 head 饰品栏，不改动物品自身标签。
// ==========================================

ServerEvents.tags('item', event => {
    event.add('curios:head', ['cataclysm:essence_of_the_storm'])
    // 接入 Skillwheel 主动技能轮盘
    event.add('skillwheel:skills', ['cataclysm:essence_of_the_storm'])
    event.add('skillwheel:skills_ui', ['cataclysm:essence_of_the_storm'])
})
