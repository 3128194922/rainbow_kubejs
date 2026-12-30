// priority: 200
// Docker 控制面板客户端桥接：打开 ApricityUI 页面，并在服务端与页面脚本之间转发状态与操作。
const RAINBOW_DOCKER_CLIENT_ACTION_CHANNEL = 'rainbow_docker_action';
const RAINBOW_DOCKER_CLIENT_STATE_CHANNEL = 'rainbow_docker_state';
const RAINBOW_DOCKER_CLIENT_OPEN_CHANNEL = 'rainbow_docker_open';
const RAINBOW_DOCKER_CLIENT_PAGE = 'docker/panel.html';

// 页面脚本与客户端脚本不共享词法作用域，统一通过 global 上的桥接对象交换状态与回调。
global.RainbowDockerClientBridge = {
    stateRaw: '',
    pageApply: null,
    getState: function () {
        return this.stateRaw;
    },
    setState: function (raw) {
        this.stateRaw = raw != null ? String(raw) : '';
        if (typeof this.pageApply === 'function') {
            try {
                this.pageApply(this.stateRaw);
            } catch (error) {
                console.log('[Docker] 渲染控制面板失败: ' + error);
            }
        }
    },
    // 页面按钮统一入口：只发送动作、方块坐标与目标模式，具体校验由服务端完成。
    send: function (action, payload) {
        try {
            let player = Client.player;
            if (player == null) return false;
            let data = { action: String(action || '') };
            if (payload != null) {
                if (payload.x != null) data.x = String(payload.x);
                if (payload.y != null) data.y = String(payload.y);
                if (payload.z != null) data.z = String(payload.z);
                if (payload.mode != null) data.mode = String(payload.mode);
            }
            player.sendData(RAINBOW_DOCKER_CLIENT_ACTION_CHANNEL, data);
            return true;
        } catch (error) {
            console.log('[Docker] 发送控制面板操作失败: ' + error);
            return false;
        }
    },
};

NetworkEvents.dataReceived(RAINBOW_DOCKER_CLIENT_OPEN_CHANNEL, event => {
    try {
        global.RainbowDockerClientBridge.stateRaw = String(event.data.payload || '');
        ApricityUI.screen(RAINBOW_DOCKER_CLIENT_PAGE);
    } catch (error) {
        console.log('[Docker] 打开控制面板失败: ' + error);
    }
});

NetworkEvents.dataReceived(RAINBOW_DOCKER_CLIENT_STATE_CHANNEL, event => {
    try {
        global.RainbowDockerClientBridge.setState(event.data.payload || '');
    } catch (error) {
        console.log('[Docker] 处理控制面板状态失败: ' + error);
    }
});
