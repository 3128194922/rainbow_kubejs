// priority: 1000

// 自制饰品统一状态栏提示入口。KubeJS 2001.6.5 通过属性赋值调用 setStatusMessage。
global.curioStatus = function (player, message) {
    if (player == null || message == null) return false;
    try {
        player.statusMessage = message;
        return true;
    } catch (error) {
        console.log('[CuriosFeedback] 状态栏提示失败: ' + error);
        return false;
    }
};
