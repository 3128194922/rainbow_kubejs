// priority: 600
// ==========================================
// 🎣 钓鱼饰品客户端状态：接收服务端计数，供 tooltip 显示实时进度
// ==========================================

// 服务端在登录、Tide 捕获、Stardew 结束/奖励时推送；未收到前全部为 0。
// 放 global 是因为 tooltips.js 在另一个客户端脚本文件里读取它。
global.fishingCuriosClientState = {
    tideCharge: 0,
    combo: 0,
    magnet: 0,
    bait: 0,
    known: 0,
    precision: false
}

NetworkEvents.dataReceived('fishing_curios_state', event => {
    try {
        let data = event.data
        let state = global.fishingCuriosClientState
        state.tideCharge = data.getInt('tideCharge')
        state.combo = data.getInt('combo')
        state.magnet = data.getInt('magnet')
        state.bait = data.getInt('bait')
        state.known = data.getInt('known')
        state.precision = data.getBoolean('precision')
    } catch (error) {
        console.log('[钓鱼饰品] 客户端状态解析失败: ' + error)
    }
})
