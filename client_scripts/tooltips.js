// priority: 500
// ==========================================
// 💡 物品提示信息脚本
// ==========================================@
// 引入原版工具类用于格式化时长
// MobEffectUtil 统一由 client_scripts/CONST.js 提供。

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    // 使用标签过滤器匹配目标物品
    event.addAdvanced('#rainbow:food_tooltip', (item, advanced, text) => {
        
        const food = item.item.foodProperties
        if (!food) return;
        if(!item.item) return;
        // 按物品的模组命名空间排除地牢乐事；Item 没有 hasTag 方法。
        if (item.mod == 'dungeonsdelight') return

        const effects = food.effects
        if (!effects || effects.isEmpty()) return
        
        // 设定插入索引：1 代表物品名称正下方
        // 这样可以确保效果显示在最显眼的位置，与 FD 逻辑一致
        let tooltipIndex = 1
        
        for (let i = 0; i < effects.size(); i++) {
            let effectPair = effects.get(i)
            let effectInstance = effectPair.first
            if (!effectInstance) continue
            
            let effectBase = effectInstance.getEffect()
            if (!effectBase) continue
            
            // 1. 获取基础名称 (例如: "安逸")
            let effectComponent = Text.translate(effectInstance.getDescriptionId())
            
            // 2. 处理等级 (Amplifier)
            if (effectInstance.getAmplifier() > 0) {
                effectComponent = Text.translate("potion.withAmplifier", effectComponent, Text.translate("potion.potency." + effectInstance.getAmplifier()))
            }
            
            // 3. 处理时长 (Duration)
            if (effectInstance.getDuration() > 20) {
                try {
                    let durationText = MobEffectUtil.formatDuration(effectInstance, 1.0)
                    effectComponent = Text.translate("potion.withDuration", effectComponent, durationText)
                } catch (e) {
                    let totalSeconds = Math.floor(effectInstance.getDuration() / 20)
                    let minutes = Math.floor(totalSeconds / 60)
                    let seconds = totalSeconds % 60
                    effectComponent = effectComponent.append(Text.of(` (${minutes}:${seconds < 10 ? '0' : ''}${seconds})`))
                }
            }
            
            // 4. 应用颜色样式并插入到指定位置
            let tooltipStyle = 'blue'
            try {
                tooltipStyle = effectBase.getCategory().getTooltipFormatting()
            } catch (e) {}
            
            // 使用 tooltipIndex++ 确保多个效果按顺序排列在顶部
            text.add(tooltipIndex++, effectComponent.withStyle(tooltipStyle))
        }
    })
})

//手套
ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    // 使用标签过滤器匹配目标物品
    event.addAdvanced('#rainbow:glove', (item, advanced, text) => {
        text.add(1, Text.gold("[手套]"))
    })
    // 末影之握：攻击时为目标附着末影火3秒
    event.addAdvanced('rainbow:ender_glove', (item, advanced, text) => {
        text.add(2, Text.aqua("▸ 攻击时为目标附着末影火 3秒"))
        text.add(3, Text.aqua("▸ 攻速>2时 +1 攻击伤害，否则 +3 攻击伤害"))
    })
    // 生灵之触：攻击时为目标附着生灵火3秒
    event.addAdvanced('rainbow:living_gauntlet', (item, advanced, text) => {
        text.add(2, Text.aqua("▸ 攻击时为目标附着生灵火 3秒"))
        text.add(3, Text.aqua("▸ 攻速>2时 +1 攻击伤害，否则 +3 攻击伤害"))
    })
    // 点金手套：攻击概率点金并冻结目标3秒
    event.addAdvanced('rainbow:gold_glove', (item, advanced, text) => {
        text.add(2, Text.aqua("▸ 攻击时概率将目标点金并冻结 3秒"))
        text.add(3, Text.aqua("▸ 概率 = 幸运值/25（幸运值需≥0，25幸运=100%）"))
        text.add(4, Text.aqua("▸ 攻速>2时 +1 攻击伤害，否则 +3 攻击伤害"))
    })
})

//物品介绍实例
ItemEvents.tooltip((event) => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    //添加一个最普通的文本，这个文本是在最下面进行显示的
    //event.add('rainbow:super_mechanism', "这玩意好像用奇怪的东西合成...")
    //用数组添加文本，在游戏内数组的每个文本都独占一行
    //event.add('diamond', ["数组文本1","数组文本2"])
    //当你需要拼接字符串时可以使用下面方法
    //event.add('diamond', Text.of("该物品现属于").append(Client.player.username))
    //当你需要改变文本颜色时,只需要在后面添加一个颜色参数就可以
    //event.add('rainbow:super_mechanism', Text.of("上面显示的名字：").append(Client.player.username).red())
})

