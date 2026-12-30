// priority: 200
// 傻子村民悬赏板客户端桥接：打开 ApricityUI 页面，并在服务端与页面脚本之间转发状态与操作。
const RAINBOW_BOUNTY_CLIENT_ACTION_CHANNEL = 'rainbow_bounty_action';
const RAINBOW_BOUNTY_CLIENT_STATE_CHANNEL = 'rainbow_bounty_state';
const RAINBOW_BOUNTY_CLIENT_OPEN_CHANNEL = 'rainbow_bounty_open';
const RAINBOW_BOUNTY_CLIENT_PAGE = 'bounty/board.html';

// 页面脚本与客户端脚本不共享词法作用域，统一通过 global 上的桥接对象交换状态与回调。
global.RainbowBountyClientBridge = {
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
                console.log('[悬赏] 渲染悬赏界面失败: ' + error);
            }
        }
    },
    // 页面按钮统一入口：只发送动作与当前令牌/悬赏 ID，具体校验由服务端完成。
    send: function (action, payload) {
        try {
            let player = Client.player;
            if (player == null) return false;
            let data = { action: String(action || '') };
            if (payload != null) {
                if (payload.token != null) data.token = String(payload.token);
                if (payload.id != null) data.id = String(payload.id);
            }
            player.sendData(RAINBOW_BOUNTY_CLIENT_ACTION_CHANNEL, data);
            return true;
        } catch (error) {
            console.log('[悬赏] 发送悬赏板操作失败: ' + error);
            return false;
        }
    },
};

NetworkEvents.dataReceived(RAINBOW_BOUNTY_CLIENT_OPEN_CHANNEL, event => {
    try {
        global.RainbowBountyClientBridge.stateRaw = String(event.data.payload || '');
        ApricityUI.screen(RAINBOW_BOUNTY_CLIENT_PAGE);
    } catch (error) {
        console.log('[悬赏] 打开悬赏界面失败: ' + error);
    }
});

NetworkEvents.dataReceived(RAINBOW_BOUNTY_CLIENT_STATE_CHANNEL, event => {
    try {
        global.RainbowBountyClientBridge.setState(event.data.payload || '');
    } catch (error) {
        console.log('[悬赏] 处理悬赏板状态失败: ' + error);
    }
});
