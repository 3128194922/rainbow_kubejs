// priority: 900
// ==========================================
// 风之翼（rainbow:wind_wing）方向包入口
// CombatRollEvent 的监听在 startup_scripts/wind_wing/main.js：
// KubeJS 只在 startup 脚本绑定 ForgeEvents。
// ==========================================

const WIND_WING_SERVER_DIRECTION_CHANNEL = 'wind_wing_roll'

// sendData 的数字在 NBT 里可能落成 int 或 double，双读兼容。
function windWingReadSeq(data) {
    try {
        let asInt = data.getInt('seq')
        if (asInt > 0) return asInt
    } catch (e) {}
    try {
        let asDouble = data.getDouble('seq')
        if (asDouble > 0) return Math.floor(asDouble)
    } catch (e) {}
    return 0
}

NetworkEvents.dataReceived(WIND_WING_SERVER_DIRECTION_CHANNEL, event => {
    try {
        let player = event.player
        if (player == null || event.data == null) return
        if (typeof global.windWingHandleDirection !== 'function') return

        let dx = event.data.getDouble('dx')
        let dz = event.data.getDouble('dz')
        let seq = windWingReadSeq(event.data)
        global.windWingHandleDirection(player, dx, dz, seq)
    } catch (e) {
        console.log('[风之翼] 方向包处理失败: ' + e)
    }
})