ItemEvents.tooltip((event) => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    // 饕餮之锅已迁移至 MysticArtifacts（mysticartifacts:eldritch_pan）；tooltip 由 mod 提供。
    /*
    event.addAdvanced("rainbow:eldritch_pan", (item, advanced, text) => {
        if (item.nbt.foodnumber < 3 || !item.nbt.foodnumber) {
            text.add(0, "饕餮之锅");
        }
        else {
            text.add(0, "饕餮之锅");
        }
        text.add(1, Text.gold("已食用食物数:").append(Text.yellow(`${item.nbt.foodnumber}`)));
    })
    */
    /*event.addAdvanced("rainbow:eldritch_sword", (item, advanced, text) => {
        text.add(0, Text.aqua("饕餮剑"));
        let count = item.nbt ? (item.nbt.swordnumber || 0) : 0;
        text.add(1, Text.red("已吞噬剑数:").append(Text.yellow(`${count}`)));
    })*/
    event.addAdvanced('rainbow:berserk_emblem', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("消耗的心之容器越多，加成越高"));
            text.add(2, Text.aqua("每个空容器(半颗心)："));
            text.add(3, Text.aqua("+0.8 攻击伤害 / +1.5 护甲"));
            text.add(4, Text.aqua("攻击半血以下的实体伤害翻倍"));
        }
    })
    /*event.addAdvanced('rainbow:resilience_syringe', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("显示[肾上腺素]条,开启肾上腺素系统"));
            text.add(2, Text.aqua(`开启后启动肾上腺素`));
        }
    })
    event.addAdvanced('rainbow:rage_syringe', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("显示[暴怒]条,开启化学内爆系统"));
            text.add(2, Text.aqua(`开启后启动化学内爆`));
        }
    })*/
    event.addAdvanced('rainbow:dice', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("击杀生物时，随机减少主副手与饰品栏中"));
            text.add(2, Text.aqua("处于冷却物品当前剩余冷却的 0%~25%"));
            text.add(3, Text.aqua("触发后有 5 秒冷却"));
            text.add(4, Text.aqua("暴击率 = 幸运值/25（幸运25=100%暴击）"));
            text.add(5, Text.aqua("暴击使减少的百分比×2"));
            text.add(6, Text.gold("骰子的嘲弄：即使摇出 0%，依旧会暴击"));
            text.add(7, Text.darkGray("搏一搏，单车变宝马！"));
        }
    })
    event.addAdvanced('tide:fishing_journal', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("百鱼手册：收集进度里程碑奖励"));
            text.add(2, Text.gray("佩戴后按图鉴解锁比例发放一次性奖励"));
            text.add(3, Text.gray("10% 初识百鱼：鱼饵×8、鱼片×4"));
            text.add(4, Text.gray("25% 渐入佳境：鱼类探测器、幸运鱼饵×4、绿宝石×4"));
            text.add(5, Text.gray("50% 半部鱼经：农历、天气收音机、木箱"));
            text.add(6, Text.gray("75% 鱼类专家：钻石钓竿、深渊鱼饵×4、紫珀箱"));
            text.add(7, Text.gray("100% 百鱼全书：幸运符文、迈达斯钓竿、黑曜石箱×2"));
            text.add(8, Text.aqua("钓到稀有/极稀有/传说鱼类时额外获得奖励"));
            try {
                let nbt = item.nbt;
                if (nbt != null && nbt.contains("journal_total")) {
                    let unlocked = nbt.getInt("journal_unlocked");
                    let total = nbt.getInt("journal_total");
                    let percent = nbt.getInt("journal_percent");
                    text.add(9, Text.yellow("当前进度：" + unlocked + "/" + total + "（" + percent + "%）"));
                }
            } catch (e) {
                // tooltip 读取失败时保持静态说明即可
            }
        }
    })
    /*event.addAdvanced('rainbow:daawnlight_spirit_origin', (item, advanced, text) => {
        text.add(1, Text.aqua("每10s标记周围实体,被标记实体受到远程伤害翻倍"));
    })*/
    event.addAdvanced('rainbow:mining_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("+3时运"));
        // 世界坐标矩形油漆标记 Lootr 箱子，透墙常亮，停止探测后由 Dyeing 计时器清除。
        text.add(2, Text.aqua("以透墙常亮矩形油漆标记附近的战利品箱子"));
    })
    event.addAdvanced('rainbow:wind', (item, advanced, text) => {
        text.add(1, Text.aqua("获取灵魂汲取buff"));
    })
    event.addAdvanced('rainbow:weapon_master_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("根据手持武器攻速的不同提供不同加成"));
    })
    event.addAdvanced('rainbow:hungry_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("佩戴后会依据当下的饥饿值提供增益"));
    })
    // 心灵宝石：已改为纯被动饰品（经验获取 +50%、经验等级上限 100 级），原念力墙技能已移除
    // 越级经验暂存键名 SoulDiamondStoredXp 由 startup_scripts/Registry/Registry_curios.js 写入
    event.addAdvanced('rainbow:soul_diamond', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("经验获取 +50%"));
            text.add(2, Text.aqua("经验等级上限提升至 100 级"));
            text.add(3, Text.gray("佩戴时超出 100 级的经验会暂存在宝石中"));
            text.add(4, Text.gray("卸下宝石时原样返还"));
        }

        // 暂存的经验（仅在有暂存时显示）
        let nbt = item.getNbt();
        if (nbt != null) {
            let stored = nbt.getInt('SoulDiamondStoredXp');
            if (stored > 0) {
                text.add(Text.gold(`已暂存经验：${stored} 点`));
            }
        }
    })
    // 已停用：闪电瓶 tooltip。
    /*
    event.addAdvanced('rainbow:bottled_lightning', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸被动：攻击触发链式闪电，连锁5（雨天连锁10）"));
            text.add(2, Text.aqua("▸主动：召唤雷云风暴，5秒内对周围敌人持续落雷"));
            text.add(3, Text.aqua("  并施加漂浮效果，冷却30秒"));
        }
    })
    event.addAdvanced('windswept:dream_catcher', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸主动：进入灵体状态3秒，可穿墙逃生"));
            text.add(2, Text.aqua("  时间结束后返回生存模式，冷却10秒"));
        }
    })
    */
    event.addAdvanced('windswept:ice_lantern', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸主动：冻结半径4格内除自己外的所有实体15秒"));
            text.add(2, Text.aqua("  释放时生成冰霜光环，冷却15秒"));
        }
    })
    event.addAdvanced('rainbow:frostbite_ring', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 近战命中 +25 冻结积累"));
        text.add(2, Text.aqua("▸ 对已冻结目标 +10% 伤害"));
    })
    event.addAdvanced('rainbow:permafrost_crown', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 每 2 秒降低 3 格内非友方单位 25% 寒冷抗性"));
            text.add(2, Text.aqua("▸ 离开范围后最多 3 秒恢复"));
            text.add(3, Text.aqua("▸ 寒冷群系光环范围 +1"));
            text.add(4, Text.aqua("▸ 佩戴时持续获得霜抗"));
            text.add(5, Text.gray("必须装备在 charm 饰品栏后生效"));
        }
    })
    event.addAdvanced('rainbow:frostweave_cloak', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 受击时攻击者 +40 冻结积累"));
            text.add(2, Text.aqua("▸ 潜行时自身冻结积累减半"));
        }
    })
    event.addAdvanced('rainbow:snowstrider_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 雪地与冰面上获得雪靴加速"));
        text.add(2, Text.aqua("▸ 不需要穿雪靴"));
    })
    event.addAdvanced('rainbow:glacial_lantern', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸主动：冻结半径 6 格内除自己外的所有实体"));
            text.add(2, Text.aqua("▸ 落脚点留下积雪，冷却 25 秒"));
        }
    })
    event.addAdvanced('rainbow:frostheart_amulet', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 霜冻饰品造成的冻结积累 +25%"));
        text.add(2, Text.aqua("▸ 冻结目标后获得 5 秒霜抗"));
    })
    event.addAdvanced('rainbow:thermal_ward', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 自身冻结积累 -50%"));
            text.add(2, Text.aqua("▸ 每 60 秒自动清除一次满层冻结"));
        }
    })
    event.addAdvanced('rainbow:cactus', (item, advanced, text) => {
        text.add(1, Text.aqua("每30s恢复1饥饿值"));
    })
    // 风暴精华：头部 Curios 饰品，视角与 Living Wind 风向夹角 ≤45° 时获得顺风加成
    event.addAdvanced('cataclysm:essence_of_the_storm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 佩戴于头部，风暴精华悬浮于脑后"));
            text.add(2, Text.aqua("▸ 视角与风向同向或反向 45° 内时："));
            text.add(3, Text.aqua("  移动速度 +50%"));
            text.add(4, Text.aqua("  弹射物速度 +50%"));
            text.add(5, Text.darkGray("借风而行，御风者得势"));
            text.add(6, Text.aqua("▸ 主动：将当前风向改为你的视角方向，持续 30 秒"));
            text.add(7, Text.gray("  冷却 30 秒"));
        }
    })
    // 风之翼：背部 Curios 饰品；背风翻滚不消耗翻滚充能（饥饿回补，客户端充能回补）
    event.addAdvanced('rainbow:wind_wing', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于背部，展开一对风翼"));
            text.add(2, Text.aqua("▸ 翻滚方向与风向相反 45° 内时（背风）："));
            text.add(3, Text.aqua("  本次翻滚不消耗充能"));
            text.add(4, Text.darkGray("御风而行，背风者不倦"));
        }
    })
    // 惯性核心：翻滚开窗，窗口内首次命中追加按翻滚距离换算的伤害。
    event.addAdvanced('rainbow:inertia_core', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 翻滚后 2 秒内，首次命中额外造成伤害"));
            text.add(3, Text.aqua("  额外伤害 = 2 +（翻滚距离 - 3）× 0.75，上限 10"));
            text.add(4, Text.gray("  与风语者披风、踏影靴的距离加成联动"));
            text.add(5, Text.darkGray("势未尽，力不散"));
        }
    })
    // 借风符：主动技能用饥饿换一次翻滚充能。
    event.addAdvanced('rainbow:borrowed_wind', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 主动：消耗 3 格饥饿，立刻获得 1 次翻滚充能"));
            text.add(3, Text.gray("  兑换后需保留 7 点以上饥饿才能翻滚；充能已满时不生效"));
            text.add(4, Text.gray("  冷却 30 秒"));
            text.add(5, Text.darkGray("风不白借，粮不白吃"));
        }
    })
    // 逆鳞坠：极限闪避成功后削弱攻击者。
    event.addAdvanced('rainbow:retort_pendant', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 极限闪避成功后，攻击者获得虚弱 II + 缓慢 I 3 秒"));
            text.add(3, Text.gray("  仅对敌对生物生效，不作用于玩家"));
            text.add(4, Text.darkGray("逆鳞不可触，触之必反"));
        }
    })
    // 窥隙棱镜：极限闪避/盾反后标记破绽，佩戴者对被标记目标增伤。
    event.addAdvanced('rainbow:rift_prism', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 极限闪避或盾反成功后，给目标标记「破绽」5 秒"));
            text.add(3, Text.aqua("▸ 你对带破绽的目标造成的伤害 +25%"));
            text.add(4, Text.gray("  破绽只对你的伤害生效，队友不共享"));
            text.add(5, Text.darkGray("缝隙一直在，只是无人看见"));
        }
    })
    // 踏影靴：连续翻滚叠翻滚距离。
    event.addAdvanced('rainbow:shade_tread', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 8 秒内连续翻滚逐层叠加：每层翻滚距离 +0.5"));
            text.add(3, Text.gray("  最多 3 层；4 秒不翻滚则整层清空"));
            text.add(4, Text.darkGray("影随步生，步止影散"));
        }
    })
    // 风属性饰品：判定统一读取 Living Wind 服务端风快照。
    event.addAdvanced('rainbow:wind_pressure_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 风强 ≥ 0.8：护甲 +3，击退抗性 +30%"));
            text.add(3, Text.aqua("▸ 风暴前沿期间：移动速度 +10%"));
            text.add(4, Text.darkGray("风越烈，甲越坚"));
        }
    })
    event.addAdvanced('rainbow:still_air_pendant', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 风强 ≤ 0.10 时：移动速度 +12%，台阶高度 +0.5"));
            text.add(3, Text.darkGray("无风处，步履最轻"));
        }
    })
    event.addAdvanced('rainbow:wind_erosion_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏"));
            text.add(2, Text.aqua("▸ 摔落伤害按风强减免："));
            text.add(3, Text.aqua("  风强 ≥ 0.3：-30%"));
            text.add(4, Text.aqua("  风强 ≥ 0.9：-60%"));
            text.add(5, Text.aqua("  风强 ≥ 1.3：完全免疫"));
            text.add(6, Text.darkGray("风蚀石穿，落地无声"));
        }
    })
    event.addAdvanced('rainbow:wind_eye_compass', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于护符栏，风强 ≥ 0.15 时留下风痕"));
            text.add(2, Text.aqua("▸ 主动：把当前风向锁定为你的视角方向"));
            text.add(3, Text.aqua("  持续 30 秒"));
            text.add(4, Text.gray("  冷却 30 秒"));
        }
    })
    event.addAdvanced('rainbow:headwind_shield', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于背部"));
            text.add(2, Text.aqua("▸ 受到弹射物伤害 -20%"));
            text.add(3, Text.aqua("▸ 主动：展开 5 秒逆风领域，"));
            text.add(4, Text.aqua("  反射 5 格内靠近的弹射物"));
            text.add(5, Text.gray("  冷却 20 秒"));
        }
    })
    event.addAdvanced('rainbow:windwhisper_cloak', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 佩戴于背部"));
            text.add(2, Text.aqua("▸ 视线与风向同向 45° 内时（背风）："));
            text.add(3, Text.aqua("  CombatRoll 翻滚距离 +1.5"));
            text.add(4, Text.darkGray("风在背后，步随心动"));
        }
    })
    // 血肉科技饰品（clanginghowl 联动）
    event.addAdvanced('rainbow:flesh_hunter_medal', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 击杀血肉生物叠 1 层，最多 10 层"));
            text.add(2, Text.aqua("▸ 每层对血肉生物伤害 +2%"));
            text.add(3, Text.aqua("▸ 30 秒无击杀后每 30 秒掉 1 层"));
            text.add(4, Text.darkGray("血肉越厚，猎手越兴奋"));
        }
    })
    event.addAdvanced('rainbow:extraterrestrial_steel_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 近战命中施加宇宙辐射 20 秒"));
            text.add(2, Text.aqua("▸ 对血肉生物额外 +4 伤害"));
            text.add(3, Text.darkGray("天外钢的余温仍在脉动"));
        }
    })
    event.addAdvanced('rainbow:chainsaw_tooth_pendant', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 暴击叠加锯血，最高 IV 级"));
            text.add(2, Text.aqua("▸ 锯血每级 -5% 最大生命"));
            text.add(3, Text.aqua("▸ 带锯血的目标无法被治疗"));
            text.add(4, Text.darkGray("齿痕不会自己长回来"));
        }
    })
    event.addAdvanced('rainbow:deep_burn_ember', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 近战命中施加深燃 10 秒并点燃 4 秒"));
            text.add(2, Text.aqua("▸ 深燃期间目标受到火焰伤害 +60%"));
            text.add(3, Text.darkGray("火苗钻进伤口里继续烧"));
        }
    })
    event.addAdvanced('rainbow:overload_core', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 主动：8 秒过载，+45% 移速、+4 攻击"));
            text.add(2, Text.aqua("▸ 过载结束后护甲 -40%，持续 10 秒"));
            text.add(3, Text.gray("  冷却 40 秒"));
            text.add(4, Text.darkGray("推得越狠，壳裂得越深"));
        }
    })
    event.addAdvanced('rainbow:flesh_lure', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("▸ 主动：10 秒内吸引周围怪物"));
            text.add(2, Text.aqua("▸ 12 格内血肉生物强制锁定你"));
            text.add(3, Text.gray("  冷却 30 秒"));
            text.add(4, Text.darkGray("把猎手变成猎物"));
        }
    })
    event.addAdvanced('rainbow:big_stomach', (item, advanced, text) => {
      text.add(1, Text.gray("按[SHIFT]查看详细"));
      if (event.shift) {
        text.remove(1)
        text.add(1, Text.aqua("▸ 食用/饮用速度 +50%"));
        text.add(2, Text.aqua("▸ 饱食度满仍可进食"));
        text.add(3, Text.aqua("▸ 受伤时以饱和度抵消伤害"));
        text.add(4, Text.darkGray("我好吃个蜜汁火腿，烤鸡这一块~"));
      }
    })
    event.addAdvanced(['rainbow:adventure_charm'], (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
          text.remove(1)
          text.add(1, Text.aqua("佩戴后放置方块将受限制"));
          text.add(2, Text.aqua("佩戴极限之证时本饰品不生效"));
          }
    })
    event.addAdvanced('rainbow:the_wafer', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("减免10%所受伤害"));
            text.add(2, Text.aqua("延长无敌帧至1.5s"));
        }
    })
    event.addAdvanced(['rainbow:despair_insignia'], (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
          text.remove(1)
          text.add(1, Text.aqua("幸运 -25，抢夺 +3，时运 +3"));
          text.add(2, Text.aqua("经验获取 +400%，护甲与护甲韧性 -50%"));
          text.add(3, Text.red("全属性伤害 -50%"));
          text.add(4, Text.darkGray("高风险，高回报"));
          }
    })
    event.addAdvanced('rainbow:gluttony_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("根据你当前所损失的饥饿值百分比获得加成"));
            text.add(2, Text.aqua("佩戴该护符时免疫饥饿所造成的伤害"));
            //text.add(3, Text.red("联动血战沙场之证"));
        }
    })
    /*event.addAdvanced('rainbow:golden_piggy_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("猪灵不会攻击你"));
            text.add(2, Text.aqua("无敌帧延长到2s"));
        }
    })*/
    event.addAdvanced('rainbow:monster_meat', (item, advanced, text) => {
        text.remove(0)
        if (Client.player && Client.player.hasEffect('rainbow:monster')) {
            text.add(0, "人肉");
        } else {
            text.add(0, "怪肉");
        }
    })
    /*event.addAdvanced('rainbow:musical_score', (item, advanced, text) => {
        if(item.nbt == null) return;
        if (item.nbt.music != null && item.nbt.music.length > 0) {
            // 数字下标对应的中文名称
            let IDs = ['沉思', '歌颂', '寻匿', '感受', '仰慕', '呼唤', '憧憬', '想象'];
    
            // 拼接显示字符串
            let musicNames = item.nbt.music.map(num => {
                if (num >= 0 && num < IDs.length) {
                    return IDs[num];
                } else {
                    return "未知"; // 避免越界
                }
            }).join(" → "); // 用箭头连接多个乐曲
    
            // 添加到显示文本中
            text.add(1, Text.gold("当前乐曲: ").append(Text.gray(musicNames)));
        }
    })*/
    event.addAdvanced('rainbow:reload_core', (item, advanced, text) => {
        text.add(1, Text.aqua(`盾反时霰弹炮冷却 -33%`));
        text.add(2, Text.aqua(`主动：10秒内霰弹炮冷却立即取消，最多3次`));
        text.add(3, Text.darkGray("已经在换弹啦~"));
    })
    /*event.addAdvanced('rainbow:lyre', (item, advanced, text) => {
        text.add(1, Text.aqua(`取消号角CD`));
    })*/

    event.addAdvanced('rainbow:sharpshooter_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            // 神射手护符只在佩戴者发射的弹幕爆头后，按射手与目标距离计算伤害倍率。
            text.add(1, Text.aqua("佩戴者发射的弹幕爆头后，按距离增伤"));
            text.add(2, Text.aqua("伤害倍率：1 + 距离（格）×10%"));
            text.add(3, Text.aqua("最多按20格计算（最高3倍伤害）"));
        }
    })

    // 装填核心已移除能量充能机制，不再显示能量条；连射核心保留
    event.addAdvanced('rainbow:short_core', (item, advanced, text) => {
        let energy = item.nbt ? (item.nbt.getFloat("Energy") || 0) : 0;
        let color = energy >= 100 ? "§a" : "§e";
        text.add(1, Text.of(`当前能量: ${color}${energy.toFixed(1)} / 100.0`));
    })

    // 狂怒面具：显示受伤充能与饰品NBT中保存的下一次音调进度
    event.addAdvanced('rainbow:fury_mask', (item, advanced, text) => {
        let energy = 0;
        let pitch = 1.0;
        try {
            if (item.nbt != null) {
                energy = item.nbt.getFloat("Energy") || 0;
                pitch = item.nbt.getFloat("FuryPitch") || 1.0;
            }
        } catch (e) {
            console.log("[狂怒面具提示] 读取怒气或音调出错: " + e);
        }
        energy = Math.max(0, Math.min(10, energy));
        pitch = Math.max(1.0, Math.min(2.0, pitch));
        let energyColor = energy >= 10 ? "§a" : "§e";
        let pitchColor = pitch >= 2.0 ? "§a" : "§6";
        text.add(1, Text.of(`当前怒气: ${energyColor}${energy.toFixed(1)} / 10.0`));
        text.add(2, Text.of(`下次音调: ${pitchColor}${pitch.toFixed(1)} / 2.0`));
        text.add(3, Text.aqua(`受到伤害累计充能，满10点进入狂怒状态（持续11秒，冷却5秒）`));
        text.add(4, Text.aqua(`狂怒期间每次攻击回复5血，非重击暴击额外回复20血`));
        text.add(5, Text.gold(`触发音效会逐次升调，达到最高音调后重置`));
    })

    // 葵花宝典：提示治疗代价、生命伤害和翻滚后的单次免伤
    event.addAdvanced('rainbow:fist_of_seven_wounds', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.red("受到治疗效果 -100%"));
            text.add(2, Text.aqua("佩戴时：每次翻滚后免疫下一次伤害"));
            text.add(3, Text.darkGray("天下武功，唯快不破"));
        }
    })

    // 生命之花：提示根据已损失生命比例获得的治疗加成。
    event.addAdvanced('rainbow:relic_flower', (item, advanced, text) => {
        text.add(1, Text.aqua('▸ 受到治疗加成 = 1 - 当前生命值 / 最大生命值'));
        text.add(2, Text.gray('▸ 生命值越低，加成越高；最低生命时 +100%'));
    })

    event.addAdvanced('rainbow:beacon_ball', (item, advanced, text) => {
        if(!item.nbt) return;
        text.add(1, Text.gold(`绑定坐标：`).append(Text.yellow(`X:${item.nbt.getInt("X")} Y:${item.nbt.getInt("Y")} Z:${item.nbt.getInt("Z")}`)));
        text.add(1, Text.gold(`绑定机器：`).append(Text.yellow(`${item.nbt.getString("MACHINE")}`)));
    })
    event.addAdvanced('rainbow:phantom_body', (item, advanced, text) => {
        text.add(1, Text.aqua(`触发烛心面具模仿生物的主动技能`));
    })
    event.addAdvanced('rainbow:lilith_hug', (item, advanced, text) => {
        text.add(1, Text.aqua(`你将变为吸血鬼`));
        text.add(2, Text.red(`那么代价呢？`));
    })
    event.addAdvanced('rainbow:cruncher_charm', (item, advanced, text) => {
      // 读取贪咀护符的进食任务数据（服务器同步的饰品 NBT，PlayerTick 每秒刷新）
      let foodId = null;
      let taskDone = false;
      let streak = 0;
      let remaining = -1;
      if (item.nbt != null && item.nbt.contains("cc_epoch")) {
        foodId = item.nbt.getString("cc_food");
        taskDone = item.nbt.getBoolean("cc_done");
        streak = item.nbt.getInt("cc_streak");
        if (item.nbt.contains("cc_remaining")) {
          remaining = item.nbt.getInt("cc_remaining");
        }
      }
      // 非SHIFT：显示当期想吃食物；未初始化时提示佩戴开启任务
      text.add(1, Text.gray("按[SHIFT]查看详细"));
      text.add(2, Text.gray("佩戴后开启进食任务"));
      if (event.shift) {
        text.remove(1)
        text.remove(2)
        text.add(1, Text.aqua("▸ 每2秒消耗2饥饿回复2生命（需生命未满且饥饿过半）"));
        text.add(2, Text.aqua("▸ 每2个游戏日想吃一种食物"));
        text.add(3, Text.aqua("▸ 连续完成10个任务进化为大胃袋"));
        let line = 4;
        if (foodId != null && foodId != "") {
          text.add(line, Text.gold("目标食物：").append(Text.gold(Item.of(foodId).getDisplayName().getString())));
          line++;
          text.add(line, Text.gray(foodId));
          line++;
          if (taskDone) {
            text.add(line, Text.green("状态：已完成本轮进食"));
          } else {
            text.add(line, Text.yellow("状态：尚未吃到指定食物"));
          }
          line++;
        } else {
          text.add(line, Text.gray("还未开启进食任务"));
          line++;
        }
        // 距下次换食的剩余时间（cc_remaining 由服务器 PlayerTick 写入）
        if (remaining >= 0) {
          if (remaining <= 0) {
            text.add(line, Text.aqua("即将换食"));
          } else {
            let days = Math.floor(remaining / 24000);
            let hours = Math.floor((remaining % 24000) / 1000);
            text.add(line, Text.aqua("距下次换食：约 " + days + " 游戏日 " + hours + " 小时"));
          }
          line++;
        }
        text.add(line, Text.aqua("任务进度：").append(Text.gold("" + streak)).append(Text.aqua("/10")));
        line++;
      }
    })
    event.addAdvanced('rainbow:eye_of_satori', (item, advanced, text) => {
        text.add(1, Text.gold("开眼: ").append(Text.aqua("蹲下时相机跟随准心实体")));
        text.add(2, Text.gold("闭眼: ").append(Text.aqua("降低被怪物发现的概率")));
    })
    /*event.addAdvanced('rainbow:musical_score', (item, advanced, text) => {
        text.add(1, Text.gold("记录: ").append(Text.gray("拿在副手吹响号角进行记录，如果形成完整乐谱可以右键释放对应魔法")));
    })*/
    event.addAdvanced('rainbow:soul_diamond_ctroller_detention', (item, advanced, text) => {
        text.add(1, Text.aqua(`右键回收被脑控的佣兵生物`));
    })
    event.addAdvanced('rainbow:purified_cloth', (item, advanced, text) => {
        text.add(1, Text.aqua(`长按右键擦掉副手物品的诅咒附魔`));
    })
    event.addAdvanced('rainbow:chronos', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("右键：返回前5s的位置和血量"));
            text.add(2, Text.aqua("在结构内可以直接重置结构"));
            text.add(3, Text.aqua("潜行右键：以自身为中心半径8格区域时间停止（持续5秒）"));
        }
    })
    // 小宇宙物品：说明进入个人世界与返回进入前位置的右键行为。
    event.addAdvanced('rainbow:mini_world', (item, advanced, text) => {
        text.add(1, Text.aqua('右键：进入自己的个人小世界'))
        text.add(2, Text.aqua('个人世界内右键：返回进入前的位置'))
    })
    // 远古之庇护说明 MineTeam 非白队伍条件、队伍图标入口与分担规则。
    event.addAdvanced('rainbow:ancientaegis', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("右键提示 MineTeam 队伍入口；在物品栏点击队伍图标选队"));
            text.add(2, Text.aqua("佩戴者受到伤害后保留 75%，同队队友合计分担 25%"));
            text.add(3, Text.aqua("白色队伍是默认队伍，按未组队处理"));
            text.add(4, Text.aqua("同队在线存活队友无需佩戴；白队伍时不生效"));
        }
        text.add(Text.darkGray("美术资源：Forgotten Relics"))
    })
    /*event.addAdvanced('rainbow:luoyang_shovel', (item, advanced, text) => {
        text.add(1, Text.aqua("右键可直接提取出考古物品"));
    })*/
    event.addAdvanced('rainbow:oceantooth_necklace', (item, advanced, text) => {
        text.add(1, Text.gray("与狱牙吊坠互斥"));
        if (item.getMaxDamage && item.getDamage) {
            let dmg = item.getDamage();
            let maxDmg = item.getMaxDamage();
            text.add(Text.aqua("耐久：").append(Text.yellow(`${maxDmg - dmg} / ${maxDmg}`)));
        }
    })
    event.addAdvanced('rainbow:infernotooth_necklace', (item, advanced, text) => {
        text.add(1, Text.gray("与海牙吊坠互斥"));
    })
    event.addAdvanced('rainbow:dead_river', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        let nbt = item.getNbt();
        let souls = nbt !== null ? nbt.getInt("Souls") : 0;
        text.add(2, Text.aqua("灵魂：").append(Text.yellow(`${souls}`)));
        if (event.shift) {
            text.remove(1)
            text.remove(2)
            text.add(1, Text.aqua("击杀生物储存灵魂"));
            text.add(2, Text.aqua("技能：释放所有灵魂召唤幽魂护卫"));
            text.add(3, Text.aqua("消耗3：壮硕幽魂 (高血高攻)"));
            text.add(4, Text.aqua("消耗2：悍将幽魂 (冲刺破盾)"));
            text.add(5, Text.aqua("消耗1：引导幽魂 (均衡型)"));
            text.add(6, Text.aqua("优先召唤高消耗变种"));
            text.add(7, Text.aqua("配合莉莉丝之拥可消耗灵魂免死一次"));
            text.add(8, Text.gray("手持 spectralibur 时每秒转移1灵魂"));
            text.add(9, Text.darkGray("拘束制御术式 零 解"));
        }
    })
    // 先驱者动力剑已整项注释停用；原 tooltip 保留供后续恢复。
    /*event.addAdvanced('rainbow:power_sword', (item, advanced, text) => {
        // 先判断 NBT 是否存在，并显示单物品当前的分解立场状态。
        let nbt = item.getNbt();
        let active = nbt != null && nbt.getBoolean("DecompositionField");
        text.add(1, active ? Text.gold("[分解立场]") : Text.gray("[未激活]"));
        text.add(2, Text.gold("能量：").append(Text.yellow(nbt != null ? `${nbt.getInt("Power")}` : "0")));
        text.add(3, Text.gray("右键：开启 10 秒分解立场"));
        text.add(4, Text.gray("攻击会消耗立场能量"));
    })*/
    // 决斗细剑：说明主手闪避加成、被动闪避回血、UUID 追击与极限闪避力量效果。
    event.addAdvanced('rainbow:duel', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 主手：+20% 闪避几率"));
        text.add(2, Text.aqua("▸ 连续攻击同一生物（按 UUID）：伤害 ×1.5"));
        text.add(3, Text.aqua("▸ 触发被动闪避：恢复 4 点生命值"));
        text.add(4, Text.aqua("▸ 触发极限闪避：获得力量 I，持续 3 秒"));
        text.add(5, Text.gray("▸ 更换目标后重新记录目标 UUID"));
    })
    event.addAdvanced('rainbow:amber_bee', (item, advanced, text) => {
        text.add(1, Text.gray("按 [ALT] 查看详细"));

        if (event.alt) {
            text.remove(1);

            const nbt = item.getNbt();
            if (!nbt || !nbt.contains('extracted_gene')) {
                text.add(1, Text.gray("❌ 无基因信息"));
                return;
            }

            let geneId = nbt.getString('extracted_gene');

            // 解析双字符基因: char[0](显性) + char[1](隐性)
            if (geneId && geneId.length === 2) {
                text.add(1, Text.gold("基因: ").append(Text.yellow(`${geneId}`)));
                text.add(1, Text.gray(`- 显性: ${geneId.charAt(0)}, 隐性: ${geneId.charAt(1)}`));
            } else if (geneId) {
                text.add(1, Text.gold("基因: ").append(Text.yellow(`${geneId}`)));
            }

            // 基因效果系统已删除，GeneEffectMap 不再定义；以下分支永远不会执行。
            /*
            // 显示基因属性效果
            if (global.GeneEffectMap && global.GeneEffectMap[geneId]) {
                let effect = global.GeneEffectMap[geneId];
                let opLabel = effect.OPERATION === "addition" ? "+" : "×";
                text.add(1, Text.gray(`效果: ${effect.attribute} ${opLabel}${effect.NUMBER}`));
            } else if (geneId) {
                text.add(1, Text.gray("该基因无特殊效果"));
            }
            */
        }
    });
    event.addAdvanced('rainbow:365_exe', (item, advanced, text) => {
        text.add(1, Text.aqua(`根据剩余的义体容量提供加成`));
    })
    event.addAdvanced('rainbow:biological_monitoring', (item, advanced, text) => {
        text.add(1, Text.aqua(`当你血量低于最大生命值25%时立刻回满血量`));
    })
    event.addAdvanced('rainbow:cyber_nerve_cpu', (item, advanced, text) => {
        text.add(1, Text.gold(`[义体前置]`));
    })
    event.addAdvanced('rainbow:soul_hex_block', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("标记5格内非玩家实体"));
            text.add(2, Text.aqua("标记实体获得油漆层视觉提示"));
            text.add(3, Text.aqua("击杀标记实体可获得特殊掉落物"));
        }
    })
    event.addAdvanced('rainbow:docker', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("通用型物品传输方块，支持6种模式"));
            text.add(2, Text.aqua("模式0-2: 将容器物品转移到玩家身上"));
            text.add(3, Text.aqua("模式3-5: 将玩家背包映射到容器(实时同步)"));
            text.add(4, Text.aqua("潜行右键切换模式，需绑定玩家"));
        }
    })
    event.addAdvanced('rainbow:docker_nether_on', (item, advanced, text) => {
        text.add(1, Text.aqua(`收集附近的唱片机音乐，产生下界之音`));
    })
    event.addAdvanced('rainbow:treasure_necklace', (item, advanced, text) => {
        text.add(1, Text.aqua("击杀生物积累能量，满100后消耗耐久产出战利品"));
        let nbt = item.getNbt();
        if (!nbt) return;
        text.add(2, Text.aqua("能量：").append(Text.yellow(`${nbt.getInt("kill")} / 100`)));
    })
    // 已停用：幽匿护符 tooltip。
    /*
    event.addAdvanced('rainbow:sculk_affinity', (item, advanced, text) => {
        text.add(1, Text.aqua("站在幽匿方块上时获得"));
        text.add(2, Text.aqua("+20% 移动速度"));
        text.add(3, Text.aqua("每秒恢复 10 点生命值"));
        text.add(4, Text.aqua("监守者不会攻击你"));
    })
    */
    event.addAdvanced('rainbow:ccb', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("右键生物骑乘，控制其移动与攻击"));
            text.add(2, Text.aqua("为坐骑提供 +20血量 / +10护甲 / +5攻击"));
            text.add(3, Text.red("无法骑乘凋灵和末影龙"));
        }
    })
    event.addAdvanced('rainbow:the_bible', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("根据穿戴的纹饰盔甲数量提供伤害抵消"));
            text.add(2, Text.aqua("每件纹饰盔甲抵消 1 点伤害（最多 4 件）"));
            text.add(3, Text.aqua("受到伤害最低为 0"));
            text.add(4, Text.gold("技能：释放圣经之力"));
            text.add(5, Text.aqua("向外扩散金色冲击波"));
            text.add(6, Text.aqua("推开周围实体"));
            text.add(7, Text.aqua("每次脉冲恢复 100 血量"));
            text.add(8, Text.darkGray("天主和帝皇"));
        }
    })
    event.addAdvanced('rainbow:mini_moon', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("开启后持续 10 秒，对周围敌人造成范围伤害"));
            text.add(2, Text.aqua("半径 5 格，每秒造成 6 点伤害，不造成击退"));
            text.add(3, Text.gray("受到远程伤害时释放冲击波拦截抛射体"));
        }
    })
    event.addAdvanced('rainbow:sprite', (item, advanced, text) => {
        text.add(1, Text.aqua("移动时获得"));
        text.add(2, Text.aqua("+10 护甲 / +3 攻击 / +50% 击退抗性"));
    })
    event.addAdvanced('rainbow:curse_crown', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("根据主副手与盔甲栏每个诅咒附魔提供加成"));
            text.add(2, Text.aqua("每诅咒：+4% 暴击率 / +8% 暴击伤害 / -1 幸运"));
        }
        text.add(Text.darkGray("美术资源：Forgotten Relics"))
    })
    event.addAdvanced('rainbow:clawofhorus', (item, advanced, text) => {
        text.add(1, Text.aqua("隐匿时获得暴击率与暴击伤害加成"));
    })
    event.addAdvanced('rainbow:sharingan', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("极限闪避或盾反成功时，洞察破绽"));
            text.add(2, Text.aqua("▸ 恢复主副手与饰品栏中物品的冷却"));
            text.add(3, Text.aqua("▸ 每次减少该物品当前剩余冷却的 25%"));
            text.add(4, Text.darkGray("你那双写轮眼，究竟能看多远？"));
        }
    })
    event.addAdvanced('rainbow:shiny_stone', (item, advanced, text) => {
        text.add(1, Text.aqua("不移动时每秒恢复4点生命值"));
        text.add(2, Text.aqua("▸ 潜行时强制视为静止，移动中也可回血"));
        text.add(Text.darkGray("美术资源：Forgotten Relics"))
    })
    // 木人桩
    // 机制：静止不动时暴击率 +15%、暴击伤害 +30%（Registry_curios.js 每 20 tick 判定位移）
    event.addAdvanced('rainbow:wooden_dummy', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 静止不动时暴击率 +30%"));
            text.add(2, Text.aqua("▸ 静止不动时暴击伤害 +50%"));
            text.add(3, Text.gray("  移动后加成消失；潜行时强制视为静止"));
        }
    })
    // 心之项链（功能见 startup_scripts/Registry/Registry_curios.js）
    event.addAdvanced('rainbow:necklace_of_heart', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 最大生命值 +4（2颗心）"));
            text.add(2, Text.aqua("▸ 每2秒自动恢复 1 点生命值"));
        }
    })
    event.addAdvanced('rainbow:dark_sun_ring', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("火焰/岩浆伤害有概率转化为治疗"));
            text.add(2, Text.aqua("小于10的伤害有概率完全抵消"));
            text.add(3, Text.gold("以上效果均受幸运值影响"));
        }
        text.add(Text.darkGray("美术资源：Forgotten Relics"))
    })
    event.addAdvanced('rainbow:lucky_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("获得幸运值加成"));
    })
    event.addAdvanced('rainbow:hero_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("根据手持武器的攻击速度提供加成"));
            text.add(2, Text.aqua("慢速武器：护甲穿透 +150%"));
            text.add(3, Text.aqua("快速武器：额外 +3 攻击伤害"));
        }
    })
    event.addAdvanced('rainbow:gravity_core', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("空中潜行快速下坠，落地造成范围伤害"));
            text.add(2, Text.aqua("动能伤害越高，践踏伤害越高"));
        }
    })
    event.addAdvanced('species:kinetic_core', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("受到伤害或成功闪避时触发范围动能爆破"));
            text.add(2, Text.aqua("受伤爆破按本次伤害计算；闪避爆破固定 6 点"));
            text.add(3, Text.aqua("爆破半径 7 格，伤害随距离衰减"));
        }
    })
    event.addAdvanced('rainbow:giants_ring', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("碰撞体积变大 1.5 倍"));
            text.add(2, Text.aqua("冲刺时对周围生物造成踩踏伤害"));
            text.add(3, Text.aqua("践踏伤害 = 10 + 动能伤害 + 最大生命10%"));
        }
        text.add(Text.darkGray("美术资源：Demi's Enigmatic Dice"));
    })
    event.addAdvanced('rainbow:libra', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("攻击时交换双方所有药水效果"));
            text.add(2, Text.aqua("你的效果复制给目标，目标的效果复制给你"));
        }
    })
    event.addAdvanced('rainbow:cloud_boots', (item, advanced, text) => {
        text.add(1, Text.aqua("免疫摔落伤害"));
    })
    event.addAdvanced('rainbow:moai_charm', (item, advanced, text) => {
        text.add(1, Text.aqua("生物碰撞箱对你无影响"));
        text.add(2, Text.aqua("100% 击退抗性"));
        text.add(3, Text.darkGray("美术资源：Demi's Enigmatic Dice"));
    })
    event.addAdvanced('rainbow:chaos_core', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("受到伤害乘以 [0.0 ~ 2.0] 倍率"));
            text.add(2, Text.aqua("概率反弹伤害给攻击者"));
            text.add(3, Text.gold("以上效果均受幸运值影响"));
        }
        text.add(Text.darkGray("美术资源：Forgotten Relics"))
    })
    event.addAdvanced('rainbow:luban_lock', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("空手右键捕获上方3×3×3结构"));
            text.add(2, Text.aqua("破坏后保留结构到物品"));
            text.add(3, Text.aqua("放置时自动还原结构，含方块实体"));
        }
    })
    event.addAdvanced('rainbow:ender_air', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("不穿戴盔甲且进入隐匿状态"));
            text.add(2, Text.aqua("隐匿状态下每不穿一件盔甲+4%伤害"));
            text.add(3, Text.darkGray("据说闻起来像葡萄汁"));
        }
    })
    // 鸦羽骨哨：主动技能将使用者和附近实体送入个人维度，10 秒后各自返回原位置。
    event.addAdvanced('rainbow:whistle', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("主动技能：将自身传送进个人维度"));
            text.add(2, Text.aqua("同时传送使用前半径 8 格内的所有实体"));
            text.add(3, Text.aqua("包括附近玩家，排除使用者自身"));
            text.add(4, Text.aqua("10 秒后各自返回进入前的维度和位置"));
            text.add(5, Text.aqua("冷却 20 秒"));
        }
    })
    event.addAdvanced('rainbow:hand_of_scratches', (item, advanced, text) => {
        text.add(Text.aqua("攻击额外触发最大生命值5%伤害，冷却5s"))
    })
    event.addAdvanced('rainbow:super_hormone', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("主动技能：全局时间减缓 80%（10秒）"));
            text.add(2, Text.aqua("恢复 1000 点生命值 + 迅捷 II"));
            text.add(3, Text.gold("触发时视角边缘闪耀金光"));
            text.add(4, Text.gray("冷却 30 秒"));
        }
    })
    //巫毒女巫锅
    event.addAdvanced('mysticartifacts:witch_pot', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("攻击者每有一个负面药水效果"));
            text.add(2, Text.aqua("减少对该攻击者所受伤害的 4%"));
            text.add(3, Text.gold("最高减免 100%"));
        }
    })
    //滴水兽
    event.addAdvanced('oreganized:gargoyle', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("站立不动时提供 +30 盔甲值"));
            text.add(2, Text.aqua("移动时盔甲加成消失"));
        }
    })
    // 吐根酊
    event.addAdvanced('rainbow:lpecac', (item, advanced, text) => {
        text.add(1, Text.aqua("造成伤害时在目标位置触发范围伤害"));
        text.add(2, Text.aqua("可由近战、远程和法术伤害触发，不造成击退"));
    })
    // 腐烂之心
    event.addAdvanced('rainbow:rotten_heart', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("血量≤20时，每少1点血量"));
            text.add(2, Text.aqua("提升 1 点血量上限"));
            text.add(3, Text.aqua("血量>20时加成失效"));
        }
    })
    // 乌鸦之心
    /*event.addAdvanced('rainbow:crow_heart', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("消耗的心之容器越多，加成越高"));
            text.add(2, Text.aqua("每个空容器(半颗心)："));
            text.add(3, Text.aqua("+0.8 攻击伤害 / +1.5 护甲"));
        }
    })*/
    // ==========================================
    // ✨ MysticArtifacts 奇器玄兵 物品介绍
    // ==========================================
    // 超薄橡胶
    event.addAdvanced('mysticartifacts:rubber', (item, advanced, text) => {
        text.add(1, Text.aqua("超薄橡胶，用于合成民主(绝地潜兵)防具"));
    })
    // 幽匿箭
    event.addAdvanced('mysticartifacts:sculk_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("追猎 6 格内移动中的生物并自动转向命中"));
        text.add(2, Text.gray("无法回收"));
    })
    // 虚空箭
    event.addAdvanced('mysticartifacts:void_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("无重力恒定高速飞行，贯穿所有生物(穿刺127)"));
        text.add(2, Text.gray("5秒后消散，命中的箭可回收"));
    })
    // 占卜者之石
    event.addAdvanced('mysticartifacts:tracking_arrow', (item, advanced, text) => {
        text.add(1, Text.red("右键消耗自身2点生命(≤2血直接死亡)"));
        text.add(2, Text.aqua("环绕身边旋转，自动索敌并撞击最近目标"));
        text.add(3, Text.aqua("每次撞击造成 8 点伤害"));
    })
    // 绝密(Helldiver)防具套装
    event.addAdvanced(['mysticartifacts:democracy_helmet', 'mysticartifacts:democracy_chestplate', 'mysticartifacts:democracy_leggings', 'mysticartifacts:democracy_boots', 'rainbow:democracy_helmet', 'rainbow:democracy_chestplate', 'rainbow:democracy_leggings', 'rainbow:democracy_boots'], (item, advanced, text) => {
        text.add(1, Text.aqua("绝地潜兵战术护甲(防御 6/11/9/6)"));
        text.add(2, Text.aqua("韧性 +4，使用超薄橡胶修复"));
        text.add(3, Text.gray("GEO 战术模型，按装备部位显示"));
    })
    // 下界之音
    event.addAdvanced('mysticartifacts:nether_of_voice', (item, advanced, text) => {
        text.add(1, Text.aqua("右键释放：飞行中持续转向准星方向"));
        text.add(2, Text.aqua("命中造成 10 点伤害，命中后停止追踪"));
    })
    // 空爆箭
    event.addAdvanced('mysticartifacts:airburst_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("接近敌人3米内自动引爆"));
        text.add(2, Text.aqua("散射 12(±8) 枚空爆I小型箭"));
    })
    // 空爆I
    event.addAdvanced('mysticartifacts:exploding_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("命中时产生 2 格爆炸"));
        text.add(2, Text.aqua("再散射 3~6 枚空爆II"));
    })
    // 空爆II
    event.addAdvanced('mysticartifacts:final_exploding_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("命中时产生 2 格爆炸(不破坏方块)"));
    })
    // 延迟TNT箭（已移植进 MysticArtifacts mod）
    event.addAdvanced('mysticartifacts:tnt_arrow', (item, advanced, text) => {
        text.add(1, Text.aqua("命中生物立即爆炸(强度3，不破坏方块)"));
        text.add(2, Text.aqua("击中方块 2 秒后爆炸"));
    })
    // 末影苦无
    event.addAdvanced('mysticartifacts:ender_kunai', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("右键投掷(可叠加16)，落地后发光"));
            text.add(2, Text.aqua("遭受攻击瞬间传送回苦无处"));
            text.add(3, Text.aqua("取消该次伤害并消耗苦无"));
            text.add(4, Text.aqua("苦无 60 秒后消失"));
        }
    })
    // 二龙戏珠
    event.addAdvanced('mysticartifacts:two_dragons_play_ball', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("右键召唤火/冰双龙珠环绕转动(直径5格,40秒)"));
            text.add(2, Text.aqua("龙珠碰撞造成 5 点伤害"));
            text.add(3, Text.aqua("长按攻击键抛飞龙扇：自动索敌弹射6次后返回"));
            text.add(4, Text.aqua("返回后龙珠恢复，每次释放消耗3耐久"));
            text.add(5, Text.aqua("冷却 2 秒"));
        }
    })
    // 武士刀
    event.addAdvanced('mysticartifacts:katana', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.gold("▸ 长按右键防御(消耗2血量)"));
            text.add(2, Text.aqua("  开头0.5秒内为完美格挡窗口"));
            text.add(3, Text.aqua("  完美格挡：弹反弹道并反弹近战伤害"));
            text.add(4, Text.aqua("  普通格挡：抵消伤害"));
            text.add(5, Text.aqua("  格挡时触发 ParticleJS 格挡粒子反馈"));
            text.add(6, Text.gold("▸ 潜行右键居合斩"));
            text.add(7, Text.aqua("  消耗6血量向前冲刺，斩击路径上所有敌人"));
            text.add(8, Text.aqua("  冲刺伤害 = 攻击力×10，斩后10秒强化姿态"));
            text.add(9, Text.aqua("  使用后短暂冷却"));
        }
    })
    // 击杀牌叠
    event.addAdvanced('mysticartifacts:poker_card', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("左键投掷扑克牌（伤害4，冷却0.65秒）"));
            text.add(2, Text.aqua("飞牌贯穿敌人，落地后发光标记"));
            text.add(3, Text.aqua("右键回收20格内的落地牌"));
            text.add(4, Text.aqua("回收途中切割路径上的敌人(伤害6)"));
        }
    })
    // 扑克牌(投掷物)
    event.addAdvanced('mysticartifacts:poker_card_projectile', (item, advanced, text) => {
        text.add(1, Text.darkGray("扑克牌投掷物的物品形态，仅供渲染展示"));
    })
    // 死亡之眼
    event.addAdvanced('mysticartifacts:death_eye', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("饰品。佩戴后36格内的生物"));
            text.add(2, Text.aqua("会显示摇曳的死亡切割线"));
            text.add(3, Text.aqua("近战攻击与切割线重合时"));
            text.add(4, Text.gold("伤害×2(处决)"));
        }
    })
    // 王之宝库
    event.addAdvanced('mysticartifacts:sword_swarm_charm', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            let count = (item.nbt != null && item.nbt.contains("EatenSwords")) ? item.nbt.getList("EatenSwords", 8).size() : 0
            text.add(1, Text.aqua(`已吞噬剑种：${count}`))
            text.add(2, Text.aqua("在背包中用剑右键点击首饰吞入(每种剑仅一次)"));
            text.add(3, Text.aqua("长按攻击键自动发射幻影剑(每2tick一把)"));
            text.add(4, Text.aqua("幻影剑伤害 = 已吞噬剑种数量"));
            text.add(5, Text.aqua("吞噬过的剑会环绕浮现在饰品周围"));
        }
    })
    // 量子密钥
    event.addAdvanced('mysticartifacts:quantum_key', (item, advanced, text) => {
        // KubeJS 接管 MysticArtifacts 的量子密钥生命周期提示。
        text.add(1, Text.aqua("量子加密的解锁密钥"));
        text.add(2, Text.red("生成后60秒未使用即失效"));
        text.add(3, Text.aqua("用于解锁曼德尔砖"));
    })
    // 曼德尔砖
    event.addAdvanced('mysticartifacts:mandel_brick', (item, advanced, text) => {
        // KubeJS 接管 MysticArtifacts 的曼德尔砖解锁与开奖提示。
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("将未过期的量子密钥右键到它进行解锁"));
            text.add(2, Text.aqua("解锁后再次右键开启，获得随机奖励"));
        }
    })
    // rainbow 命名空间的量子密钥：显示复刻机制和当前剩余时间。
    event.addAdvanced('rainbow:quantum_key', (item, advanced, text) => {
        try {
            text.add(1, Text.aqua("量子加密的解锁密钥"));
            let creationTime = null
            if (item.nbt != null && item.nbt.contains("CreationTime")) {
                creationTime = item.nbt.getLong("CreationTime")
            }
            if (creationTime == null || Client.player == null) {
                text.add(2, Text.gray("生成后60秒未使用即失效"));
                return
            }
            let clientLevel = Client.player.level
            if (clientLevel == null || typeof clientLevel.getTime !== 'function') {
                text.add(2, Text.gray("生成后60秒未使用即失效"));
                return
            }
            let remainingTicks = 1200 - (clientLevel.getTime() - creationTime)
            if (remainingTicks > 0) {
                text.add(2, Text.gray("剩余时间：" + Math.floor(remainingTicks / 20) + "秒"));
            } else {
                text.add(2, Text.red("已失效"));
            }
            text.add(3, Text.aqua("用于解锁曼德尔砖"));
        } catch (e) {
            console.log('[量子密钥] rainbow 提示信息失败: ' + e)
        }
    })
    // rainbow 命名空间的曼德尔砖：显示解锁和开奖状态。
    event.addAdvanced('rainbow:mandel_brick', (item, advanced, text) => {
        try {
            let unlocked = item.nbt != null && item.nbt.contains("Unlocked") && item.nbt.getBoolean("Unlocked")
            text.add(1, unlocked ? Text.green("已解锁：右键开启随机奖励") : Text.gray("未解锁：按SHIFT查看详细"));
            if (event.shift) {
                text.remove(1)
                text.add(1, Text.aqua("将未过期的量子密钥右键到它进行解锁"));
                text.add(2, Text.aqua("解锁后再次右键开启，获得随机奖励"));
            }
        } catch (e) {
            console.log('[曼德尔砖] rainbow 提示信息失败: ' + e)
        }
    })
    // 器灵
    event.addAdvanced('mysticartifacts:artifact_spirit', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("可吞噬：弓/弩/喷溅药水/滞留药水/土豆炮/灼烧器"));
            text.add(2, Text.aqua("佩戴后召唤器灵跟随战斗"));
            text.add(3, Text.aqua("自动攻击你正在攻击的目标"));
            text.add(4, Text.aqua("弹药从你的末影箱消耗"));
            text.add(5, Text.aqua("箭/烟花/药水/煤炭对应不同武器"));
        }
    })
    // 钻石长矛
    event.addAdvanced('mysticartifacts:spear', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("攻击范围1.5~4.5格(+2格交互距离)"));
            text.add(2, Text.aqua("蓄力穿刺：直线刺穿路径上的敌人"));
            text.add(3, Text.aqua("近战切换类长武器，无法破坏方块"));
        }
    })
    // 破坏者刺雷
    event.addAdvanced('mysticartifacts:griefer_spear', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("蓄力穿刺攻击"));
            text.add(2, Text.aqua("命中敌人时产生 2 格刺雷爆炸"));
            text.add(3, Text.aqua("爆炸不破坏方块"));
        }
    })
    // 伪抄
    event.addAdvanced('mysticartifacts:codex', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("铁砧中与古代书合成：录刻附魔"));
            text.add(2, Text.aqua("刻录等级 = 该附魔上限+2级"));
            text.add(3, Text.aqua("再将伪抄与武器/装备铁砧合成"));
            text.add(4, Text.aqua("可将该附魔提升1级(等级需正好差1级)"));
            text.add(5, Text.red("合成消耗30~50级经验"));
        }
    })
    // 奥数法典：提示射线距离、目标限制与变身时长。
    event.addAdvanced('rainbow:arcane_codex', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1);
            text.add(1, Text.aqua("主动：射线命中 32 格内的非玩家生物"));
            text.add(2, Text.aqua("将目标变为原版猪，持续 10 秒后恢复"));
            text.add(3, Text.gold("不支持玩家、盔甲架等非 Mob 实体"));
        }
    })
    // 全视之眼
    event.addAdvanced('mysticartifacts:all_seeing_eye', (item, advanced, text) => {
        text.add(1, Text.aqua("右键打开在线玩家列表"));
        text.add(2, Text.aqua("选择目标后进入观战视角跟随"));
        text.add(3, Text.aqua("再次右键退出观战"));
    })
    // 求生玉
    event.addAdvanced('mysticartifacts:survival_jade', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("所受伤害转化为[残影]暂存(上限=最大生命)"));
            text.add(2, Text.aqua("残影每3秒衰减1点"));
            text.add(3, Text.aqua("造成伤害时50%转化为治疗(消耗残影)"));
            text.add(4, Text.aqua("取下饰品后残影清空"));
        }
    })
    // ==========================================
    // 📖 图鉴系列饰品（fieldguide 收集进度加成）
    // 加成基于 Field-Guide 对应分类的解锁百分比，与图鉴百科互斥
    // ==========================================
    // 图鉴·植物篇
    event.addAdvanced('rainbow:field_guide_plant', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 植物收集进度 → 治疗溢出"));
            text.add(2, Text.aqua("▸ 100%收集 = +50% 治疗溢出"));
            text.add(3, Text.red("▸ 与图鉴百科互斥"));
        }
    })
    // 图鉴·动物篇
    event.addAdvanced('rainbow:field_guide_animal', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 动物收集进度 → 宠物伤害"));
            text.add(2, Text.aqua("▸ 100%收集 = +20 宠物伤害"));
            text.add(3, Text.red("▸ 与图鉴百科互斥"));
        }
    })
    // 图鉴·怪物篇
    event.addAdvanced('rainbow:field_guide_monster', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 怪物收集进度 → 当前生命伤害"));
            text.add(2, Text.aqua("▸ 100%收集 = +10% 当前生命伤害"));
            text.add(3, Text.red("▸ 与图鉴百科互斥"));
        }
    })
    // 图鉴·BOSS篇
    event.addAdvanced('rainbow:field_guide_boss', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ BOSS收集进度 → 闪避几率"));
            text.add(2, Text.aqua("▸ 100%收集 = +80% 闪避几率"));
            text.add(3, Text.red("▸ 与图鉴百科互斥"));
        }
    })
    // 寻友护符
    event.addAdvanced('rainbow:player_doll', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 根据服务器在线玩家数量提供加成"));
            text.add(2, Text.aqua("▸ 每名在线玩家：挖掘速度 +5%"));
            text.add(3, Text.aqua("▸ 每名在线玩家：经验获取 +5%"));
            text.add(4, Text.aqua("▸ 每名在线玩家：受到治疗 +5%"));
            text.add(5, Text.gold("▸ 在线玩家 > 1 时激活，图标变化"));
        }
    })
    // 图鉴百科
    event.addAdvanced('rainbow:the_field_guide', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 同时拥有四篇图鉴的全部加成"));
            text.add(2, Text.aqua("▸ 植物收集 → 治疗溢出"));
            text.add(3, Text.aqua("▸ 动物收集 → 宠物伤害"));
            text.add(4, Text.aqua("▸ 怪物收集 → 当前生命伤害"));
            text.add(5, Text.aqua("▸ BOSS收集 → 闪避几率"));
            text.add(6, Text.red("▸ 与四篇图鉴饰品互斥"));
        }
    })
    // 流浪软糖包
    event.addAdvanced('rainbow:wandering_gummy_pack', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 攻击概率触发随机软糖的食用效果"));
            text.add(2, Text.aqua("▸ 一次触发只触发其中一种软糖的效果"));
            text.add(3, Text.aqua("▸ 触发冷却 2 秒"));
            text.add(4, Text.gold("▸ 幸运值 8 时概率最大（25%）"));
        }
    })
    // 兽性面具：从玩家当前药水效果显示闪避层数，不读取饰品NBT
    event.addAdvanced('rainbow:beast_mask', (item, advanced, text) => {
        let dodgeLevel = 0;
        try {
            if (Client.player != null) {
                let dodgeEffect = Client.player.getEffect("rainbow:beast_dodge");
                if (dodgeEffect != null) dodgeLevel = dodgeEffect.getAmplifier() + 1;
            }
        } catch (e) {
            console.log("[兽性面具提示] 读取闪避层数出错: " + e);
        }
        dodgeLevel = Math.max(0, Math.min(10, dodgeLevel));
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 击杀敌人治疗自己 4 点生命"));
            text.add(2, Text.aqua("▸ 每次受伤增加1层被动闪避"));
            text.add(3, Text.of(`▸ 当前闪避层数: §e${dodgeLevel}§r / 10`));
            text.add(4, Text.aqua("  每层提供1%闪避，最多叠加10层，持续10秒"));
            text.add(5, Text.aqua("  继续受伤会重置闪避效果持续时间"));
            text.add(6, Text.aqua("  触发极限闪避恢复4血量"));
        }
    })
    // 多心经
    // 机制：佩戴获得 +10% 冷却缩减；结算后单次伤害超过最大生命 10% 时限制伤害并冷却 20 秒。
    event.addAdvanced('rainbow:the_heart_sutra', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 佩戴后获得 +10% 冷却缩减"));
            text.add(2, Text.aqua("▸ 所有技能冷却时间缩短"));
            text.add(3, Text.aqua("  效果为乘算，可与其他减CD叠加"));
            text.add(4, Text.gold("▸ 护甲、保护等结算后，超过最大生命 10% 的单次伤害限制为 10%"));
            text.add(5, Text.gray("  触发后物品冷却 20 秒；冷却期间不限制伤害"));
        }
    })
    // 抽血袋
    event.addAdvanced('rainbow:blood_collection_bag', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 触发背刺时，恢复背刺伤害 50% 的血量"));
            text.add(2, Text.aqua("▸ 背刺需要佩戴暗杀短刀，并处于隐匿状态"));
            text.add(3, Text.gold("▸ 回血量基于背刺最终伤害（×1.2 后）"));
        }
    })
    // 暗杀短刀
    // 机制：佩戴后开启背刺（隐匿状态 + 目标背后攻击，伤害 ×1.2）
    event.addAdvanced('rainbow:assassination_dagger', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("▸ 佩戴后开启背刺机制"));
            text.add(2, Text.aqua("▸ 隐匿状态下从目标背后攻击，伤害 ×1.2"));
            text.add(3, Text.gold("▸ 判定范围：目标正背后 ±60° 水平锥形"));
            text.add(4, Text.gray("  与抽血袋联动：背刺恢复伤害 50% 的生命"));
        }
    })
    // 先祖之信
    // 机制：免疫一次致死伤害后进行判定
    event.addAdvanced('mysticartifacts:ancestors_letter', (item, advanced, text) => {
        text.add(1, Text.gray("先祖的低语仍在信纸间流转……"));
        text.add(2, Text.gray("正常：免疫一次致死伤害并进行判定——"));
        text.add(3, Text.gold("50%【美德】受伤-25%，致死时75%拒绝死亡并回满血，持续一个游戏日"));
        text.add(4, Text.darkRed("50%【折磨】受伤+15%，受伤时25%直接死亡，且无法取下"));
        text.add(5, Text.gray("死亡或睡觉后回归平静。"));
    })
    // 强盗围巾
    event.addAdvanced('rainbow:dismas_scarf', (item, advanced, text) => {
        text.add(1, Text.aqua("触发极限闪避时进行").append(Text.gold("反击")));
        text.add(2, Text.gold("反击").append(Text.aqua("：对攻击者造成 12点")).append(Text.white("真实伤害")));
        text.add(3, Text.aqua("触发被动闪避时进行").append(Text.gold("反击")));
        text.add(4, Text.gold("反击").append(Text.aqua("：对攻击者造成 6点")).append(Text.white("真实伤害")));
        text.add(5, Text.red("素材版权警告，需要验证版权问题"));
    })
    // 血魔心脏
    // 机制：佩戴于 charm 栏位时，玩家实际获得的治疗量会转化为等量范围伤害（startup_scripts/rainbow/blood_demon_heart/main.js）
    event.addAdvanced('rainbow:blood_demon_heart', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 佩戴于 charm 栏位"));
        text.add(2, Text.aqua("▸ 受到治疗时，对周围 5 格内的敌人造成等量伤害"));
        text.add(3, Text.gray("  按实际恢复的生命值计算"));
    })
    // 酒葫芦
    // 机制：佩戴于 charm 栏位时，成功饮用酒类（#brewinandchewin:fermented_drinks）后，
    // 按当前醉酒等级附加力量效果；触发后 1 秒内无法再饮用任何酒类（startup_scripts/rainbow/wine_gourd/main.js）
    event.addAdvanced('rainbow:wine_gourd', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 佩戴于 charm 栏位"));
        text.add(2, Text.aqua("▸ 饮用酒类后，获得等同于当前醉酒等级的 力量 效果，持续 5 秒"));
        text.add(3, Text.gray("  触发后 1 秒内无法再饮用任何酒类"));
    })
    // 亵渎十字架
    // 机制：佩戴者造成伤害后额外造成一次 1 点真实伤害（startup_scripts/ForgeEvents/handleUnholyCross.js）
    event.addAdvanced('rainbow:unholy_cross', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 造成伤害后额外造成 1 点真实伤害"));
        text.add(2, Text.gray("  独立伤害，无视护甲、抗性与保护附魔"));
    })
    // 新增法球饰品与圣主之血说明。
    event.addAdvanced('rainbow:holy_cross', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 造成伤害时分解为 35% 物理 + 35% 法术（合计 70%）"));
        text.add(2, Text.gray("  两段独立结算；物理受护甲影响，法术无视护甲"));
        text.add(3, Text.gray("  两段均可触发亵渎等伤害派生"));
    })
    event.addAdvanced('rainbow:holy_blood', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 周围 5 格内敌人陷入火焰易伤特殊状态"));
        text.add(2, Text.gray("  火焰抗性降低 25%，最低降至 0；兼容灵魂火喷火"));
        text.add(3, Text.gray("  特殊状态独立显示，无视目标药水免疫"));
    })
    // 古圣头骨
    // 机制：受到的所有伤害转为债务，每 0.5 秒以真实伤害结算剩余债务的 20%
    // （startup_scripts/ForgeEvents/handleAncientSkull.js，NBT AncientSkullDebt）
    event.addAdvanced('rainbow:ancient_skull', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 受到的所有伤害转化为等量债务"));
        text.add(2, Text.aqua("▸ 每 0.5 秒以真实伤害支付剩余债务的 20%"));
        text.add(3, Text.gray("  真实伤害无视护甲、抗性与保护附魔"));
        text.add(4, Text.gold("▸ 债务未清零时无法卸下"));
        text.add(5, Text.red("▸ 被强制卸下时立即结算全部债务"));
        let debt = 0;
        try {
            if (item.nbt != null) {
                debt = item.nbt.getFloat('AncientSkullDebt') || 0;
            }
        } catch (e) {
            console.log("[古圣头骨提示] 读取债务失败: " + e);
        }
        debt = Math.max(0, debt);
        let debtColor = debt > 0.01 ? "§c" : "§a";
        text.add(6, Text.of(`▸ 当前债务: ${debtColor}${debt.toFixed(1)}`));
    })
    // 恶魔羊皮纸：保留常驻暴击率，并提示暴击时触发的短时增幅。
    event.addAdvanced('rainbow:demon_parchment', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 暴击率 +20%"));
        text.add(2, Text.aqua("▸ 暴击时获得暴击率 +30%，持续 3 秒"));
    })
    // 石之羽：提示饰品栏暴击率加成与攻击触发的迅捷效果。
    event.addAdvanced('rainbow:stone_feather', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 佩戴于 charm 栏位：暴击率 +20%"));
        text.add(2, Text.aqua("▸ 攻击实体时获得迅捷 II，持续 3 秒"));
    })
    // 西西弗石：提示 charm 栏位治疗触发、恢复量与冷却限制。
    event.addAdvanced('rainbow:sisyphus_stone', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 佩戴于 charm 栏位"));
        text.add(2, Text.aqua("▸ 攻击实体时恢复 10 点生命值（5 颗心）"));
        text.add(3, Text.aqua("▸ 触发后冷却 10 秒，冷却期间无法卸下"));
    })
    // 撒旦圣歌
    // 机制：每 1% 暴击率增加 2% 暴击效果（暴击率×2），动态修饰符见 Registry_curios.js 的 updateSatanHymnCritDamage
    event.addAdvanced('rainbow:satan_hymn', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 每 1% 暴击率增加 2% 暴击效果"));
        let chance = 0;
        try {
            if (Client.player != null) {
                let chanceAttr = Client.player.getAttribute('attributeslib:crit_chance');
                if (chanceAttr != null) chance = chanceAttr.getValue();
            }
        } catch (e) {
            console.log("[撒旦圣歌提示] 读取暴击率出错: " + e);
        }
        let cappedChance = Math.max(0, Math.min(1, chance));
        let bonus = cappedChance * 2;
        text.add(2, Text.of(`▸ 当前暴击率 §e${(chance * 100).toFixed(1)}%§r → 暴击效果 §b+${(bonus * 100).toFixed(1)}%`));
    })
    // 薛定谔的猫：暴击效果随当前攻击速度变化，并限制最低为 0%。
    event.addAdvanced('rainbow:schrodinger', (item, advanced, text) => {
        text.add(1, Text.aqua('▸ 暴击效果 +10% + (4 - 攻击速度) × 10%'));
        text.add(2, Text.gray('▸ 最低 0%；攻速 4 时 +10%，攻速 2.4 时 +26%'));
    })
    // 护额
    // 机制：每 1% 移速加成增加 1% 被动闪避，正向最多 +50%，移速低于 100% 时同比例降低闪避；动态修饰符见 Registry_curios.js 的 updateForeheadGuardDodge
    event.addAdvanced('rainbow:forehead_guard', (item, advanced, text) => {
        text.add(1, Text.aqua("▸ 每 1% 移速加成增加 1% 被动闪避（最多 +50%）"));
        text.add(2, Text.gray("  移速低于 100% 时同比例降低闪避"));
        let speedRatio = 1;
        try {
            if (Client.player != null) {
                let speedAttr = Client.player.getAttribute('minecraft:generic.movement_speed');
                if (speedAttr != null) {
                    let baseSpeed = speedAttr.getBaseValue();
                    if (baseSpeed > 0) speedRatio = speedAttr.getValue() / baseSpeed;
                }
            }
        } catch (e) {
            console.log("[护额提示] 读取移速出错: " + e);
        }
        let dodgeBonus = (speedRatio - 1);
        if (dodgeBonus > 0.5) dodgeBonus = 0.5;
        let sign = dodgeBonus >= 0 ? "+" : "";
        text.add(3, Text.of(`▸ 当前移速 §e${(speedRatio * 100).toFixed(1)}%§r → 闪避 §b${sign}${(dodgeBonus * 100).toFixed(1)}%`));
    })
    // 忍具袋
    event.addAdvanced('rainbow:ninja_tools', (item, advanced, text) => {
        text.add(1, Text.aqua("投掷伤害 +2"));
    })
    // 要你命3000
    event.addAdvanced('rainbow:the_3000_ways_to_kill', (item, advanced, text) => {
        text.add(1, Text.aqua("爆炸伤害 +2"));
    })
    // 肩甲：说明翻滚/高速移动碰撞，以及骑马时的低速阈值、范围和伤害强化。
    event.addAdvanced('rainbow:pauldron', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("翻滚/高速移动时撞击周围敌人"));
            text.add(2, Text.aqua("骑马时速度阈值降低，碰撞范围扩大"));
            text.add(3, Text.aqua("骑马碰撞基础伤害 8 点；普通移动基础伤害 2 点"));
            text.add(4, Text.gray("不会伤害玩家、坐骑及相关友军"));
        }
    })
    // 通灵卷轴（功能见 server_scripts/curios_skill_system/Skillwheel.js registerSkill('rainbow:kuchiyosenojutsu')）
    event.addAdvanced('rainbow:kuchiyosenojutsu', (item, advanced, text) => {
        text.add(1, Text.gray("按[SHIFT]查看详细"));
        if (event.shift) {
            text.remove(1)
            text.add(1, Text.aqua("主动：召唤通灵卷轴悬浮面前 5 秒"));
            text.add(2, Text.aqua("自动从末影箱取出投掷物"));
            text.add(3, Text.aqua("朝施法方向持续发射(雪球/箭/投掷药水等)"));
            text.add(4, Text.gold("潜行：召唤偏转卷轴(偏转加速射来的抛射体)"));
        }
    })
    // 📻 炮兵电台：右键播报范围内火炮数量并播放电台音效；被信标球潜行右键绑定为齐射模式。
    // 炮击标定系统已注释停用（2026-11-25），物品不再注册，tooltip 一并停用。
    //event.addAdvanced('rainbow:artillery_radio', (item, advanced, text) => {
    //    text.add(1, Text.gray("右键：播报范围内已组装火炮数量（伴随无线电静电音效）"));
    //    text.add(2, Text.gray("被信标球潜行右键：绑定电台齐射模式"));
    //    text.add(3, Text.aqua("电台扫描范围：周围 16×1×16 内的 CBC 火炮底座"));
    //})
    // CBC 炮击标定器（信标球）：一对一底座绑定 / 炮兵电台齐射绑定 两种互斥模式。
    //event.addAdvanced('rainbow:cannon_targeter', (item, advanced, text) => {
    //    text.add(1, Text.gray("潜行右键 CBC 炮台底座：绑定（该炮单独开火）"));
    //    text.add(2, Text.gray("潜行右键炮兵电台：绑定（范围内火炮齐射）"));
    //    text.add(3, Text.gray("右键：投掷目标，目标停止后自动开火"));
    //    let nbt = item.getNbt();
    //    if (nbt != null && nbt.contains('cannonRadioBound')) {
    //        text.add(4, Text.gold("已绑定炮兵电台：").append(Text.yellow(
    //            '['
    //            + nbt.getInt('cannonRadioX') + ', '
    //            + nbt.getInt('cannonRadioY') + ', '
    //            + nbt.getInt('cannonRadioZ') + ']'
    //        )));
    //        text.add(5, Text.aqua("电台模式：投掷后电台范围内 16×1×16 的所有火炮集中齐射"));
    //    } else if (nbt != null && nbt.contains('cannonTargetDimension')) {
    //        text.add(4, Text.gold("已绑定：").append(Text.yellow(
    //            nbt.getString('cannonTargetMount') + ' ['
    //            + nbt.getInt('cannonTargetX') + ', '
    //            + nbt.getInt('cannonTargetY') + ', '
    //            + nbt.getInt('cannonTargetZ') + ']'
    //        )));
    //        text.add(5, Text.gray("维度：" + nbt.getString('cannonTargetDimension')));
    //    } else {
    //        text.add(4, Text.red("尚未绑定"));
    //    }
    //})
})

