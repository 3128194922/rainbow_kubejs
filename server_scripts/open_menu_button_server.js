// priority: 0
// ==========================================
// 菜单按钮服务器端处理
// Menu Button Server Handling
// ==========================================
// 监听来自客户端的 'open_menu' 网络包
// 1. 'trashcan': 打开垃圾桶 (触发对话框)
// Listens for 'open_menu' network packets from client
// 1. 'trashcan': Opens trash can (triggers dialog)

// Open Menu Button - server_scripts

// SimpleMenuProvider / CraftingMenu / ChestMenu / Optional 统一由 server_scripts/CONST.js 提供。

// 末影箱必须使用原版 ChestMenu（3 行），不能使用 player.openInventoryGUI：
// KubeJS 的 InventoryKJSSlot 把 Slot.container 固定成 KubeJSGUI.EMPTY_CONTAINER（0 格），
// Quark 的 SortingHandler 会遍历 slot.container 并排序这个空容器，导致整理按钮可见但无效。
// ChestMenu.threeRows 的槽位直接挂在 PlayerEnderChestContainer 上，Quark 能正常整理末影箱。
function openEnderChestMenu(player) {
    player.openMenu(new SimpleMenuProvider((id, inventory, p) => {
        return ChestMenu.threeRows(id, inventory, p.getEnderChestInventory())
    }, Component.translatable("container.enderchest")))
}

NetworkEvents.dataReceived("server", (event) => {
    const { data, player, level } = event;

    if (data.open_menu == "enderchest") {
        // 后室无本局记录时禁止打开末影箱；有活动本局时仍允许作为风险规避手段。
        if (String(level.dimension) == 'backroomroguelike:backroom' &&
            (BackroomRunManager == null || !BackroomRunManager.hasActiveRun(player))) return;
        openEnderChestMenu(player);
    }

    // 打开垃圾桶功能 (目前实现为显示对话框)
    if (data.open_menu == "trashcan") {
        level.server.runCommandSilent(`/execute as ${player.getDisplayName().getString()} run dialog show hello_world`)
    }
});
