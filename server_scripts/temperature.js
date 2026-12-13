// priority: 0

/**
 * ==========================================
 * 🌡️ 温度获取工具脚本
 * 基于 Tide 和 Oreganized Mod 的源码分析实现
 * ==========================================
 */

/**
 * 获取 Tide Climate Gauge 使用的原始气候温度。
 * 与 ClimateGaugeItem 一致：TideUtils.getTemperatureAt(BlockPos, ServerLevel)。
 * 返回值范围约 -1..1，不受天气或季节影响。
 *
 * @param {Internal.BlockPos} pos 采样位置
 * @param {Internal.ServerLevel} level 服务器世界等级
 * @returns {number|null} 原始温度；Tide 缺失或采样失败时返回 null
 */
global.getTideRawTemperature = function (pos, level) {
    try {
        if (typeof TideUtils === 'undefined' || TideUtils == null) return null
        if (typeof ServerLevel === 'undefined' || !(level instanceof ServerLevel)) return null

        let temp = TideUtils.getTemperatureAt(pos, level);
        if (isNaN(temp)) return null
        return Math.max(-1, Math.min(1, temp));
    } catch (e) {
        console.error(`[TemperatureJS] 获取 Tide 原始温度失败: ${e}`);
        return null;
    }
}

/**
 * 将 Tide 原始气候温度转换为摄氏度。
 * 公式与 TideUtils.mcTempToRealTemp 的摄氏分支一致，但不读取客户端华氏配置。
 *
 * @param {Internal.BlockPos} pos 采样位置
 * @param {Internal.ServerLevel} level 服务器世界等级
 * @returns {number|null} 摄氏度；采样失败时返回 null
 */
global.getTideTemperatureCelsius = function (pos, level) {
    let temp = global.getTideRawTemperature(pos, level);
    if (temp == null) return null;
    return 11 * Math.pow(temp - 0.23, 3) + 30 * temp + 15;
}

/**
 * 获取 Tide Mod 的 Climate Gauge (气候计) 温度
 * 
 * @param {Internal.ServerPlayer} player 玩家实体
 * @param {Internal.ServerLevel} level 服务器世界等级
 * @returns {string} 格式化后的温度字符串 (例如 "25.5")
 */
function getTideTemperature(player, level) {
    try {
        let celsius = global.getTideTemperatureCelsius(player.blockPosition(), level);
        if (celsius == null) return "N/A";
        let degrees = Math.round(celsius * 10) / 10.0;
        return degrees.toString();
    } catch (e) {
        console.error(`[TemperatureJS] 获取 Tide 温度失败: ${e}`);
        return "N/A";
    }
}

/**
 * 获取 Oreganized Mod 的 Thermometer (温度计) 热度等级
 * 
 * 逻辑分析:
 * Oreganized 的 ThermometerItem 使用 ambientMeasurement 方法计算环境热度等级 (0-8)。
 * 判定优先级:
 * 1. 脚下是岩浆标签方块 -> 8 (最高热)
 * 2. 脚下是火标签方块 -> 7
 * 3. 玩家着火 -> 5
 * 4. 玩家结冰 -> 0 (最冷)
 * 5. 否则根据生物群系基础温度计算: (Math.max(0, Math.min(2, temp) / 2) * 3) + weather
 *    (下雨时 weather=0, 否则 weather=1)
 * 
 * @param {Internal.Player} player 玩家实体
 * @returns {number} 热度等级 (0-8)
 */
function getOreganizedHeatLevel(player) {
    try {
        // ThermometerItem 由 server_scripts/CONST.js 懒加载。
        // 调用静态方法 ambientMeasurement(Player player)
        return ThermometerItem.ambientMeasurement(player);
    } catch (e) {
        console.error(`[TemperatureJS] 获取 Oreganized 热度等级失败: ${e}`);
        return -1;
    }
}

// 将函数注册到全局对象，以便其他脚本调用
global.getTideTemperature = getTideTemperature;
global.getOreganizedHeatLevel = getOreganizedHeatLevel;

// 示例命令：/kubejs_temp_test
/*
ServerEvents.commandRegistry(event => {
    const { commands: Commands, arguments: Arguments } = event;
    event.register(
        Commands.literal("kubejs_temp_test")
            .executes(c => {
                let player = c.source.player;
                if (!player) return 0;

                let tideTemp = getTideTemperature(player, player.level);
                let oreHeat = getOreganizedHeatLevel(player);

                player.tell(Text.yellow(`Tide 温度 (摄氏度): ${tideTemp}°C`));
                player.tell(Text.red(`Oreganized 热度等级: ${oreHeat}`));

                return 1;
            })
    );
});
*/