// ==========================================
// 💎 圣遗物镶嵌提示
// ==========================================
// 配置与随机结果都来自 startup_scripts/wooden_sword_inlay（global.WOODEN_SWORD_INLAY_CONFIG + 圣遗物 NBT），
// 因此改配置、觉醒元素或套装数值后提示会自动跟随。
// 单条镶嵌数值的展示文本：百分比属性 ×100 后加 %，平坦属性保留两位小数并去掉多余的 0
function formatInlayValue(def, amount) {
    try {
        if (def != null && def.percent) {
            return (Math.round(amount * 10000) / 100) + '%';
        }
        return String(Math.round(amount * 100) / 100);
    } catch (e) {
        console.log('[圣遗物词条] 数值格式化失败：' + e);
        return String(amount);
    }
}

// 圣遗物展示其自身 NBT 中的镶嵌记录
function addInlayTooltip(item, text, cfg) {
    let nbt = item.getNbt();
    let count = 0;
    if (nbt != null && nbt.contains(cfg.nbt.count)) count = nbt.getInt(cfg.nbt.count);

    if (count <= 0) {
        text.add(1, Text.gold('[镶嵌] 未镶嵌'));
        text.add(2, Text.gray(`在铁砧中与 ${cfg.materialId} 镶嵌，最多 ${cfg.maxSockets} 次`));
        text.add(3, Text.gray('每次镶嵌随机获得一条属性加成'));
        return;
    }

    let line = 1;
    text.add(line++, Text.gold(`[镶嵌] ${count} / ${cfg.maxSockets}`));
    for (let i = 0; i < count; i++) {
        let attrKey = cfg.nbt.prefix + i + 'Attr';
        // 待鉴定槽位（数据未同步完成）只占位显示
        if (nbt == null || !nbt.contains(attrKey)) {
            text.add(line++, Text.gray(' ▸ 待鉴定'));
            continue;
        }
        let attrId = nbt.getString(attrKey);
        let amount = nbt.getDouble(cfg.nbt.prefix + i + 'Val');
        let def = cfg.attributes[attrId];
        let name = (def != null && def.name != null) ? def.name : attrId;
        let valueText = (def != null) ? formatInlayValue(def, amount) : String(amount);
        text.add(line++, Text.aqua(` ▸ ${name} +${valueText}`));
    }
    if (count < cfg.maxSockets) {
        text.add(line++, Text.gray(`还可在铁砧中镶嵌 ${cfg.maxSockets - count} 次（材料：${cfg.materialId}）`));
        text.add(line++, Text.gray('第 5 次镶嵌后由五条词条确定觉醒元素'));
    } else {
        // 旧满镶嵌圣遗物没有元素 NBT 时，由共享算法按五条词条补算。
        let element = global.getRelicAwakeningElement(nbt);
        let def = element != null ? cfg.elements[element] : null;
        if (def != null) {
            let bonus = formatInlayValue(def, def.amount);
            text.add(line++, Text.gold(`[元素觉醒] ${def.name}`));
            text.add(line++, Text.aqua(`同元素 4 件：${def.attributeName} +${bonus}`));
            text.add(line++, Text.aqua(`同元素 5 件：再加 ${bonus}（合计双倍）`));
        }
    }
}

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    // 圣遗物提示保留镶嵌状态；木剑不再接入本系统
    event.addAdvanced('rainbow:relic', (item, advanced, text) => {
        try {
            let cfg = global.WOODEN_SWORD_INLAY_CONFIG;
            if (cfg == null) return;
            addInlayTooltip(item, text, cfg);
        } catch (e) {
            console.log('[圣遗物词条] 工具提示渲染失败：' + e);
        }
    });
})
// 巨龙讨伐委托书：从傻子村民处接取，显示本次 Boss 名称，右键定位并在 16 格内触发 GatewaysJS 传送门。
ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    event.addAdvanced('rainbow:bounty_contract', (item, advanced, text) => {
        try {
            let nbt = item.nbt;
            if (nbt == null || !nbt.contains('RainbowBounty')) {
                text.add('§7与傻子村民交互领取巨龙讨伐悬赏');
                return;
            }
            let bounty = nbt.getCompound('RainbowBounty');
            text.add(1, '§6悬赏：§f' + bounty.getString('name'));
            text.add(2, '§7主手右键查看目标坐标');
            text.add(3, '§7进入目标 16 格内再右键召唤传送门');
        } catch (error) {
            console.log('[悬赏] 委托书提示读取失败: ' + error);
        }
    });
});

// ☢ 纳垢之剑：说明纳垢赐福叠层、时长继承与动态上限。
ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    event.addAdvanced('rainbow:uranium_sword', (item, advanced, text) => {
        text.add(Text.darkGreen('命中附着纳垢赐福：单次 10 秒，层数 +1'))
        text.add(Text.green('已有纳垢赐福：继承 30% 剩余时间'))
        text.add(Text.green('每 10 秒造成等同于当前层数的辐射伤害'))
        text.add(Text.gray('基础上限 10 层；每个负面药水效果 +1 层上限'))
        text.add(Text.gray('超过上限的层数会立即结算为伤害'))
    })
})

// 🎣 钓鱼饰品：静态说明 + 实时进度 + 当前属性总值。
// 静态部分对应 A/B/C/D 四类；动态部分读取 global.fishingCuriosClientState
// （由 client_scripts/fishing_curios/main.js 接收服务端同步），以及玩家当前属性总值。
function fishingCuriosState() {
    if (global.fishingCuriosClientState == null) {
        global.fishingCuriosClientState = {
            tideCharge: 0,
            combo: 0,
            magnet: 0,
            bait: 0,
            known: 0,
            precision: false
        }
    }
    return global.fishingCuriosClientState
}

const FISHING_CURIOS_TOOLTIPS = {
    'rainbow:cork_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7Stardew 小游戏钓鱼条 +6',
            '§8让判定条更宽，更容易把鱼保持在范围内'
        ]
    },
    'rainbow:trap_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7Stardew 鱼线强度 +0.15',
            '§8鱼挣脱速度更慢，适合高机动鱼'
        ]
    },
    'rainbow:treasure_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7Stardew 宝箱概率 +4%',
            '§8与宝藏浮标、连击护符叠加'
        ]
    },
    'rainbow:golden_hook_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7Stardew 金宝箱概率 +1.5%',
            '§8金宝箱奖励独立于普通宝箱'
        ]
    },
    'rainbow:angler_medal': {
        slot: '饰品 · charm',
        lines: [
            '§7Stardew 钓鱼经验 +25%',
            '§8按小游戏结算的经验倍率生效'
        ]
    },
    'rainbow:patience_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7鱼停留时间 +10 tick',
            '§7上钩移动速度 -8%',
            '§8适合手稳、想慢慢收线的玩家'
        ]
    },
    'rainbow:precision_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7小游戏准确率 ≥ 90% 时额外 2 个绿宝石',
            '§8奖励操作，不奖励纯数值'
        ],
        dynamic: () => '§8当前精准奖励：'
            + (fishingCuriosState().precision ? '§a已就绪' : '§7未触发')
    },
    'rainbow:combo_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7连续成功提升宝箱/金宝箱概率',
            '§7每层 +1% 宝箱、+0.5% 金宝箱，最多 5 层',
            '§8失败立即清零'
        ],
        dynamic: () => '§8当前连击：§e' + fishingCuriosState().combo + '§8/5'
    },
    'rainbow:legendary_hunter_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7传说鱼上钩时钓鱼条 +8、速度 -15%',
            '§7成功捕获额外 1 个钻石',
            '§8只对 Stardew 传说鱼生效'
        ]
    },
    'rainbow:chest_magnet_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7每 20 次成功钓鱼强制一次宝箱',
            '§8计数在成功结算时推进'
        ],
        dynamic: () => '§8宝箱进度：§e' + fishingCuriosState().magnet + '§8/20'
    },
    'rainbow:sonar_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7小游戏开始时在聊天栏提示上钩鱼名',
            '§8不改变鱼的行为，只提供信息'
        ]
    },
    'rainbow:tide_heart': {
        slot: '饰品 · charm',
        lines: [
            '§7按 Tide 鱼类稀有度积攒潮汐值',
            '§7普通 1 / 罕见 2 / 稀有 3 / 极稀有 5 / 传说 10',
            '§7满 20 点后下一次 Tide 捕获额外一钓',
            '§8只对 Tide 钓竿生效'
        ],
        dynamic: () => '§8潮汐值：§b' + fishingCuriosState().tideCharge + '§8/20'
    },
    'rainbow:lunar_pendant': {
        slot: '饰品 · charm',
        lines: [
            '§7满月/新月 12% 额外一钓',
            '§7其他月相 3% 额外一钓',
            '§8读取 Tide 钓鱼上下文的月相'
        ]
    },
    'rainbow:magma_pendant': {
        slot: '饰品 · charm',
        lines: [
            '§7熔岩钓鱼时 15% 额外一钓',
            '§8同时兼容玩家身处熔岩的兜底判定'
        ]
    },
    'rainbow:abyss_compass': {
        slot: '饰品 · charm',
        lines: [
            '§7虚空水域或末地 12% 额外一钓',
            '§8读取 Tide 水域类型与维度'
        ]
    },
    'rainbow:storm_bell': {
        slot: '饰品 · charm',
        lines: [
            '§7雨天 8% 额外一钓',
            '§7雷暴 15% 额外一钓',
            '§8按玩家所在维度天气判定'
        ]
    },
    'rainbow:bait_pouch': {
        slot: '饰品 · charm',
        lines: [
            '§7每 5 次 Tide 捕获返还 1 个随机鱼饵',
            '§8鱼饵池：普通/幸运/磁力/深渊/炽热'
        ],
        dynamic: () => '§8返饵进度：§a' + fishingCuriosState().bait + '§8/5'
    },
    'rainbow:journal_scholar': {
        slot: '饰品 · charm',
        lines: [
            '§7首次记录某条 Tide 鱼时获得 1 绿宝石 +3 经验',
            '§8按玩家自己的已见鱼列表判定',
            '§8不依赖 Tide 图鉴写入时机'
        ],
        dynamic: () => '§8已记录鱼种：§e' + fishingCuriosState().known
    },
    'rainbow:release_charm': {
        slot: '饰品 · charm',
        lines: [
            '§7潜行 + 右键 Tide 鱼可放生',
            '§7无护符 3 经验；佩戴护符 8 经验',
            '§7佩戴时 25% 返还 1 个鱼饵'
        ]
    }
}

// Tide 原生信息工具：D 类，戴上后由 Tide 自己渲染 HUD；这里补说明与当前值。
const FISHING_INFO_TOOL_TOOLTIPS = {
    'tide:pocket_watch': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示精确时间',
            '§8戴上后由 Tide 信息 HUD 渲染'
        ]
    },
    'tide:lunar_calendar': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示当前月相',
            '§8与月相坠饰的额外一钓判定同源'
        ]
    },
    'tide:depth_meter': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示海平面以下深度',
            '§8钓鱼深度条件与深水鱼判断参考'
        ]
    },
    'tide:climate_gauge': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示群系温度',
            '§8不受天气与季节变化影响'
        ]
    },
    'tide:weather_radio': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示即将到来的天气',
            '§8与风暴铃的雨天/雷暴判定配合'
        ]
    },
    'tide:fish_finder': {
        slot: '饰品 · charm（Tide 原生信息工具）',
        lines: [
            '§7显示钓鱼相关信息',
            '§8与声呐护符的信息提示互补'
        ]
    }
}

// Stardew 属性护符：除了静态说明，再显示玩家当前总值，便于判断是否已生效。
const FISHING_ATTRIBUTE_TOOLTIPS = {
    'rainbow:cork_charm': 'stardew_fishing:bar_size',
    'rainbow:trap_charm': 'stardew_fishing:line_strength',
    'rainbow:treasure_charm': 'stardew_fishing:treasure_chance_bonus',
    'rainbow:golden_hook_charm': 'stardew_fishing:golden_chest_bonus',
    'rainbow:angler_medal': 'stardew_fishing:exp_multiplier'
}

function fishingCuriosAddTooltip(event, itemId, definition) {
    event.addAdvanced(itemId, (item, advanced, text) => {
        try {
            text.add('§8' + definition.slot)
            for (let i = 0; i < definition.lines.length; i++) {
                text.add(definition.lines[i])
            }
            if (definition.dynamic != null) {
                text.add(definition.dynamic())
            }
            let attributeId = FISHING_ATTRIBUTE_TOOLTIPS[itemId]
            if (attributeId != null) {
                let player = Client.player
                if (player != null) {
                    try {
                        let attribute = ForgeRegistries.ATTRIBUTES.getValue(
                            new ResourceLocation(attributeId))
                        if (attribute != null) {
                            text.add('§8当前总值：§b'
                                + player.getAttributeValue(attribute).toFixed(2))
                        }
                    } catch (attributeError) {
                        console.log('[钓鱼饰品] 读取属性总值失败 ' + attributeId + ': '
                            + attributeError)
                    }
                }
            }
        } catch (error) {
            console.log('[钓鱼饰品] tooltip 渲染失败 ' + itemId + ': ' + error)
        }
    })
}

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    for (let itemId in FISHING_CURIOS_TOOLTIPS) {
        fishingCuriosAddTooltip(event, itemId, FISHING_CURIOS_TOOLTIPS[itemId])
    }
    for (let itemId in FISHING_INFO_TOOL_TOOLTIPS) {
        fishingCuriosAddTooltip(event, itemId, FISHING_INFO_TOOL_TOOLTIPS[itemId])
    }
})

// Iron's Artifice 枪械 Curios：静态展示属性收益与代价，实际效果由装备属性修饰器提供。
const IRONS_ARTIFICE_CURIO_TOOLTIPS = {
    'rainbow:steady_stock': [
        ['aqua', '后坐力降低 20%'],
        ['aqua', '腾空射击惩罚降低 20%'],
        ['red', '装填速度降低 10%']
    ],
    'rainbow:quick_reload_belt': [
        ['aqua', '装填速度提高 25%']
    ],
    'rainbow:ballistic_calibration_scope': [
        ['aqua', '子弹速度提高 10%'],
        ['aqua', '子弹下坠降低 20%'],
        ['aqua', '子弹速度保持提高 1%'],
        ['red', '装填速度降低 10%']
    ],
    'rainbow:ammo_recovery_box': [
        ['aqua', '消耗弹药的概率降低 25%'],
        ['red', '装填速度降低 10%']
    ],
    'rainbow:heavy_bullet': [
        ['aqua', '子弹伤害提高 15%'],
        ['aqua', '子弹击退 +1'],
        ['red', '射速降低 10%'],
        ['red', '子弹速度降低 5%']
    ],
    'rainbow:spread_ring': [
        ['aqua', '每次射击额外发射 1 枚弹丸'],
        ['red', '射速降低 15%']
    ],
    'rainbow:armor_piercing_spike': [
        ['aqua', '穿透目标 +1'],
        ['red', '子弹伤害降低 10%']
    ],
    'rainbow:ricochet_charm': [
        ['aqua', '弹射次数 +1'],
        ['red', '子弹伤害降低 10%']
    ],
    'rainbow:hunter_charm': [
        ['aqua', '追踪强度 +0.2'],
        ['red', '子弹伤害降低 15%']
    ],
    'rainbow:mag_rail_coil': [
        ['aqua', '子弹速度提高 20%'],
        ['aqua', '子弹下坠降低 20%'],
        ['red', '射速降低 15%']
    ],
    'rainbow:full_auto_trigger': [
        ['aqua', '所有枪械强制切换为全自动'],
        ['red', '射速降低 10%']
    ],
    'rainbow:breach_core': [
        ['aqua', '子弹可以破坏方块'],
        ['aqua', '子弹对地形伤害提高 50%'],
        ['gold', '会改变地形，请谨慎佩戴']
    ],
    'rainbow:automatic_bullet_box': [
        ['aqua', '每 2 秒检查一次，为物品栏中一把枪械装弹'],
        ['aqua', '在 Iron 枪械槽位间切换后，切换到的枪械需至少开火一次'],
        ['aqua', '开火验证成功后计入切槽计数，每 2 层使每 2 秒装弹数 +1（最高 6 发）'],
        ['aqua', '计数随时间衰减，再次切槽会覆盖未验证的轮换'],
        ['gold', '拾取弹药会自动存入盒中，最多储存 256 发'],
        ['gold', '手持缺弹枪械时会自动从盒中取弹供手动换弹']
    ]
}

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    for (let itemId in IRONS_ARTIFICE_CURIO_TOOLTIPS) {
        let lines = IRONS_ARTIFICE_CURIO_TOOLTIPS[itemId]
        event.addAdvanced(itemId, (item, advanced, text) => {
            text.add(1, Text.gray('装备时生效'))
            for (let index = 0; index < lines.length; index++) {
                let line = lines[index]
                if (line[0] === 'aqua') {
                    text.add(2 + index, Text.aqua(line[1]))
                } else if (line[0] === 'red') {
                    text.add(2 + index, Text.red(line[1]))
                } else {
                    text.add(2 + index, Text.gold(line[1]))
                }
            }
        })
    }
})

// 自动装弹盒：动态显示原生弹药盒格式中的当前储量。
ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    event.addAdvanced('rainbow:automatic_bullet_box', (item, advanced, text) => {
        let stored = 0
        try {
            if (BulletContainerContents != null) {
                let contents = BulletContainerContents.get(item)
                if (contents != null) stored = contents.count()
            }
        } catch (error) {
            console.log('[自动装弹盒] 读取 tooltip 弹药数量失败: ' + error)
        }
        text.add(Text.gold('已储存弹药：' + stored + ' / 256'))
    })
})

// 切槽主题 Curios：仅代码注册，无贴图；工具提示在此统一声明。
const SLOT_SWAP_CURIO_TOOLTIPS = {
    'rainbow:blade_swap_pendant': [
        ['aqua', '在近战武器之间切换后，下一次近战命中伤害 +30%'],
        ['gold', '需切换为不同近战武器；冷却 2 秒，5 秒内有效']
    ],
    'rainbow:gun_blade_link_badge': [
        ['aqua', '近战切枪后下一次开枪返还 1 发弹药并获得迅捷 I'],
        ['aqua', '枪切近战后下一次近战命中伤害 +25%'],
        ['gold', '两方向共用冷却 3 秒，5 秒内有效']
    ],
    'rainbow:rhythm_switch_watch': [
        ['aqua', '3 秒内连续切槽叠加节拍，最高 5 层'],
        ['aqua', '获得迅捷与急迫，每 2 层 +1 级（最高 III）']
    ],
    'rainbow:high_low_step_music_box': [
        ['aqua', '在低槽 0–2 与高槽 6–8 之间往返切换叠加舞步，最高 4 层'],
        ['aqua', '获得跳跃提升与迅捷 I'],
        ['gold', '4 秒未续切或切入其他槽位会重置舞步']
    ],
    'rainbow:odd_even_beat_hourglass': [
        ['aqua', '在奇偶栏位之间交替切换叠加节拍，最高 4 层'],
        ['aqua', '2 层起获得力量 I，4 层为力量 II'],
        ['gold', '切错奇偶或超过 3 秒会重置节拍']
    ],
    'rainbow:empty_hand_dice': [
        ['aqua', '切到空栏获得 2 秒隐身与迅捷'],
        ['aqua', '空栏切回近战武器后下一次近战命中伤害 +35%'],
        ['gold', '两方向共用冷却 6 秒']
    ],
    'rainbow:tool_rotation_artisan_button': [
        ['aqua', '在不同镐/斧/锹/锄之间切换后获得 5 秒急迫 I'],
        ['gold', '冷却 3 秒']
    ],
    'rainbow:consumable_rotation_vial_pendant': [
        ['aqua', '从食物或药水切到武器后获得 3 秒生命恢复 I 与迅捷 I'],
        ['gold', '冷却 6 秒']
    ],
    'rainbow:weapon_collector_display_case': [
        ['aqua', '15 秒内切换并收藏 5 种不同武器后获得 10 秒力量 I 与迅捷 I'],
        ['gold', '冷却 30 秒']
    ],
    'rainbow:swap_reload_trigger_latch': [
        ['aqua', '切换到未满的 Iron 枪械时立即装填最多 2 发弹药'],
        ['gold', '消耗背包或原生弹药盒弹药；冷却 3 秒']
    ]
}

ItemEvents.tooltip(event => {
    if (typeof global !== 'undefined' && global.RainbowAccessoryTooltip != null) event = global.RainbowAccessoryTooltip.wrapLegacyEvent(event)
    for (let itemId in SLOT_SWAP_CURIO_TOOLTIPS) {
        let lines = SLOT_SWAP_CURIO_TOOLTIPS[itemId]
        event.addAdvanced(itemId, (item, advanced, text) => {
            text.add(1, Text.gray('装备时生效'))
            for (let index = 0; index < lines.length; index++) {
                let line = lines[index]
                if (line[0] === 'aqua') {
                    text.add(2 + index, Text.aqua(line[1]))
                } else if (line[0] === 'red') {
                    text.add(2 + index, Text.red(line[1]))
                } else if (line[0] === 'gray') {
                    text.add(2 + index, Text.gray(line[1]))
                } else {
                    text.add(2 + index, Text.gold(line[1]))
                }
            }
        })
    }
})
