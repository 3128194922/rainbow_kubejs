# Rainbow Power KubeJS 脚本系统

基于 Minecraft 1.20.1 Forge 的大型 RPG 整合包 KubeJS 脚本系统。

---

## 快速索引

### 项目入口

| 内容 | 入口/位置 | 加载方式 |
|------|----------|----------|
| 启动脚本 | [`startup_scripts/`](startup_scripts/) | 重启游戏 |
| 服务端脚本 | [`server_scripts/`](server_scripts/) | `/reload` |
| 客户端脚本 | [`client_scripts/`](client_scripts/) | `F3 + T` |
| 数据包与资源 | [`data/`](data/)、[`assets/`](assets/) | `/reload` 或资源包重载 |
| Java 类与全局常量 | [`startup_scripts/CONST.js`](startup_scripts/CONST.js)、[`server_scripts/CONST.js`](server_scripts/CONST.js)、[`client_scripts/CONST.js`](client_scripts/CONST.js) | 按脚本生命周期加载 |
| ProbeJS 类型参考 | [`probe/generated/`](probe/generated/) | 由当前实例生成 |
| 功能设计文档 | [`docs/superpowers/`](docs/superpowers/) | 设计 spec + 实现 plan 成对维护 |
| 模型源文件 | [`model_sources/`](model_sources/) | Blockbench 工程，导出至 assets |
| 契约测试 | [`tools/tests/`](tools/tests/) | PowerShell 源码断言 |

### 按需求查找

- 新增/修改物品、方块、实体、附魔：先看 [`startup_scripts/Registry/`](startup_scripts/Registry/)，再查对应的 tooltip、配方和事件文件。
- 修改伤害、闪避、盾反、攻击效果：查 [`startup_scripts/ForgeEvents/`](startup_scripts/ForgeEvents/) 与 [`startup_scripts/shield_parry/`](startup_scripts/shield_parry/)。
- 新增或修改饰品提示请遵循[饰品提示规范](#饰品提示规范)。
- 修改饰品技能：查 [`server_scripts/curios_skill_system/Skillwheel.js`](server_scripts/curios_skill_system/Skillwheel.js) 和 [`client_scripts/tooltips.js`](client_scripts/tooltips.js)。
- 修改配方、战利品、标签：分别查 [`server_scripts/Recipes.js`](server_scripts/Recipes.js)、[`server_scripts/Loot.js`](server_scripts/Loot.js)、[`server_scripts/Tag.js`](server_scripts/Tag.js)。
- 查找全局工具函数（冷却反射、翻滚、冻结、Curios 读取等）：见 [全局工具库](#全局工具库)。
- 修改界面、按键、渲染、提示：查 [`client_scripts/`](client_scripts/) 下对应功能目录。
- 修改登录/注册/密码/观察者锁定：查 [`server_scripts/login_system/`](server_scripts/login_system/)（账户数据由 sqlitejs 存入 SQLite）。

### 本地验证

```text
pwsh tools/tests/<名称>_contract_test.ps1       # PowerShell 源码契约测试（当前 9 个，见「开发辅助与测试」）
node --test "tests/*.test.cjs"                  # 事件替身逻辑测试（当前 20 个 .test.cjs）
/kubejs errors                                  # 游戏内查看 KubeJS 错误
```

> KubeJS、Forge 和附属版本以当前实例为准：Minecraft 1.20.1、Forge 47.4.20、KubeJS 2001.6.5、Rhino 2001.2.3。

## 目录

- [自定义物品](#自定义物品)
  - [武器](#武器)
  - [饰品 (Curios)](#饰品-curios)
  - [食物](#食物)
  - [材料与工具](#材料与工具)
  - [逻辑数字](#逻辑数字)
- [自定义方块](#自定义方块)
- [自定义实体](#自定义实体)
- [自定义附魔](#自定义附魔)
- [自定义效果/药水](#自定义效果药水)
- [自定义属性](#自定义属性)
- [自定义流体](#自定义流体)
- [核心系统](#核心系统)
  - [盾反系统](#盾反系统)
  - [饰品技能轮盘系统](#饰品技能轮盘系统)
  - [绝地潜兵 (Helldivers) 系统](#绝地潜兵-helldivers-系统)
  - [迷你Boss系统](#迷你boss系统)
  - [血月事件（MoonJS）](#血月事件moonjs)
  - [炮击标定系统 (CBC)（已注释停用）](#炮击标定系统-cbc已注释停用)
  - [先驱者动力剑（已注释停用）](#先驱者动力剑已注释停用)
  - [圣遗物镶嵌与元素觉醒](#圣遗物镶嵌与元素觉醒-wooden_sword_inlay)
  - [基因系统（已注释停用）](#基因系统已注释停用)
  - [宠物/佣兵驯服系统](#宠物佣兵驯服系统)
  - [共生徽章系统](#共生徽章系统)
  - [面具系统](#面具系统)
  - [后室 (Backrooms) 系统](#后室-backrooms-系统)
  - [副本/悬赏实例系统](#副本悬赏实例系统)
  - [蜂群系统](#蜂群系统)
  - [温度系统](#温度系统)
  - [潮湿系统](#潮湿系统)
  - [弓箭系统](#弓箭系统)
  - [潜行系统 (StealthAPI)](#潜行系统-stealthapi)
  - [伤害系统](#伤害系统)
  - [怪物化系统](#怪物化系统)
  - [量子密钥与曼德尔砖](#量子密钥与曼德尔砖)
  - [民主防具](#民主防具)
  - [原版效果替换 (effectification)](#原版效果替换-effectification)
  - [伤害指示器系统](#伤害指示器系统)
  - [Cataclysm Boss 强化](#cataclysm-boss-强化)
  - [心理卷轴](#心理卷轴)
  - [小宇宙物品](#小宇宙物品)
  - [Dyeing 特效管理](#dyeing-特效管理)
  - [版本检查系统](#版本检查系统)
  - [信标光束能量注入系统](#信标光束能量注入系统)
  - [套装效果系统](#套装效果系统)
  - [Player 动画系统 (PlayerAnimator)](#player-动画系统-playeranimator)
  - [登录系统 (SQLiteJS)](#登录系统-sqlitejs)
- [饰品图鉴](#饰品图鉴)
- [Curios 自定义渲染](#curios-自定义渲染)
- [盔甲纹饰祝福系统 (圣经)](#盔甲纹饰祝福系统-圣经)
- [Docker 通用型系统](#docker-通用型系统)
- [网关波次挑战](#网关波次挑战)
- [悬赏车队系统](#悬赏车队系统)
- [许愿喷泉配方](#许愿喷泉配方)
- [灵魂火系统](#灵魂火系统)
- [成就系统](#成就系统)
- [命令系统](#命令系统)
- [UI 修改](#ui-修改)
- [战利品修改](#战利品修改)
- [配方修改](#配方修改)
- [标签系统](#标签系统)
- [声音系统](#声音系统)
- [全局常量](#全局常量)
- [全局工具库](#全局工具库)
- [方块交互机制](#方块交互机制)
- [杂项机制](#杂项机制)
- [开发辅助与测试](#开发辅助与测试)

---

## 自定义物品

> 物品注册入口：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)

### 武器

| 物品ID | 类型 | 说明 | 实现位置 |
|--------|------|------|----------|
| ~~`rainbow:biome_of_sword`~~ | 剑 | 群系之刃，右键收集当前群系力量，已收集群系越多越强（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_item.js#L121](startup_scripts/Registry/Registry_item.js#L121) |
| `rainbow:duel` | 剑 | 决斗细剑（2D 手持贴图模型），主手 `attributeslib:dodge_chance` +20%；按目标 UUID 记录连击，连续攻击同一生物伤害 ×1.5；被动闪避恢复 4 点生命值，极限闪避获得力量 I 3 秒 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，连击增伤：[startup_scripts/ForgeEvents/handleWeaponEffects.js](startup_scripts/ForgeEvents/handleWeaponEffects.js)、[startup_scripts/rainbow/duel/main.js](startup_scripts/rainbow/duel/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| ~~`rainbow:eldritch_pan`~~ | 锅(头部) | 饕餮之锅，**已迁移至 MysticArtifacts（`mysticartifacts:eldritch_pan`）**；旧 KubeJS 注册、右键、属性、tooltip 与 Curios 渲染均已注释，模型/贴图已移入 mod。原效果：攻速极慢但伤害高，右键收集副手食物记录食用种类 | [MyMods/MysticArtifacts](../../../MyMods/MysticArtifacts) |
| ~~`rainbow:power_sword`~~ | 剑 | 先驱者动力剑（**整项代码已注释停用，资源保留**；原效果为 GeckoLib `anim_sword` 渲染 + 三段动画，右键开启 10 秒分解立场，攻击消耗持续时间，收场 40 秒冷却） | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/power_sword/main.js](server_scripts/power_sword/main.js) |
| ~~`rainbow:terasword`~~ | 剑 | 泰拉刃，消耗能量发射 TNT 弹射物（**注册已注释**，ItemProperties 模型与攻击逻辑残留，无效引用） | 注册：[startup_scripts/Registry/Registry_item.js#L192](startup_scripts/Registry/Registry_item.js#L192) |
| `rainbow:slime_rod` | 剑 | 黏液棒，右键生成粘液块平台，潜行右键生成救生罩，左键脱下实体装备 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，实体事件：[server_scripts/EntityEvents.js#L12-L25](server_scripts/EntityEvents.js#L12-L25) |
| `rainbow:frostium_pickaxe` | 镐 | 霜冻金属镐，耐久 1500，加速挖掘 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L258-L261](server_scripts/Recipes.js#L258-L261) |

### 饰品 (Curios)

所有饰品均装备在 `curios:charm` 槽位，除非另有说明。

| 物品ID | 说明 | 实现位置 |
|--------|------|----------|
| `rainbow:clawofhorus` | 荷鲁斯之爪（手套槽），被生物盯上时提供暴击率/暴击伤害加成 | 注册：[startup_scripts/Registry/Registry_curios.js#L2133](startup_scripts/Registry/Registry_curios.js#L2133) |
| `rainbow:berserk_emblem` | 血战沙场之证，根据损失血量增加属性，联动暴食之符 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L128-L131](client_scripts/tooltips.js#L128-L131) |
| `rainbow:gluttony_charm` | 暴食之符，根据损失饥饿值提供加成，免疫饥饿伤害 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L211-L219](client_scripts/tooltips.js#L211-L219) |
| `rainbow:cruncher_charm` | 贪咀护符，消耗饥饿值自动恢复生命值（饥饿值低于 6 时停止） | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L297-L299](client_scripts/tooltips.js#L297-L299) |
| `rainbow:big_stomach` | 大胃袋，每2个游戏日想吃一种食物：吃下指定食物后生效（食用/饮用速度+50%、饱食度满仍可进食、击退抗性随连击递增），未完成则全部失效且连击清零；任务源数据在玩家 persistentData，多个大胃袋共享同一任务，卸下饰品周期也照常轮换；`PlayerTick.js` 顶部 `BIG_STOMACH_BLACKLIST` 数组可配置想吃食物黑名单（随机命中时自动重选，预置腐肉/蜘蛛眼/毒马铃薯/河豚） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，任务轮询：[server_scripts/big_stomach/PlayerTick.js](server_scripts/big_stomach/PlayerTick.js)，任务完成检测：[server_scripts/big_stomach/ItemEvents.js](server_scripts/big_stomach/ItemEvents.js)，tooltip：[client_scripts/tooltips.js#L170-L235](client_scripts/tooltips.js#L170-L235) |
| `rainbow:hero_charm` | 英雄勋章，攻击伤害 +10%，主手持物时按攻速追加穿透或伤害 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L166-L168](client_scripts/tooltips.js#L166-L168) |
| `rainbow:lucky_charm` | 幸运符文，获得幸运 III 效果，时运 +3 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:mining_charm` | 猎宝者护符，时运 +3，触手距离 +2.15，挖掘速度 +10%；每 5 秒以 Dyeing 世界坐标矩形油漆标记附近 Lootr 箱子，透墙常亮，6 秒未刷新时由 Dyeing 自带计时器移除 | 注册与探测：[startup_scripts/mining_charm/main.js](startup_scripts/mining_charm/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:monster_charm` | 怪物猎人勋章，每 10 秒获得吸收，按键召唤 EasyNPC 佣兵（复制玩家皮肤） | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L157-L213](server_scripts/curios_skill_system/Skillwheel.js#L157-L213)，tooltip：[client_scripts/tooltips.js#L228-L236](client_scripts/tooltips.js#L228-L236) |
| `rainbow:daawnlight_spirit_origin` | 曙旼始灵，每 10 秒标记周围敌对生物，被标记生物受远程伤害翻倍 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L156-L158](client_scripts/tooltips.js#L156-L158) |
| `rainbow:despair_insignia` | 极限证章，幸运 -25、抢夺 +1、时运 +1、经验获取 +400%，护甲和护甲韧性 -50%，造成伤害 -50% | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，伤害：[startup_scripts/ForgeEvents/handleDespairInsigniaDeath.js](startup_scripts/ForgeEvents/handleDespairInsigniaDeath.js) |
| `rainbow:reload_core` | 装填核心，充能后使用取消霰弹枪冷却 10 秒 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L397-L406](server_scripts/curios_skill_system/Skillwheel.js#L397-L406)，tooltip：[client_scripts/tooltips.js#L268-L270](client_scripts/tooltips.js#L268-L270) |
| `rainbow:short_core` | 小滴答（连射核心），轮盘消耗 100 点能量，提升手摇弩射速并增加 10% 箭矢伤害，持续 10 秒 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L409-L418](server_scripts/curios_skill_system/Skillwheel.js#L409-L418)，tooltip：[client_scripts/tooltips.js#L275-L279](client_scripts/tooltips.js#L275-L279) |
| `rainbow:lyre` | 天琴座（子菜单技能），4 种技能：鼓舞/战曲/小奏/终曲 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L551-L592](server_scripts/curios_skill_system/Skillwheel.js#L551-L592) |
| `rainbow:eye_of_satori` | 觉之瞳，读心标记怪物，增强友军，开关式激活 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L500-L509](server_scripts/curios_skill_system/Skillwheel.js#L500-L509)，tooltip：[client_scripts/tooltips.js#L300-L302](client_scripts/tooltips.js#L300-L302) |
| `rainbow:lilith_hug` | 莉莉丝之拥，变为吸血鬼 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L293-L296](client_scripts/tooltips.js#L293-L296) |
| ~~`rainbow:sculk_affinity`~~ | 幽匿护符（**注册、标签、监守者免仇恨逻辑、tooltip 均已注释停用**）：原效果为站在幽匿方块上 +20% 移动速度、每秒恢复 10 点生命值、监守者不会攻击你 | 注册：[startup_scripts/Registry/Registry_curios.js#L925-L968](startup_scripts/Registry/Registry_curios.js)（注释），监守者逻辑：[startup_scripts/ForgeEvents.js#L84-L90](startup_scripts/ForgeEvents.js)（注释），tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)（注释） |
| `rainbow:gravity_core` | 重力核心，空中潜行增加重力快速落地，落地造成范围伤害 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L595-L603](server_scripts/curios_skill_system/Skillwheel.js#L595-L603)，tooltip：[client_scripts/tooltips.js#L117-L127](client_scripts/tooltips.js#L117-L127) |
| `rainbow:giants_ring` | 巨人戒指，体型缩放 +150%，步高 +1 格，冲刺踩踏周围生物；践踏伤害 = 10 + 动能伤害 + 佩戴者最大生命 10% | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:moai_charm` | 石鬼像，生物碰撞箱对你无影响 | tooltip：[client_scripts/tooltips.js#L189-L194](client_scripts/tooltips.js#L189-L194) |
| `rainbow:chronos` | 发条怀表，轮盘发动时停，潜行发动回溯最近 5 秒的位置、生命和饱食度 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L216-L344](server_scripts/curios_skill_system/Skillwheel.js#L216-L344)，tooltip：[client_scripts/tooltips.js#L315-L322](client_scripts/tooltips.js#L315-L322) |
| `rainbow:mini_moon` | 迷你月球，右键牵引周围生物，潜行右键推开生物 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L606-L651](server_scripts/curios_skill_system/Skillwheel.js#L606-L651)，tooltip：[client_scripts/tooltips.js#L445-L452](client_scripts/tooltips.js#L445-L452) |
| `rainbow:sprite` | 雪碧，移动时 +10 护甲 / +3 攻击 / +50% 击退抗性 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L453-L456](client_scripts/tooltips.js#L453-L456) |
| `rainbow:ancientaegis` | 远古之庇护，使用 MineTeam 非白色队伍；白队伍视为默认无队伍；右键提示前往物品栏队伍图标；同一非白色队伍内佩戴者平均分担伤害，转移部分为魔法伤害 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，队伍与伤害：[server_scripts/rainbow/ancientaegis/main.js](server_scripts/rainbow/ancientaegis/main.js)、[startup_scripts/ForgeEvents/onPlayerHurt.js](startup_scripts/ForgeEvents/onPlayerHurt.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:oceantooth_necklace` | 海牙吊坠，穿甲 +4，与狱牙吊坠互斥 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L105-L108](server_scripts/Recipes.js#L105-L108)，tooltip：[client_scripts/tooltips.js#L335-L342](client_scripts/tooltips.js#L335-L342) |
| `rainbow:infernotooth_necklace` | 狱牙吊坠，穿甲 +8，击杀储存灵魂，手持 spectralibur 时每秒转移灵魂 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L350-L352](client_scripts/tooltips.js#L350-L352) |
| `rainbow:treasure_necklace` | 宝箱吊坠，击杀积累能量，满 100 消耗耐久产出战利品 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L439-L444](client_scripts/tooltips.js#L439-L444) |
| `rainbow:the_wafer` | 圣饼，减免 10% 所受伤害，延长无敌帧至 3s | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L202-L209](client_scripts/tooltips.js#L202-L209) |
| `rainbow:the_bible` | 圣经，根据穿戴的纹饰盔甲数量提供伤害抵消（每件 -1，最多 -4，受伤最低为 0） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，伤害抵消：[startup_scripts/ForgeEvents/handleTheBible.js](startup_scripts/ForgeEvents/handleTheBible.js)，tooltip：[client_scripts/tooltips.js#L563-L574](client_scripts/tooltips.js#L563-L574) |
| `rainbow:dice` | 赌徒骰子，击杀生物概率刷新主副手物品冷却 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，实体死亡：[server_scripts/EntityEvents.js#L165-L175](server_scripts/EntityEvents.js#L165-L175)，tooltip：[client_scripts/tooltips.js#L148-L155](client_scripts/tooltips.js#L148-L155) |
| ~~`rainbow:bottled_lightning`~~ | 闪电瓶（**注册与技能均已注释停用**）：原为主动技能天气转雨 + 红色矩形警示范围 + 5 秒周期脉冲召唤闪电（半径 10） | 注册：[startup_scripts/Registry/Registry_curios.js#L7-L20](startup_scripts/Registry/Registry_curios.js#L7-L20)（注释），技能：[server_scripts/curios_skill_system/Skillwheel.js#L1195](server_scripts/curios_skill_system/Skillwheel.js)（注释） |
| `rainbow:soul_diamond` | 心灵宝石（纯被动饰品，原「右键召唤念力墙」主动技能已移除）：佩戴后经验获取 +50%、经验等级上限 100 级；佩戴时把超出 100 级的经验压到正好 100 级并暂存进饰品 NBT（`SoulDiamondStoredXp`），卸下时原样返还 | 注册与属性：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/soul_diamond.test.cjs](tests/soul_diamond.test.cjs) |
| `rainbow:dead_river` | 大师球，击杀储存灵魂，配合莉莉丝之拥可消耗灵魂免死。右键回收被脑控的佣兵生物 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js](server_scripts/curios_skill_system/Skillwheel.js)，tooltip：[client_scripts/tooltips.js#L353-L364](client_scripts/tooltips.js#L353-L364)，灵魂替死：[server_scripts/EntityEvents.js#L110-L134](server_scripts/EntityEvents.js#L110-L134) |
| `rainbow:fire_magic` | 火遁·豪火灭却（技能腰带槽），持续 40 tick 发射 Scorcher 火焰投射物 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Helldivers.js#L108-L121](server_scripts/curios_skill_system/Helldivers.js#L108-L121) |
| `rainbow:ccb` | 共生徽章（踩踩背），右键生物骑乘并控制移动 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L434-L471](server_scripts/curios_skill_system/Skillwheel.js#L434-L471)，服务器：[server_scripts/SymbiosisBadge_Server.js](server_scripts/SymbiosisBadge_Server.js)，启动：[startup_scripts/SymbiosisBadge_Startup.js](startup_scripts/SymbiosisBadge_Startup.js)，tooltip：[client_scripts/tooltips.js#L428-L436](client_scripts/tooltips.js#L428-L436) |
| `rainbow:whistle` | 鸦羽骨哨，主动技能：将使用者和使用前半径 8 格内的其他实体传送到使用者的个人空间地块，10 秒后各自返回进入前的维度和位置，冷却 20 秒 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js](server_scripts/curios_skill_system/Skillwheel.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:purified_cloth` | 净化绢布，长按右键擦除副手物品的诅咒附魔和修复代价 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L309-L311](client_scripts/tooltips.js#L309-L311) |
| `rainbow:drowned_heart` | 溺尸之心，技能：召唤幼年溺尸佣兵（铁剑+皮革头盔） | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L44-L80](server_scripts/curios_skill_system/Skillwheel.js#L44-L80) |
| `rainbow:frozen_heart` | 霜冻之心，技能：召唤幼年 chilled 佣兵 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L44-L80](server_scripts/curios_skill_system/Skillwheel.js#L44-L80) |
| `rainbow:gritty_heart` | 沙蚀之心，技能：召唤幼年尸壳佣兵 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L44-L80](server_scripts/curios_skill_system/Skillwheel.js#L44-L80) |
| `rainbow:gunk_heart` | 粘液之心，技能：召唤幼年腐烂僵尸佣兵 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L44-L80](server_scripts/curios_skill_system/Skillwheel.js#L44-L80) |
| `rainbow:rotten_heart` | 腐烂之心，非白色队伍可召唤幼年僵尸佣兵，生命低于 20 点时提高生命上限 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L44-L80](server_scripts/curios_skill_system/Skillwheel.js#L44-L80) |
| `rainbow:wind_pressure_charm` | 风压护符（charm）：Living Wind 风强 >= 0.8 时护甲 +3、击退抗性 +30%；风暴前沿期间移动速度 +10% | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:still_air_pendant` | 静风坠饰（charm）：风强 <= 0.10 时移动速度 +12%、台阶高度 +0.5 | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:wind_erosion_charm` | 风蚀护符（charm）：摔落伤害按风强分档减免（>=0.3 -30%，>=0.9 -60%，>=1.3 完全免疫） | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:wind_eye_compass` | 风眼罗盘（charm）：风强 >= 0.15 时留下风痕粒子；主动技能把风向锁定为视角方向 30 秒，冷却 30 秒 | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，主动技能：[server_scripts/wind_artifacts/main.js](server_scripts/wind_artifacts/main.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:headwind_shield` | 逆风之盾（back）：受到弹射物伤害 -20%；主动展开 5 秒逆风领域，反射 5 格内靠近的弹射物，冷却 20 秒 | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，主动技能：[server_scripts/wind_artifacts/main.js](server_scripts/wind_artifacts/main.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:windwhisper_cloak` | 风语者披风（back）：视线与风向同向 45 度内（背风）时 CombatRoll `combatroll:distance` +1.5；离开背风立即收回 | 注册与逻辑：[startup_scripts/wind_artifacts/main.js](startup_scripts/wind_artifacts/main.js)，测试：[tests/wind_artifacts.test.cjs](tests/wind_artifacts.test.cjs) |
| `rainbow:inertia_core` | 惯性核心（charm）：翻滚后 40 tick 内首次近战命中追加伤害，额外伤害 = 2 +（翻滚距离 − 3）× 0.75，上限 10；抛射物不消耗窗口 | 注册与逻辑：[startup_scripts/roll_curios/main.js](startup_scripts/roll_curios/main.js)，测试：[tests/roll_curios.test.cjs](tests/roll_curios.test.cjs) |
| `rainbow:borrowed_wind` | 借风符（charm）：主动技能，消耗 6 点饥饿换 1 次 CombatRoll 充能，冷却 30 秒；offer/request/grant 两步握手，充能已满不扣费 | 注册：[startup_scripts/roll_curios/main.js](startup_scripts/roll_curios/main.js)，技能：[server_scripts/roll_curios/main.js](server_scripts/roll_curios/main.js)，客户端：[client_scripts/roll_curios/main.js](client_scripts/roll_curios/main.js) |
| `rainbow:last_light_charm` | 余命图腾（charm）：从轮盘激活后 3 秒内抵挡一次可被图腾抵挡的致命伤，恢复至 1 点生命、清除已有药水效果，并获得原版图腾增益。保命窗口由自定义药水效果 `rainbow:last_light_guard`（余命庇护）计时，图标复用饰品贴图。激活即进入 60 秒冷却。配方为不死图腾、回响碎片、烈焰粉各 1 个和 2 个金锭，无序合成。 | 注册与保命：[startup_scripts/last_light_charm/main.js](startup_scripts/last_light_charm/main.js)，技能与配方：[server_scripts/last_light_charm/main.js](server_scripts/last_light_charm/main.js) |
| `rainbow:retort_pendant` | 逆鳞坠（charm）：极限闪避成功后，攻击者获得虚弱 II + 缓慢 I 3 秒，仅对敌对生物生效 | 注册与逻辑：[startup_scripts/roll_curios/main.js](startup_scripts/roll_curios/main.js)，测试：[tests/roll_curios.test.cjs](tests/roll_curios.test.cjs) |
| `rainbow:rift_prism` | 窥隙棱镜（charm）：极限闪避或盾反成功后给目标挂 TheBuff「破绽」5 秒，佩戴者对其伤害 +25%，队友不共享 | 注册与逻辑：[startup_scripts/roll_curios/main.js](startup_scripts/roll_curios/main.js)，测试：[tests/roll_curios.test.cjs](tests/roll_curios.test.cjs) |
| `rainbow:shade_tread` | 踏影靴（charm）：8 秒内连滚叠层，每层 `combatroll:distance` +0.5，最多 3 层；4 秒不翻滚整层清空 | 注册与逻辑：[startup_scripts/roll_curios/main.js](startup_scripts/roll_curios/main.js)，测试：[tests/roll_curios.test.cjs](tests/roll_curios.test.cjs) |
| `rainbow:assassination_dagger` | 暗杀短刀，佩戴后开启背刺：隐匿状态从目标背后攻击伤害 ×1.2；未佩戴者不触发背刺 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，判定：[startup_scripts/ForgeEvents/handleBackstabDamage.js](startup_scripts/ForgeEvents/handleBackstabDamage.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/backstab_damage_blacklist.test.cjs](tests/backstab_damage_blacklist.test.cjs) |
| `rainbow:blood_collection_bag` | 泣血之刃，触发背刺时恢复背刺伤害 50% 的血量（需佩戴暗杀短刀 + 隐匿状态 + 背面攻击） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，治疗逻辑：[startup_scripts/ForgeEvents/handleBackstabDamage.js](startup_scripts/ForgeEvents/handleBackstabDamage.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:player_doll` | 寻友护符，每人在线 +10% 挖掘速度/攻击伤害（乘算）+10 自然恢复，在线玩家 > 1 时激活并切换图标 | 注册：[startup_scripts/Registry/Registry_curios.js#L1727](startup_scripts/Registry/Registry_curios.js#L1727)，tooltip：[client_scripts/tooltips.js#L998-L1009](client_scripts/tooltips.js#L998-L1009) |
| `rainbow:chaos_core` | 混沌核心，受伤倍率 ×[0.0~2.0]，概率反弹伤害，均受幸运值影响 | 注册：[startup_scripts/Registry/Registry_curios.js#L1773](startup_scripts/Registry/Registry_curios.js#L1773)，tooltip：[client_scripts/tooltips.js#L670-L679](client_scripts/tooltips.js#L670-L679) |
| `rainbow:dark_sun_ring` | 七阳之戒 | 注册：[startup_scripts/Registry/Registry_curios.js#L1781](startup_scripts/Registry/Registry_curios.js#L1781) |
| `rainbow:shiny_stone` | 日曜石，站立不动时每秒恢复 2 点生命 | 注册：[startup_scripts/Registry/Registry_curios.js#L1789](startup_scripts/Registry/Registry_curios.js#L1789) |
| `rainbow:wooden_dummy` | 木人桩，静止不动时暴击率 +15%、暴击伤害 +30%；静止判定沿用日曜石（每秒位移 ≤0.5 格），移动后加成消失 | 注册/逻辑：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:quiver` / `rainbow:fast_quiver` | 箭袋 / 快速箭袋 | 注册：[startup_scripts/Registry/Registry_curios.js#L1852](startup_scripts/Registry/Registry_curios.js#L1852) / [#L1874](startup_scripts/Registry/Registry_curios.js#L1874) |
| `rainbow:curse_crown` | 诅咒王冠，统计装备上诅咒附魔数量：每个 +4% 暴击率 / +8% 暴击伤害 / -1 幸运（与荷鲁斯之爪互斥） | 注册：[startup_scripts/Registry/Registry_curios.js#L1938](startup_scripts/Registry/Registry_curios.js#L1938) |
| `rainbow:ender_glove` | 末影之握，攻击附加末影火 3 秒（MoreFire `endergetic:ender_fire`，伤害 3.0） | 注册：[startup_scripts/Registry/Registry_curios.js#L2175](startup_scripts/Registry/Registry_curios.js#L2175)，攻击处理：[startup_scripts/ForgeEvents/handleAttackCurios.js](startup_scripts/ForgeEvents/handleAttackCurios.js) |
| `rainbow:living_gauntlet` | 生灵之触，攻击附加生灵火 3 秒（MoreFire `dungeonsdelight:living_fire`，伤害 2.0），+1 攻击 / +0.1 攻速 | 注册：[startup_scripts/Registry/Registry_curios.js#L2214](startup_scripts/Registry/Registry_curios.js#L2214)，攻击处理：[startup_scripts/ForgeEvents/handleAttackCurios.js](startup_scripts/ForgeEvents/handleAttackCurios.js) |
| `rainbow:gold_glove` | 点金手套 | 注册：[startup_scripts/Registry/Registry_curios.js#L2087](startup_scripts/Registry/Registry_curios.js#L2087) |
| `rainbow:cursed_bones` | 被诅咒的骨头 | 注册：[startup_scripts/Registry/Registry_curios.js#L2110](startup_scripts/Registry/Registry_curios.js#L2110) |
| `rainbow:ender_air` | 末地空气，隐匿时每件盔甲 +4% 伤害加成 | 注册：[startup_scripts/Registry/Registry_curios.js#L2173](startup_scripts/Registry/Registry_curios.js#L2173)，tooltip：[client_scripts/tooltips.js#L689-L696](client_scripts/tooltips.js#L689-L696) |
| `rainbow:sharpshooter_charm` | 神射手 | 注册：[startup_scripts/Registry/Registry_curios.js#L2227](startup_scripts/Registry/Registry_curios.js#L2227) |
| `rainbow:libra` | 天秤座，攻击时交换双方药水效果 | 注册：[startup_scripts/Registry/Registry_curios.js#L2248](startup_scripts/Registry/Registry_curios.js#L2248)，攻击处理：[startup_scripts/ForgeEvents/handleAttackCurios.js](startup_scripts/ForgeEvents/handleAttackCurios.js) |
| `rainbow:cloud_boots` | 云靴，免疫摔落伤害 | 注册：[startup_scripts/Registry/Registry_curios.js#L2269](startup_scripts/Registry/Registry_curios.js#L2269) |
| `rainbow:lpecac` | 吐根酊，攻击时在目标位置产生不破坏方块的爆炸（强度由 boom_damage 决定） | 注册：[startup_scripts/Registry/Registry_curios.js#L2291](startup_scripts/Registry/Registry_curios.js#L2291)，tooltip：[client_scripts/tooltips.js#L730-L733](client_scripts/tooltips.js#L730-L733) |
| `rainbow:the_field_guide` | 图鉴百科，同时拥有四篇图鉴的全部加成（与四篇图鉴饰品互斥） | 注册：[startup_scripts/Registry/Registry_curios.js#L2316](startup_scripts/Registry/Registry_curios.js#L2316)，tooltip：[client_scripts/tooltips.js#L1011-L1022](client_scripts/tooltips.js#L1011-L1022) |
| `rainbow:field_guide_plant` / `animal` / `monster` / `boss` | 图鉴四篇：植物→治疗溢出 / 动物→宠物伤害 / 怪物→当前生命伤害 / BOSS→闪避几率（100% 收集分别为 +50% / +20 / +10% / +80%，互相及与图鉴百科互斥） | 注册：[startup_scripts/Registry/Registry_curios.js#L2389-L2619](startup_scripts/Registry/Registry_curios.js#L2389-L2619)，tooltip：[client_scripts/tooltips.js#L958-L997](client_scripts/tooltips.js#L958-L997) |
| `rainbow:wandering_gummy_pack` | 流浪软糖包，攻击概率触发随机软糖食用效果（冷却 2 秒，幸运 8 时最大 25%） | 注册：[startup_scripts/Registry/Registry_curios.js#L2620](startup_scripts/Registry/Registry_curios.js#L2620)，tooltip：[client_scripts/tooltips.js#L1024-L1033](client_scripts/tooltips.js#L1024-L1033) |
| `rainbow:beast_mask` | 兽性面具，击杀敌人治疗 4 点；每次受伤增加 1 层被动闪避，最高 10 层；触发极限闪避恢复 4 血量 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，受伤：[startup_scripts/ForgeEvents/handleCurioRework.js](startup_scripts/ForgeEvents/handleCurioRework.js) |
| `rainbow:super_hormone` | 超级激素，主动技能：恢复 1000 血量 + 全局时缓 50%（20 秒）+ 迅捷 II + 客户端金黄视角边框 | 注册：[startup_scripts/Registry/Registry_curios.js#L2673](startup_scripts/Registry/Registry_curios.js#L2673)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L1171-L1192](server_scripts/curios_skill_system/Skillwheel.js#L1171-L1192)，客户端渲染：[client_scripts/super_hormone/main.js](client_scripts/super_hormone/main.js) |
| `rainbow:the_heart_sutra` | 多心经，佩戴 +10% 冷却缩减（乘算，可叠加）；护甲、保护和其他减伤结算后，单次伤害超过最大生命 10% 时限制为 10%，随后物品冷却 20 秒，冷却中不触发限制 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，伤害限制：[startup_scripts/the_heart_sutra/main.js](startup_scripts/the_heart_sutra/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:fury_mask` | 狂怒面具，累计受到 10 点伤害后进入狂怒 5 秒，触发冷却 5 秒；攻击回血 5 点，非跳劈暴击额外回血 20 点 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，逻辑：[startup_scripts/ForgeEvents/handleCurioRework.js](startup_scripts/ForgeEvents/handleCurioRework.js) |
| `rainbow:fist_of_seven_wounds` | 葵花宝典，+0.07 当前生命伤害（attributeslib），受到治疗 -100%；主动翻滚后免疫下一次伤害，冷却 5 秒 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，技能：[server_scripts/curios_skill_system/Skillwheel.js](server_scripts/curios_skill_system/Skillwheel.js) |
| `rainbow:relic_flower` | 生命之花，按 `1 - 当前生命值 / 最大生命值` 增加 `attributeslib:healing_received`，最低生命时 +100% | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:sharingan` | 血轮珠 | 注册：[startup_scripts/Registry/Registry_curios.js#L2748](startup_scripts/Registry/Registry_curios.js#L2748) |
| `rainbow:dismas_scarf` | 强盗围巾，翻滚次数 +2、翻滚充能速度 +25%；极限闪避反击 12 点、被动闪避（Apothic 闪避）反击 6 点，均使用自定义伤害类型 `rainbow:dismas_scarf`（无视护甲与效果/保护附魔） | 注册：[startup_scripts/Registry/Registry_curios.js#L2788](startup_scripts/Registry/Registry_curios.js#L2788)，反击逻辑：[startup_scripts/rainbow/dismas_scarf/main.js](startup_scripts/rainbow/dismas_scarf/main.js)，伤害类型：[server_scripts/rainbow/dismas_scarf.js](server_scripts/rainbow/dismas_scarf.js) |
| `rainbow:holy_blood` | 圣主之血，每 20 tick 对周围 5 格内非自身存活实体施加 40 tick 火焰易伤特殊状态（TheBuff）：`moreattribute:fire_immunity` -0.25（火焰抗性 -25%，最低为 0）；TheBuff 不走 `addEffect`，天然覆盖药水免疫实体，兼容灵魂火喷火 | 注册与光环：[startup_scripts/accessory_rebalance/main.js](startup_scripts/accessory_rebalance/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/holy_blood.test.cjs](tests/holy_blood.test.cjs) |
| `rainbow:blood_demon_heart` | 血魔心脏，佩戴于 charm 栏位时，玩家实际获得的治疗量会对周围 5 格内的敌人造成等量 AOE 伤害（按缺失生命值截断，带重入保护） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，逻辑：[startup_scripts/rainbow/blood_demon_heart/main.js](startup_scripts/rainbow/blood_demon_heart/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/blood_demon_heart.test.cjs](tests/blood_demon_heart.test.cjs) |
| `rainbow:wine_gourd` | 酒葫芦，佩戴于 charm 栏位时，成功饮用酒类（`#brewinandchewin:fermented_drinks`）后获得与当前醉酒（`brewinandchewin:tipsy`）同级的酒葫芦力量，每级提高 3% 攻击力，持续 5 秒；所有酒类共用 1 秒冷却 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，逻辑：[startup_scripts/rainbow/wine_gourd/main.js](startup_scripts/rainbow/wine_gourd/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，测试：[tests/wine_gourd.test.cjs](tests/wine_gourd.test.cjs) |
| `rainbow:unholy_cross` | 亵渎十字架，佩戴者造成伤害后额外造成一次 1 点真实伤害（独立伤害实例，自定义伤害类型 `rainbow:unholy_cross`，无视护甲/抗性/保护附魔） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，伤害逻辑：[startup_scripts/ForgeEvents/handleUnholyCross.js](startup_scripts/ForgeEvents/handleUnholyCross.js)，伤害类型：[server_scripts/rainbow/unholy_cross.js](server_scripts/rainbow/unholy_cross.js) |
| `rainbow:ancient_skull` | 古圣头骨，护甲、保护与全部防御结算后的实际伤害按一位小数向下截断后转化为等量债务；每 1 秒以法术伤害结算剩余债务的 10%（结果保留一位小数向下截断，按实际结算值扣债）；债务未清零时无法卸下，强制卸下立即结算；法术伤害类型 `rainbow:ancient_skull` 只带 `bypasses_armor`（无视护甲，受抗性与保护附魔影响） | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，伤害逻辑：[startup_scripts/ForgeEvents/handleAncientSkull.js](startup_scripts/ForgeEvents/handleAncientSkull.js)，伤害类型：[server_scripts/rainbow/ancient_skull.js](server_scripts/rainbow/ancient_skull.js) |
| `rainbow:demon_parchment` | 恶魔羊皮纸，佩戴时暴击率 +20%；触发暴击后获得药水效果 `rainbow:demon_parchment_crit`，暴击率额外 +30%，持续 3 秒 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，效果：[startup_scripts/Effects.js](startup_scripts/Effects.js)、[startup_scripts/ForgeEvents/handleDemonParchmentCrit.js](startup_scripts/ForgeEvents/handleDemonParchmentCrit.js)、[startup_scripts/ForgeEvents/main.js](startup_scripts/ForgeEvents/main.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，效果图标：[assets/rainbow/textures/mob_effect/demon_parchment_crit.png](assets/rainbow/textures/mob_effect/demon_parchment_crit.png) |
| `rainbow:stone_feather` | 石之羽，佩戴于 charm 栏位时暴击率 +20%；触发 `AttackEntityEvent` 时获得迅捷 II 3 秒 | 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，攻击效果：[startup_scripts/ForgeEvents/handleAttackCurios.js](startup_scripts/ForgeEvents/handleAttackCurios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，贴图：[assets/rainbow/textures/item/stone_feather.png](assets/rainbow/textures/item/stone_feather.png) |
| `rainbow:satan_hymn` | 撒旦圣歌，每 1% 暴击率增加 2% 暴击效果（连续比例：暴击率×2；curioTick 按当前暴击率动态刷新暴击伤害修饰符） | 注册/逻辑：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:schrodinger` | 薛定谔的猫，佩戴于 charm 栏位时根据当前攻击速度增加暴击效果：`max(0, 10% + (4 - 攻速) × 10%)` | 注册及动态属性：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)，贴图：[assets/rainbow/textures/item/schrodinger.png](assets/rainbow/textures/item/schrodinger.png) |
| `rainbow:forehead_guard` | 护额，每 1% 移速加成增加 1% 被动闪避（最多 +50%；`attributeslib:dodge_chance`；移速 0.1=100%，低于 100% 时同比例降低闪避；curioTick 动态刷新闪避修饰符） | 注册/逻辑：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:the_3000_ways_to_kill` | 要你命3000，爆炸伤害倍率 +2 | 注册：[startup_scripts/Registry/Registry_curios.js#L2825](startup_scripts/Registry/Registry_curios.js#L2825) |
| `rainbow:pauldron` | 肩甲，骑乘坐骑高速冲锋时对路径生物造成伤害；完全抵消一次大额伤害并进入 20 秒冷却 | 注册：[startup_scripts/Registry/Registry_curios.js#L2843](startup_scripts/Registry/Registry_curios.js#L2843)，伤害抵消：[startup_scripts/ForgeEvents/onPlayerHurt.js](startup_scripts/ForgeEvents/onPlayerHurt.js) |
| `rainbow:hand_of_scratches` | 扣挠之手，技能轮盘饰品 | 注册：[startup_scripts/Registry/Registry_curios.js#L2946](startup_scripts/Registry/Registry_curios.js#L2946) |
| `rainbow:kuchiyosenojutsu` | 通灵卷轴，主动技能「口寄用之术」：召唤通灵卷轴实体并展开心理卷轴墙 | 注册：[startup_scripts/Registry/Registry_curios.js#L2963](startup_scripts/Registry/Registry_curios.js#L2963)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L2026](server_scripts/curios_skill_system/Skillwheel.js#L2026) |
| `rainbow:wicked_package` | 魔术箱，主动技能「烛心套餐」 | 注册：[startup_scripts/Registry/Registry_curios.js#L2980](startup_scripts/Registry/Registry_curios.js#L2980)，技能：[server_scripts/curios_skill_system/Skillwheel.js#L564](server_scripts/curios_skill_system/Skillwheel.js#L564) |
| `rainbow:tidewalker` | 潮汐行者（charm）：非潜行常驻水面行走，潜行下沉 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，tooltip：[client_scripts/adventure_curios/main.js](client_scripts/adventure_curios/main.js)，贴图：[tidewalker.png](assets/rainbow/textures/item/tidewalker.png) |
| `rainbow:lava_walker_emblem` | 熔岩行者徽记（charm）：非潜行熔岩行走，浸入熔岩获得熔岩视野 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[lava_walker_emblem.png](assets/rainbow/textures/item/lava_walker_emblem.png) |
| `rainbow:witch_hunters_lens` | 猎巫透镜（head）：每 10 秒扫描一次，附近生物发光 3 秒 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[witch_hunters_lens.png](assets/rainbow/textures/item/witch_hunters_lens.png) |
| `rainbow:homeward_compass` | 归乡罗盘（charm主动）：传送到床/重生锚/出生点，冷却 60 秒 | 注册：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)，技能：[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[homeward_compass.png](assets/rainbow/textures/item/homeward_compass.png) |
| `rainbow:stasis_hourglass` | 时滞沙漏（charm主动）：5 秒内暂停其它药水效果倒计时，仅可延长增益；存在负面效果时拒绝，冷却 30 秒 | 注册：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)，技能：[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[stasis_hourglass.png](assets/rainbow/textures/item/stasis_hourglass.png) |
| `rainbow:haste_hourglass` | 疾时沙漏（charm主动）：需要至少一个负面效果，3 秒内加速其它效果消耗；冷却 20 秒 | 注册：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)，技能：[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[haste_hourglass.png](assets/rainbow/textures/item/haste_hourglass.png) |
| `rainbow:ember_heart` | 余烬之心（charm）：着火/熔岩中触发 5 秒浴火：免疫火焰伤害、站火中回血；冷却 12 秒 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[ember_heart.png](assets/rainbow/textures/item/ember_heart.png) |
| `rainbow:bloodletting_fang` | 放血獠牙（charm）：攻击命中施加 4 秒放血，阻止目标治疗 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[bloodletting_fang.png](assets/rainbow/textures/item/bloodletting_fang.png) |
| `rainbow:viper_fang` | 蝰蛇獠牙（charm）：攻击命中施加 6 秒蝰毒，每 2 秒造成 1 点伤害 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[viper_fang.png](assets/rainbow/textures/item/viper_fang.png) |
| `rainbow:spleen_spike` | 裂脾钉（charm）：每 15 秒下一次命中标记目标 3 秒易伤（+50% 受伤） | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[spleen_spike.png](assets/rainbow/textures/item/spleen_spike.png) |
| `rainbow:vengeance_crown` | 复仇棘冠（head）：受击后展开 4 秒复仇态势，期间再次受击使攻击者受 2 点伤害并被点燃 5 秒；冷却 10 秒 | 注册/效果：[startup_scripts/adventure_curios/main.js](startup_scripts/adventure_curios/main.js)、[server_scripts/adventure_curios/main.js](server_scripts/adventure_curios/main.js)，贴图：[vengeance_crown.png](assets/rainbow/textures/item/vengeance_crown.png) |

**已注释（不再注册）：** `rainbow:beacon_ball`（L1009）、`rainbow:phantom_body`（L1030）、`rainbow:crow_heart`（L1125）、义体系列 `sandevistan` / `cyber_nerve_cpu` / `subcutaneous_armor` / `biological_monitoring` / `365_exe` / `second_heart` / `german_orthopedics`（L1171-L1444）、`rainbow:power_glove` / `rainbow:fire_gauntlet`（L1995-L2019）、`rainbow:bottled_lightning`（L7-L20，技能同步停用）、`rainbow:sculk_affinity`（L926-L968，监守者免仇恨逻辑同步停用）

### 食物

| 物品ID | 说明 | 实现位置 |
|--------|------|----------|
| `rainbow:ice_tea` | 冰红茶，饮用获得 180 秒曼巴之力，佩戴时按移速调整攻击伤害并追加动能伤害 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L243-L249](server_scripts/Recipes.js#L243-L249) |
| `rainbow:tengzou_noodles` | 滕州大肉面，回复 20 饥饿值，给予滋养和舒适效果 3 分钟 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:monster_meat` | 血肉，回复 5 饥饿值，怪物化状态下显示为"人肉" | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，tooltip：[client_scripts/tooltips.js#L237-L244](client_scripts/tooltips.js#L237-L244) |

### 材料与工具

| 物品ID | 说明 | 实现位置 |
|--------|------|----------|
| `rainbow:instance_pass1` ~ `rainbow:instance_pass5` | 副本通行证 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:bounty_contract` | 傻子村民悬赏委托书（ApricityUI 悬赏板接取） | 物品注册：[startup_scripts/bounty_system/](startup_scripts/bounty_system/)，逻辑：[server_scripts/bounty_system/](server_scripts/bounty_system/)，界面：[apricity/bounty/board.html](../apricity/bounty/board.html) |
| `rainbow:super_mechanism` | 超精密构件，合成材料 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L268-L279](server_scripts/Recipes.js#L268-L279) |
| `rainbow:rainbow_stone` | 七彩石 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L447](server_scripts/Recipes.js#L447) |
| `rainbow:miracle` | 奇迹物质 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L283-L284](server_scripts/Recipes.js#L283-L284) |
| ~~`rainbow:coin_1` / `rainbow:coin_2`~~ | 货币（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_item.js#L182-L183](startup_scripts/Registry/Registry_item.js#L182-L183) |
| `rainbow:amber_bee` | 秘封琥珀，原基因提取器；实体基因系统已停用，右键不再写入基因 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js](server_scripts/Recipes.js)，tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js) |
| `rainbow:cleaver_upgrade` | 斩切刀升级模板 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L513-L517](server_scripts/Recipes.js#L513-L517) |
| `rainbow:raw_voidore` | 虚空粗矿 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，配方：[server_scripts/Recipes.js#L303](server_scripts/Recipes.js#L303) |
| `rainbow:origin_ice` | 始冰，始冰矿挖掘掉落物 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，掉落：[server_scripts/Loot.js](server_scripts/Loot.js) |
| ~~`rainbow:brain`~~ | 村民脑子，耐久 300（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_item.js#L195](startup_scripts/Registry/Registry_item.js#L195) |
| ~~`rainbow:living_metal`~~ | 活体金属（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_item.js#L201](startup_scripts/Registry/Registry_item.js#L201) |
| `rainbow:controller` | 远程标靶信号器，潜行右键靶子绑定坐标，普通右键靶子远程发出红石信号 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，方块右键：[server_scripts/BlockEvents.js#L254-L284](server_scripts/BlockEvents.js#L254-L284)，配方：[server_scripts/Recipes.js#L212-L215](server_scripts/Recipes.js#L212-L215) |
| `rainbow:mini_ender_chest` | 便携末影箱 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:nbt_util` | NBT 工具，右键实体输出 NBT 到日志 | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:golden_finger` | 金手指，让两个生物互相骑乘（大象骑村民触发成就） | 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js) |
| `rainbow:aggro_stick` | 索敌棒，右键点击两个实体，让它们互相索敌攻击 | 注册：[startup_scripts/Registry/Registry_item.js#L210](startup_scripts/Registry/Registry_item.js#L210)，交互：[server_scripts/aggro_link/ItemEvents.js](server_scripts/aggro_link/ItemEvents.js) |
| ~~`rainbow:cannon_targeter`~~ | 炮击标定器（信标球）（**整项代码已注释停用，资源保留**）；原效果为单炮绑定/电台齐射两种互斥模式，右键投掷炮击目标实体 | 注册：[startup_scripts/Registry/Registry_item.js#L55](startup_scripts/Registry/Registry_item.js#L55)（注释），系统：[server_scripts/cannon_target/main.js](server_scripts/cannon_target/main.js)（注释），tooltip：[client_scripts/tooltips.js](client_scripts/tooltips.js)（注释） |
| `rainbow:mini_world` | 小宇宙，右键进出个人世界（MiniWorldApi），返回点存 persistentData | 注册：[startup_scripts/rainbow/mini_world/main.js](startup_scripts/rainbow/mini_world/main.js)，逻辑：[server_scripts/rainbow/mini_world/main.js](server_scripts/rainbow/mini_world/main.js)，设计文档：[docs/superpowers/specs/2026-09-07-mini-world-item-design.md](docs/superpowers/specs/2026-09-07-mini-world-item-design.md) |
| `rainbow:quantum_key` | 量子密钥，创建 60 秒后失效，用于解锁曼德尔砖 | 注册：[startup_scripts/quantum_mandel/main.js](startup_scripts/quantum_mandel/main.js) |
| `rainbow:mandel_brick` | 曼德尔砖，经量子密钥解锁后右键按战利品表发奖 | 注册：[startup_scripts/quantum_mandel/main.js](startup_scripts/quantum_mandel/main.js) |

### 逻辑数字

用于自动化或逻辑计算，9 个数字 + 5 个运算符 + 1 个错误值：

| 物品ID | 说明 |
|--------|------|
| `rainbow:zero` ~ `rainbow:nine` | 数字 0-9 |
| `rainbow:plus` / `rainbow:minus` / `rainbow:multiply` / `rainbow:divide` | 运算符 |
| `rainbow:missingno` | 不可计算（除零/超出范围） |

> 注册：[startup_scripts/Registry/Registry_item.js](startup_scripts/Registry/Registry_item.js)，逻辑合成：[server_scripts/Recipes.js#L460-L494](server_scripts/Recipes.js#L460-L494)，运算符生成：[server_scripts/Recipes.js#L364](server_scripts/Recipes.js#L364)

---

## 自定义方块

| 方块ID | 说明 | 实现位置 |
|--------|------|----------|
| `rainbow:luckyblock` | 幸运方块，铲子挖掘，草地音效 | 注册：[startup_scripts/Registry/Registry_block.js](startup_scripts/Registry/Registry_block.js) |
| `rainbow:origin_ice_ore` | 始冰矿，铁级镐挖掘，不透光冰基底材质，掉落 `rainbow:origin_ice` | 注册：[startup_scripts/Registry/Registry_block.js](startup_scripts/Registry/Registry_block.js)，战利品：[server_scripts/Loot.js](server_scripts/Loot.js) |
| `rainbow:void_ore` | 虚空矿，铁级镐挖掘，掉落 `rainbow:raw_voidore`，80% 概率挖掘时传送到附近末地石 | 注册：[startup_scripts/Registry/Registry_block.js](startup_scripts/Registry/Registry_block.js)，战利品：[server_scripts/Loot.js#L282-L287](server_scripts/Loot.js#L282-L287)，传送：[server_scripts/discord.js#L200-L241](server_scripts/discord.js#L200-L241) |
| `rainbow:soul_hex_block` | 灵脂蜡块，每 20 tick 标记周围 5 格内非玩家实体 | 注册：[startup_scripts/Registry/Registry_block.js](startup_scripts/Registry/Registry_block.js)，tooltip：[client_scripts/tooltips.js#L408-L410](client_scripts/tooltips.js#L408-L410) |
| `rainbow:number_computer` | 逻辑计算机 | 注册：[startup_scripts/Registry/Registry_block.js#L98](startup_scripts/Registry/Registry_block.js#L98) |
| `rainbow:luban_lock` | 鲁班锁，空手右键捕获上方 3×3×3 结构（含方块状态与方块实体），破坏保留结构到物品，放置时自动还原 | 注册：[startup_scripts/Registry/Registry_docker.js#L574](startup_scripts/Registry/Registry_docker.js#L574)，交互：[server_scripts/luban_lock/luban_lock.js](server_scripts/luban_lock/luban_lock.js)，tooltip：[client_scripts/tooltips.js#L680-L688](client_scripts/tooltips.js#L680-L688) |
| 下界反应堆（已停用） | `Registry_docker.js` 中整段注释保留，不再注册该方块；超精密构件改用缠魂粉 | 保留源码 |
| ~~`rainbow:artillery_radio`~~ | 炮兵电台（**已注释停用，模型/贴图/音效已迁移至 BackroomRoguelike 的 `extraction_point` 撤离方块**）；原效果为每秒扫描 16×1×16 范围内已组装火炮供信标球齐射调度 | 注册：[startup_scripts/Registry/Registry_block.js#L100](startup_scripts/Registry/Registry_block.js#L100)（注释），逻辑：[server_scripts/cannon_target/main.js](server_scripts/cannon_target/main.js)（注释） |
| `rainbow:food_stall_chairs` | 帕瓦椅子（cardinal 朝向方块），右键坐下（隐形盔甲架座位）、潜行右键收回，坐椅玩家无敌 | 注册：[startup_scripts/Registry/Registry_block.js#L47](startup_scripts/Registry/Registry_block.js#L47)，交互：[server_scripts/food_stall/food_stall_chairs.js](server_scripts/food_stall/food_stall_chairs.js) |

> Docker 通用型方块注册：[startup_scripts/docker/main.js](startup_scripts/docker/main.js)

---

## 自定义实体

| 实体ID | 说明 | 实现位置 |
|--------|------|----------|
| `mysticartifacts:tnt_arrow` | 延迟 TNT 箭，击中实体即爆，击中方块延迟 40 tick 爆炸。已从 KubeJS 移植进 MysticArtifacts mod（`TntArrowEntity`），旧 EntityJS 注册已注释停用 | 模组源码 `MyMods/MysticArtifacts`；旧注册：[startup_scripts/Registry/Registry_entity.js](startup_scripts/Registry/Registry_entity.js) |
| `rainbow:apostle` | 使徒：村民变种弹幕 Boss（EntityJS + Blockbench 几何/贴图），保持 12–20 格距离，13 式招式状态机（权重随机轮换 + 大招冷却/保底 + 血量召唤 + 30% 狂暴），危险招式带 Dyeing 预警 | 注册：[startup_scripts/apostle/main.js](startup_scripts/apostle/main.js)，AI：[server_scripts/apostle/main.js](server_scripts/apostle/main.js)，行为逻辑：[docs/行为逻辑.md](docs/行为逻辑.md)，设计文档：[docs/superpowers/specs/2026-09-27-apostle-entity-design.md](docs/superpowers/specs/2026-09-27-apostle-entity-design.md) |
| `rainbow:apostle_bullet` | 使徒弹幕投掷物（entityjs:projectile，独立物品形态），命中目标筛选与结算由 `global.apostle*` 回调驱动 | 注册：[startup_scripts/apostle/main.js](startup_scripts/apostle/main.js)，逻辑：[server_scripts/apostle/main.js](server_scripts/apostle/main.js) |
| `rainbow:cannon_target_marker` | 炮击目标标记实体（信标球投掷），抛物线物理，落地/停稳后调度绑定火炮开火；客户端 billboard 渲染 | 注册：[startup_scripts/Registry/Registry_entity.js#L124](startup_scripts/Registry/Registry_entity.js#L124)，tick：[server_scripts/cannon_target/main.js](server_scripts/cannon_target/main.js)，渲染：[client_scripts/cannon_target/main.js](client_scripts/cannon_target/main.js) |
| `rainbow:psychic_scroll` | 心理卷轴墙实体：拦截/偏转抛射物、推动检测盒内生物（施放者豁免） | 注册：[startup_scripts/Registry/Registry_entity.js#L220](startup_scripts/Registry/Registry_entity.js#L220)，逻辑：[server_scripts/psychic_scroll.js](server_scripts/psychic_scroll.js) |
| `rainbow:kuchiyose_scroll` | 通灵卷轴（entityjs:tamable 可驯服召唤物），「口寄用之术」技能召唤 | 注册：[startup_scripts/Registry/Registry_entity.js#L75](startup_scripts/Registry/Registry_entity.js#L75) |

使徒 2026-10-23 更新：修复命中回调与属性注册的 Rhino 局部 `const` 错误，螺旋/退避朝向统一使用 `getYaw()`；保留原外形，补齐 13 招动作，加上待机/移动共 15 段动画。动作随开招、结束、目标丢失和冲刺撞墙同步切换。已通过专项脚本与实际 Rhino 引擎检查，游戏内伤害和多人动画同步仍待重启后验证，详见 [使徒验证记录](docs/apostle-validation.md)。

---

## 自定义附魔

> ⚠️ **注意：`startup_scripts/Registry/Registry_enchantment.js` 整个文件被 `/* */` 注释（L5-L24），以下附魔当前均未注册。**

| 附魔ID | 说明 | 实现位置 |
|--------|------|----------|
| ~~`rainbow:last_stand`~~ | 屹立不倒，适用护甲，最高 2 级（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_enchantment.js](startup_scripts/Registry/Registry_enchantment.js) |
| ~~`rainbow:living_fire_aspect`~~ | 生灵火·火焰附加，适用武器，最高 2 级（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_enchantment.js](startup_scripts/Registry/Registry_enchantment.js) |
| ~~`rainbow:ender_fire_aspect`~~ | 末影火·火焰附加，适用武器，最高 2 级（**注册已注释**） | 注册：[startup_scripts/Registry/Registry_enchantment.js](startup_scripts/Registry/Registry_enchantment.js) |

---

## 自定义效果/药水

> 注册入口：[startup_scripts/Effects.js](startup_scripts/Effects.js)、[startup_scripts/MonsterEffects.js](startup_scripts/MonsterEffects.js)、[startup_scripts/kjs6_registering_effects_&_potions.js](startup_scripts/kjs6_registering_effects_&_potions.js)

| 效果ID | 类型 | 说明 |
|--------|------|------|
| ~~`rainbow:tag`~~ | 有害 | 标记，使远程伤害翻倍（**注册已注释**） |
| ~~`rainbow:obey_command`~~ | 有益 | 服从命令，使生物攻击被标记目标（**注册已注释**） |
| `rainbow:killing_desire` | 有益 | 杀戮欲望，使生物攻击被发光标记的目标 |
| ~~`rainbow:taunt_effect`~~ | 有害 | 嘲讽，每 20 tick 嘲讽周围生物攻击自己（**注册已注释**） |
| `rainbow:democratic_save` | 有益 | 民主保佑 |
| `rainbow:manba` | 有益 | 曼巴之力，攻击带有速度伤害加成 |
| `rainbow:off_work_time` | 有益 | 下班时间 |
| `rainbow:damage_num` | 有益 | 伤害数字 |
| `rainbow:knowledge_burst` | 有益 | 知识爆发 |
| `rainbow:reload_buff` | 有益 | 装填核心 Buff，移除霰弹枪冷却 |
| `rainbow:short_buff` | 有益 | 连射核心 Buff，大幅提升手摇弩射速 |
| `rainbow:void` | 有益 | 虚化，免疫伤害 |
| `rainbow:fury` | 有益 | 狂怒面具状态 |
| `rainbow:beast_dodge` | 有益 | 兽性面具被动闪避 |
| `rainbow:monster` | - | 怪物化，+30% 移速 / +50% 攻击 / +20 最大生命，饥饿归零解除 |
| `rainbow:monstering` | - | 半怪物化（食物数值 x2，累计 5 分钟转怪物化） |
| `rainbow:fire_resistance` | 有益 | 火焰免疫（`moreattribute:fire_immunity` +0.8 实现，替换原版抗火） |
| `rainbow:resistance` | 有益 | 抗性，每级 10% 减伤（原版为 20%/级），尊重 `BYPASSES_RESISTANCE` 标签 |
| `rainbow:strength` | 有益 | 力量，攻速 >2.4 时每级 +1 伤害，否则每级 +3；移除时清理攻击修饰符防残留 |

> 以上三个效果由 effectification 系统（[startup_scripts/effectification/main.js](startup_scripts/effectification/main.js)）注册，配合 effectification 模组配置将原版抗火/抗性/力量整体替换为 rainbow 自定义效果。

> TheBuff「冻结脆弱」：`rainbow:vulnerability` 由 `shiledattack` 蓄力武器命中已冻结目标并破冰后附加，可叠加至 100 层；每级使目标后续受到的伤害 +10%，叠加时新持续时间 = 剩余时间 × 30% + 5 秒；破冰当次攻击只结算原有 ×1.35。实现：[startup_scripts/ForgeEvents/handleFreezeShatter.js](startup_scripts/ForgeEvents/handleFreezeShatter.js)，测试：[tests/freeze_shatter_vulnerability.test.cjs](tests/freeze_shatter_vulnerability.test.cjs)。

---

## 自定义属性

> 注册：[startup_scripts/Attribute.js](startup_scripts/Attribute.js)

| 属性ID | 说明 |
|--------|------|
| `rainbow:generic.extra_summoning` | 额外召唤物数量 |
| `rainbow:generic.boom_damage` | 爆炸伤害倍率 |
| `rainbow:generic.thrown_damage` | 投掷伤害倍率 |
| `rainbow:generic.pet_damage` | 宠物伤害倍率 |

---

## 自定义流体

> 注册：[startup_scripts/Registry/Registry_fluid.js](startup_scripts/Registry/Registry_fluid.js)

| 流体ID | 说明 |
|--------|------|
| `rainbow:oil` | 石油，黑色，密度 2200，粘度 2200。配方：粑粑+蟑螂翅碎片加热搅拌 |
| `rainbow:number_water` | 液态逻辑，绿色桶，温度 1000，粘度 1500，密度 6000。配方：超精密构件 + 石油超高热搅拌 |

---

## 核心系统

### 盾反系统

由 `shiledattack` 模组发布 `ShieldParriedEvent`，KubeJS 在事件阶段覆盖默认击退并执行反馈与饰品联动。

| 项目 | 说明 |
|------|------|
| 击退换算 | 默认每 `5.0` 点被格挡伤害换算为 `1` 格水平击退速度；修改 [`startup_scripts/shield_parry/knockback.js`](startup_scripts/shield_parry/knockback.js) 顶部常量后重启游戏 |
| 主入口 | [`startup_scripts/shield_parry/main.js`](startup_scripts/shield_parry/main.js) |
| 视觉反馈 | 玩家位置闪光、附魔命中、云雾冲击；攻击者位置受击与横扫粒子 |
| 音效反馈 | 盾牌格挡、暴击、攻击击退音；`shiledattack` 自带铁砧音作为底层反馈 |
| 兼容联动 | `rainbow:sharingan` 恢复冷却；`rainbow:reload_core` 减少霰弹枪冷却 |
| 行为测试 | 暂无自动化测试；调整击退常量后需重启游戏实测（契约测试清单见 [开发辅助与测试](#开发辅助与测试)） |

### 饰品技能轮盘系统

通过技能轮盘 UI 触发饰品主动技能。技能注册在 Skillwheel.js 中，网络包 `skillwheel` 触发。

> 实现：[server_scripts/curios_skill_system/Skillwheel.js](server_scripts/curios_skill_system/Skillwheel.js)

**技能列表：**

| 技能饰品 | 效果 | 冷却 | 代码行 |
|----------|------|------|--------|
| 心脏系列 x5 | 召唤对应幼年佣兵（铁剑+皮革头盔+消失诅咒） | 20s | L53 |
| 发条怀表 `rainbow:chronos` | 半径 8 格时停 10 秒，潜行回溯最近 5 秒 | 时停 120 秒，回溯 20 秒 | L158 |
| 信标球 `rainbow:beacon_ball` | 信标光柱效果 | - | L305 |
| 装填核心 | 消耗 100 能量获得装填 Buff | 10s | L358 |
| 连射核心 | 消耗 100 能量获得连射 Buff | 10s | L367 |
| 共生徽章 | 5 格射线检测生物并骑乘 | - | L392 |
| 皇家法杖 `royalvariations:royal_staff` | 触发原版皇家法杖右键效果 | - | L432 |
| 烟雾弹 `species:smoke_bomb` | 释放烟雾弹 | - | L460 |
| 魔术箱 `rainbow:wicked_package` | 烛心套餐 | - | L532 |
| 觉之瞳 | 开关 NBT `is_open` 状态 | - | L579 |
| 鸦羽骨哨 | 将使用者和使用前半径 8 格内的其他实体传送到使用者的个人维度，10 秒后各自返回进入前的位置 | - | L667 |
| 虚空蠕虫之眼 `alexsmobs:void_worm_eye` | 获得虚化效果（免疫伤害） | - | L705 |
| 天琴座 | 子菜单：鼓舞(抗性)/战曲(力量)/小奏(治疗)/终曲(伤害) | 1s | L716 |
| 重力核心 | 向上弹射 10 格 | - | L759 |
| 迷你月球 | 引力场：牵引(右键) / 推开(潜行右键)，附加 6 点伤害；区域特效 `mini_moon_aura` 期间玩家免疫伤害 | - | L771，护盾：[server_scripts/rainbow/mini_moon/main.js](server_scripts/rainbow/mini_moon/main.js) |
| 圣经 `rainbow:the_bible` | 圣经祈祷 | 90s | L828 |
| 烟花拳套 `minecraft:firework_rocket` | 烟花拳套冲刺：按 Fireworks Flight 等级冲撞击退，撞墙二次伤害 | - | 冲刺：L914，二次伤害：[startup_scripts/ForgeEvents/handleFireworkDash.js](startup_scripts/ForgeEvents/handleFireworkDash.js) |
| 死河 `rainbow:dead_river` | 消耗全部灵魂按优先级召唤幽灵（巨硕 3 灵魂 / 骑枪 2 / 普通 1） | 10s | L1043 |
| 捕梦网 `windswept:dream_catcher` | 切换观察者模式 3 秒后返回生存 | 10s | L1092 |
| 冰灯 `windswept:ice_lantern` | 冻结半径 4 格内生物 15 秒（排除施法者） | - | L1114 |
| 女巫坩埚 `mysticartifacts:witch_pot` | 清空末影箱中的喷溅/滞留药水，每 5 tick 朝准星投掷 1 瓶 | 30s | L1240 |
| 超级激素 `rainbow:super_hormone` | 恢复 1000 血量 + 全局时缓 50% + 迅捷 II + 金黄视角边框（20 秒） | - | L1340 |
| 烛心面具 `species:wicked_mask` | 按伪装生物 id 分发技能：灾厄使者(5s 追踪/普通导弹交替)、皇家僵尸(召唤 2 僵尸+chosen_victim)、皇家苦力怕(time_bomb+爆炸)、皇家末影人(凝视压制+末地沉重)、皇家骷髅(trapped)、潜伏者(死亡激光)、巨兽(召唤巨兽释放 OverPower 并观战 4s) | 10-60s | L1839 |
| 通灵卷轴 `rainbow:kuchiyosenojutsu` | 口寄用之术：召唤通灵卷轴并展开心理卷轴墙（复用 `global.summonPsychicScroll`） | - | L1994 |
| 紧急预案 `mysticartifacts:emergency_plan` | 吸收 16 格内最近玩家的饰品冷却 | - | L2149 |

> 已注册但技能已注释：韧性注射/狂怒注射（L88/L96）、幻灵之躯 `phantom_body`（L379）、闪电瓶 `bottled_lightning`（L1163）。技能轮盘标签见 [server_scripts/Tag.js](server_scripts/Tag.js) 的 `skillwheel:skills`（31 项）/ `skillwheel:skills_ui`（35 项）。

### 绝地潜兵 (Helldivers) 系统

独立的技能系统，网络包 `helldivers` 触发，专用于动作类技能饰品。

> 实现：[server_scripts/curios_skill_system/Helldivers.js](server_scripts/curios_skill_system/Helldivers.js)

| 技能饰品 | 效果 | 代码行 |
|----------|------|--------|
| `rainbow:fire_magic` | 火遁·豪火灭却，持续 40 tick 发射 Scorcher 火焰投射物（DungeonNowLoading 集成） | L108-L121 |

### 迷你Boss系统

**触发条件：** 玩家幸运值 ≤ 0 时攻击生物（驯服生物除外），概率触发

> 实现：[server_scripts/mini_boss_system/main.js](server_scripts/mini_boss_system/main.js)，词条效果：[server_scripts/mini_boss_system/effects.js](server_scripts/mini_boss_system/effects.js)，伤害词条：[startup_scripts/mini_boss_system/damage.js](startup_scripts/mini_boss_system/damage.js)，AI：[server_scripts/mini_boss_system/IA.js](server_scripts/mini_boss_system/IA.js)，战利品：[server_scripts/mini_boss_system/loot.js](server_scripts/mini_boss_system/loot.js)，黑名单：[server_scripts/mini_boss_system/blacklist.js](server_scripts/mini_boss_system/blacklist.js)

**触发逻辑：** 玩家攻击时检测幸运值，幸运为负时按 `|幸运|/100` 概率把被打实体转化为迷你Boss（驯服生物/真 Boss `fieldguide:bosses` 标签/实体黑名单免疫转化），随机抽取 1-4 次词条（去重，词条黑名单过滤）并为每个词条随机掷等级，生命值 x3，并施加 `mini_boss_creeper_armor` UV 特效作为红色油漆层标识（Dyeing 清理白名单）。词条由 Jade 信息栏金色标题 + 逐行着色显示（等级 > 1 追加罗马数字，如 挖掘II）

**词条系统（17 种，含等级）：** 等级存储于 `persistentData.POWER_LEVELS`（key→等级）与 `_mb_lvl_<key>`，Jade 信息栏显示金色"✦ 迷你Boss ✦"标题 + 逐行词条（专属符号+标签），颜色随等级提升（aqua 低级 → yellow 过半 → red 满级），等级 > 1 追加金色罗马数字；标签/等级范围经 `global` 共享，`/reload` 即可更新显示

| 词条 | 等级 | 效果 |
|------|------|------|
| 自愈 (Regenerate) | 1-5 | 每 20 tick 回血 2×等级 点（2~10 点） |
| 援军 (Reinforce) | 1-3 | 召唤等级数只同种生物（1~3 只） |
| 领袖 (Leader) | 1 | 每 40 tick 给周围同种生物上 buff |
| 挖掘 (Dig) | 1-2 | 自动挖掘路径上的障碍方块，挖掘耗时 ÷ 等级（2 级速度翻倍） |
| 隐匿 (Stealth) | 1 | 无目标时持续隐身 |
| 演化 (Evolve) | 1 | 按实体类型分化：爬行者远距离弹跳突进（6~40格，2秒冷却）；蜘蛛每15s在目标位置放蜘蛛网；骷髅获得永久速度II；女巫每10s随机投掷额外负面喷溅药水（缓速/虚弱/中毒/剧毒/瞬间伤害）；史莱姆体型+1 且血量随体型增大后再×3 |
| 吸血 (Drain) | 1 | 造成伤害的 50% 恢复自身（受适应词条免疫的攻击不回血） |
| 寄生 (Parasite) | 1-3 | 受到攻击时召唤等级数只蠹虫并仇恨攻击者（40 tick 冷却），召唤物不参与迷你Boss转化 |
| 适应 (Adapt) | 1-2 | 记录伤害类型；重复命中已记录类型时将伤害值设为 0；记录容量 = 等级，记录满后不再记录、不覆盖 |
| 自爆 (Explode) | 1-5 | 死亡后产生强度 等级×5 的爆炸（破坏方块、不点火） |
| 缴械 (Disarm) | 1-5 | 攻击时按 等级×5% 概率卸载目标盔甲与主副手物品为掉落物（40 tick 拾取延迟，创造/旁观玩家免疫） |
| 重装 (HeavyArmor) | 1-5 | 转化时获得 等级×5 护甲加成（追加基础值，随 NBT 持久化） |
| 驱散 (Dispel) | 1-5 | 攻击时按 等级×5% 概率清除目标的正面药水效果 |
| 暗影 (Shadow) | 1 | 伤害加成 = 15 - 攻击者所处亮度（全暗 +15，全亮 +0） |
| 刺客 (Assassin) | 1-5 | 攻击者隐身时伤害加成 = 等级×2（5级 = 10） |
| 刚性 (Rigidity) | 1 | 受击伤害低于 15 点减少 80%，高于 15 点增加 80%，恰好 15 点不变 |
| 狂怒 (Fury) | 1 | 血量越低伤害越高，加成比例 = 1 - 当前血量/最大血量，最大 +100% |

> 等级范围配置：`POWER_LEVEL_RANGE`（[server_scripts/mini_boss_system/main.js](server_scripts/mini_boss_system/main.js)），未列出的词条默认 1 级

> 黑名单配置：[server_scripts/mini_boss_system/blacklist.js](server_scripts/mini_boss_system/blacklist.js) —— `MB_ENTITY_BLACKLIST` 实体黑名单（命中 id 模式的实体不参与转化，无词条/血量加成/外观/掉落，支持 `'create:*'` 命名空间通配）；`MB_POWER_BLACKLIST` 词条黑名单（按实体 id 禁止抽取指定词条，键 `'*'` 全局禁用，词条被全部禁用的实体视同实体黑名单）。负幸运受击与血月生成两条路径共用，`/reload` 生效（仅影响新转化）

> 战利品表 `rainbow:mini_boss_extra`：[server_scripts/mini_boss_system/loot.js](server_scripts/mini_boss_system/loot.js)（钻石/绿宝石/金锭/铁锭/经验瓶/末影珍珠/黑曜石/超精密构件/奇迹物质/下界合金碎片）

### 血月事件（MoonJS）

主世界每八天的满月夜（世界时间 12000 至次日 0 刻）有 50% 概率触发血月；触发的血月中有 25% 为虫子血月（寄生月），概率结果按游戏日缓存，避免同一夜重复抽取。未触发时保持原月相，天亮后结束自动事件。MoonJS 同步对应月亮贴图和环境染色；血月期间玩家无法睡觉。仅血月时**自然生成**的敌对怪物获得现有迷你 Boss 词条、等级、血量和外观；刷怪笼、命令召唤及存档重新加载的怪物不参与。已有其他 MoonJS 事件时不会覆盖它。

管理员输入 `/bloodmoon` 可立即在主世界手动触发血月（权限等级 2）；正常时间流逝下持续到下一次天亮。从其他维度或控制台执行也作用于主世界，手动触发会替换当前月亮事件。

入口：[startup_scripts/blood_moon/main.js](startup_scripts/blood_moon/main.js)、[server_scripts/blood_moon/main.js](server_scripts/blood_moon/main.js)；贴图：[assets/rainbow/textures/moon/blood.png](assets/rainbow/textures/moon/blood.png)。启用前需重启游戏或服务端，客户端需加载资源贴图；游戏内视觉、睡眠和实体生成行为仍需实测。

### 炮击标定系统 (CBC)（已注释停用）

信标球 `rainbow:cannon_targeter` 与炮兵电台 `rainbow:artillery_radio` 组成的 CBC（Create Big Cannons）火炮标定系统已整项注释停用（2026-11-25）：物品、方块、目标实体、声音事件注册与 tooltip 均不再生效，服务端/客户端脚本保留供后续恢复；电台模型、贴图与音效已迁移至 BackroomRoguelike 的撤离方块 `backroomroguelike:extraction_point`，对应语言项已清理。

> 服务端（已注释）：[server_scripts/cannon_target/main.js](server_scripts/cannon_target/main.js)
> 客户端渲染（已注释）：[client_scripts/cannon_target/main.js](client_scripts/cannon_target/main.js)
> 设计文档：[docs/superpowers/specs/2026-09-04-cannon-target-design.md](docs/superpowers/specs/2026-09-04-cannon-target-design.md)

- **当前状态：** 两个物品/方块不再注册，目标实体与电台声音事件不再注册；右键绑定、投掷开火、电台扫描与 tooltip 均不执行。`startup_scripts` 改动需完整重启游戏后生效。
- **原实现（已注释）：** 单炮绑定（潜行右键 `createbigcannons:cannon_mount` / `fixed_cannon_mount`）与电台齐射（潜行右键炮兵电台，调度 16×1×16 范围内已组装火炮）两种互斥模式；普通右键抛出目标实体 `rainbow:cannon_target_marker`（0.99 空气阻力 + 0.03/tick 重力），停止/落地/碰实体/超时 200 tick 时结算开火。
- **原瞄准结算：** `cannonTargetApplyAim` 区分固定底座（±45° 剪切板偏移）与垂直底座（原值），同步 pitch/yaw 后 `tryFiringShot()`。
- **原关键全局函数：** `global.cannonTargetMath`（纯数学接口）、`global.cannonRadioTick`（电台每秒扫描）、`global.cannonTargetMarkerTick`（目标实体 tick）。
- **原音效：** 电台右键播报火炮数量时播放 `rainbow:voice.artillery_radio` 无线电静电音。
- **配套数据包（保留生效）：** [data/createbigcannons/](data/createbigcannons/) 将 13 种大口径炮弹 entity_damage 改为 10 亿（忽略无敌/护甲、爆炸威力 28，命中秒杀），机炮弹药保留低伤害

### 先驱者动力剑（已注释停用）

`rainbow:power_sword` 的注册、技能、攻击逻辑、属性加成、模型属性、tooltip、战利品掉落及相关常量均已注释停用；模型、贴图、动画与语言项保留供后续恢复。

> 实现：[server_scripts/power_sword/main.js](server_scripts/power_sword/main.js)
> 攻击收场：[startup_scripts/ForgeEvents/handleAttackWeapon.js](startup_scripts/ForgeEvents/handleAttackWeapon.js)

- **当前状态：** 物品不再注册，技能事件、右键、tick、攻击分支与 tooltip 均不执行；`startup_scripts` 改动需要完整重启游戏后生效。
- **原实现（已注释）：** 右键写 NBT `DecompositionField` / `DecompositionFieldUntil`（200 tick），经 `GeoItem.getOrAssignId` 触发 GeckoLib 三段动画；攻击消耗持续时间，到期或耗尽后进入 40 秒冷却。
- **资源保留：** `assets/rainbow/models`、`assets/rainbow/textures`、`assets/rainbow/geo`、`assets/rainbow/animations` 与 `assets/rainbow/lang` 中相关文件未删除。

### 圣遗物镶嵌与元素觉醒 (wooden_sword_inlay)

`rainbow:relic` 在铁砧中每次消耗 1 个 `rainbow:miracle`，最多镶嵌 5 次，每次随机获得 1 条属性加成；木剑不参与。

> 配置：[startup_scripts/wooden_sword_inlay/config.js](startup_scripts/wooden_sword_inlay/config.js)
> 实现：[startup_scripts/wooden_sword_inlay/main.js](startup_scripts/wooden_sword_inlay/main.js)
> 物品提示：[client_scripts/tooltips.js](client_scripts/tooltips.js)
> 觉醒验证：[tests/relic_element_awakening.test.cjs](tests/relic_element_awakening.test.cjs)

- **镶嵌入口：** `AnvilUpdateEvent` 左槽圣遗物 + 右槽奇迹物质 → 产出多一次镶嵌的圣遗物（保留原 NBT/改名），`materialCost = 1`，经验等级默认 5/10/15/20/25
- **随机规则：** 从 `global.WOODEN_SWORD_INLAY_CONFIG.attributes` 随机抽 1 个属性，并在 `[min, max]` 内按 `step` 取值（9 个属性：暴击率/暴击伤害/护甲/攻击伤害/最大生命/盔甲穿透/受到治疗/经验增益/攻击击退，允许重复叠加）
- **结果一致性：** 首次镶嵌由服务端写入 `RainbowInlaySeed`；随机值由 `(种子, 槽位下标)` 决定，客户端与服务端预览一致，不会重 roll
- **元素觉醒：** 第五次镶嵌把五条词条的属性 ID 和数值计算成固定的水/岳/风/雷/泽/火/地/天元素，写入 `RainbowRelicElement`；旧满镶嵌圣遗物缺少该键时可按词条补算
- **属性生效：** Curios 回调读取 `RainbowInlayCount` / `RainbowInlay{n}Attr` / `RainbowInlay{n}Val`；修饰符 UUID 同时包含 Curios 槽位与词条下标，允许多件圣遗物词条叠加
- **提示：** 圣遗物 tooltip 显示词条、觉醒元素及同元素 4/5 件加成

### 基因系统（已注释停用）

> 当前状态：已停用（2026-11-27）。仍在加载的 3 个文件已整文件注释；`gene_logic.js`、`interaction.js` 与客户端 Jade 原本已是整段块注释。
> 启动配置（已注释）：[startup_scripts/gene_system/config.js](startup_scripts/gene_system/config.js)
> 启动逻辑（已注释）：[startup_scripts/gene_system/main.js](startup_scripts/gene_system/main.js)
> 基因逻辑（已注释）：[server_scripts/gene/gene_logic.js](server_scripts/gene/gene_logic.js)
> 基因交互（已注释）：[server_scripts/gene/interaction.js](server_scripts/gene/interaction.js)
> 物品事件（已注释）：[server_scripts/gene_system/IItemEvents.js](server_scripts/gene_system/IItemEvents.js)

- **停用范围：** `global.EntityGenePool` / `global.GeneEffectMap` 不再定义；实体生成与繁殖不再写入 `entity_gene`，`rainbow:amber_bee` 右键不再写入 `extracted_gene`。
- **恢复方式：** `config.js`、`main.js` 删除每行开头的 `// [GENE_SYSTEM_DISABLED] `；`IItemEvents.js` 去掉新增的整段 `/* ... */`；`gene_logic.js`、`interaction.js`、`client_scripts/gene/JadeEvents.js` 去掉原有块注释，然后完整重启客户端。
- **保留项：** `rainbow:amber_bee` 的物品注册、配方与 tooltip 未删除；tooltip 对 `global.GeneEffectMap` 已有空值保护，无基因 NBT 时显示“无基因信息”。

### 宠物/佣兵驯服系统（第四条参考，已完整停用）

> 当前状态：已停用。4 个实现文件已保留并整文件注释，方便恢复；`main.js` 仅保留说明，不负责关闭系统。
> 启动实现（已注释）：[startup_scripts/pet_system/MobTameStartup.js](startup_scripts/pet_system/MobTameStartup.js)
> 服务端实现（已注释）：[server_scripts/pet_system/MobTameServer.js](server_scripts/pet_system/MobTameServer.js)
> Jade 启动/客户端实现（已注释）：[startup_scripts/pet_system/JadeEvents.js](startup_scripts/pet_system/JadeEvents.js)、[client_scripts/pet_system/JadeEvents.js](client_scripts/pet_system/JadeEvents.js)

- **停用范围：** 右键驯服、装鞍、坐下/跟随、AI 目标、骑乘控制、Jade 所有者数据 provider 与客户端 `[召唤物]` 标签均已注释。
- **恢复方式：** 使用备份或去掉每行开头的 `// [PET_SYSTEM_DISABLED] `；不要只改 `main.js`，KubeJS 6 会递归加载同目录脚本。
- **加载要求：** `server_scripts` 可执行 `/kubejs reload server_scripts`；`startup_scripts` 与 `client_scripts` 需要重启客户端才完全生效。
- **静态检查：** 4 个实现文件 `node --check` 通过；未注释的 `ItemEvents.entityInteracted`、`EntityEvents.spawned`、`EntityEvents.hurt`、`EntityJSEvents.addGoalSelectors`、`EntityJSEvents.modifyEntity`、`JadeEvents.on*` 注册为 0。游戏内行为尚未实测。
- **非本系统残留：** 其他脚本中的 `OwnerName` 逻辑（召唤/友军判断/大师球回收/佣兵无掉落等）未改动，不属于第四条参考的 `pet_system`。

### 共生徽章系统

> 启动：[startup_scripts/SymbiosisBadge_Startup.js](startup_scripts/SymbiosisBadge_Startup.js)
> 服务器：[server_scripts/SymbiosisBadge_Server.js](server_scripts/SymbiosisBadge_Server.js)
> 技能：[server_scripts/curios_skill_system/Skillwheel.js#L434-L471](server_scripts/curios_skill_system/Skillwheel.js#L434-L471)

- **物品：** `rainbow:ccb`
- **功能：** 5 格射线检测生物并骑乘（凋灵/末影龙除外）
- **属性加成：** 坐骑获得 +20 最大生命值 / +10 护甲 / +5 攻击
- **仇恨跟随：** 骑乘时攻击目标，坐骑自动对目标产生仇恨

### 面具系统

> 启动：[startup_scripts/mask/ForgeEvent.js](startup_scripts/mask/ForgeEvent.js)
> 生物 Tick：[server_scripts/mask/MobTick.js](server_scripts/mask/MobTick.js)
> 生物技能：[server_scripts/mask/MobSkill.js](server_scripts/mask/MobSkill.js)

处理面具生物的行为逻辑和技能释放。

### 后室 (Backrooms) 系统

**当前接入：** BackroomRoguelike 1.0.0，正式维度 `backroomroguelike:backroom`。进入、20 分钟结算、死亡惩罚和撤离由模组负责；旧 KubeJS 后室入口和维度脚本已移除。

> 追猎者入口与配置：[server_scripts/backroom/main.js](server_scripts/backroom/main.js)
> 行为测试：[tests/backroom_hunters.test.cjs](tests/backroom_hunters.test.cjs)

- **生成：** 默认按玩家本局独立计时，进入满 5 分钟后首次检查，之后每 5 分钟检查一次；每人最多 1 只突变凋灵骷髅。失败的生成检查到下个周期再重试。
- **追踪：** 每个 5 分钟周期前 3 分钟为袭击期，每秒寻路；其余时间每 30 秒寻路，速度 1.2。平静期保留原生近距离战斗 AI，不代表无敌或停战。
- **安全与清理：** 在玩家水平距离 32～40 格的已加载区块内，按实体完整碰撞箱和脚底支撑寻找生成点；仅管理本功能标记实体。撤离、死亡、超时和离线后清理，未加载的旧实体在重新加载时验证并拒绝入场。
- **持久化：** `/reload` 和正常存档重启保留本局状态；未加载的追猎者继续占用名额，防止重复生成。不强制加载追猎者所在区块。
- **配置：** 本功能参数集中在入口顶部 `BACKROOM_HUNTERS`；`clock: 'run'` 与模组真实时间倒计时一致，改为 `'dimension'` 可使用旧版共享维度 tick 时钟。创造/旁观模式和无有效本局的玩家不触发。
- **调试日志：** 将入口顶部的 `debug: false` 改为 `debug: true`，执行 `/reload` 后在 `logs/kubejs/server.log` 搜索 `[后室追猎者][调试]`。记录脚本加载、每秒运行与玩家计时、跳过原因、生成及安全检查结果、阶段切换、寻路返回值、实体入场、死亡和离线清理；`false` 关闭这些运行日志，异常日志仍按原有限流规则输出。
- **验证：** `node --test tests/backroom_hunters.test.cjs` 仅验证事件替身行为；修改后执行 `/reload`、`/kubejs errors`，并在游戏中验证生成、寻路、原生攻击、两玩家错开开局、区块卸载及撤离/重连。尚无游戏实测结果。

**战利品房间：** 由模组房间模板中的箱子提供；此追猎者脚本不注册旧版战利品表。

### 副本/悬赏实例系统（傻子村民悬赏，ApricityUI）

傻子村民（职业 `minecraft:nitwit`）右键打开 ApricityUI 悬赏板，随机展示至多 5 项巨龙讨伐委托；接取后获得「悬赏委托书」，主手右键查看目标坐标，进入目标 16 格内再次右键生成一次性 GatewaysJS 传送门。旧委托书保留原 ID 和贴图，物品提示会读取当前委托。

- [悬赏配置与委托书注册](startup_scripts/bounty_system/)
- [悬赏事件、坐标筛选与传送门](server_scripts/bounty_system/)
- [客户端网络桥接](client_scripts/bounty_system/main.js)
- [ApricityUI 悬赏板页面](../apricity/bounty/board.html)
- [悬赏猎人进度](data/rainbow/advancements/combat/bounty.json)

### GUIJS 演示方块（已停用）

单格箱、迷你熔炉、红石机器和 JS 木桶的菜单、演示命令、烧制和数值更新均已停用。原有方块和容器槽位仍注册，以便读取旧存档。

- [单格箱与迷你熔炉](startup_scripts/guijs_custom_guis.js)
- [红石机器、JS 木桶与管理面板](startup_scripts/guijs_full_demo.js)
- [服务端示例](server_scripts/guijs_examples.js)和[演示命令](server_scripts/guijs_full_demo.js)

### 蜂群系统

> 实体事件：[server_scripts/bee_like/EntityEvents.js](server_scripts/bee_like/EntityEvents.js)
> 物品事件：[server_scripts/bee_like/ItemEvents.js](server_scripts/bee_like/ItemEvents.js)
> Jade 启动：[startup_scripts/bee_like/JadeEvents.js](startup_scripts/bee_like/JadeEvents.js)
> Jade 客户端：[client_scripts/bee_like/JadeEvents/JadeEvents.js](client_scripts/bee_like/JadeEvents/JadeEvents.js)

蜜蜂相关实体事件和物品交互。

### 温度系统

> 实现：[server_scripts/temperature.js](server_scripts/temperature.js)

封装了两个温度测量函数到全局对象：
- **`global.getTideRawTemperature(pos, level)`** - 获取 Tide 气候计原始温度（约 `-1..1`），与 `TideUtils.getTemperatureAt()` 同源
- **`global.getTideTemperatureCelsius(pos, level)`** - 用原始温度计算摄氏度，不读取客户端华氏配置
- **`global.getTideTemperature(player, level)`** - 获取格式化后的 Tide 气候计摄氏温度
- **`global.getOreganizedHeatLevel(player)`** - 获取 Oreganized 温度计热度等级 (0-8)，使用 `ThermometerItem.ambientMeasurement()`

### 潮湿系统

> 启动端事件入口：[startup_scripts/weather_wetness/main.js](startup_scripts/weather_wetness/main.js)
> 服务端时间轮：[server_scripts/weather_wetness/main.js](server_scripts/weather_wetness/main.js)

雨淋或入水使生物获得 3 秒 `cataclysm:wetness`（时长 60 tick、等级 0、隐藏粒子但保留 HUD 图标），已有剩余超过 40 tick 时不重复附着。

- **入水/离水（事件驱动）：** 启动端监听 MoreCallback `LivingEnterWaterEvent` / `LivingLeaveWaterEvent`（服务端 `LivingEvent`，只传 entity）并转发到 `global.wetnessOnEnterWater` / `wetnessOnLeaveWater`；入水立即附着并转入 40 槽水中续期轮（同时移出雨轮），离水只取消续期、不主动移除效果，让已有潮湿自然衰减（主世界实体回到雨轮，雨中仍可由雨水续期）。仅 `isInWater()` 触发，排除岩浆与 Forge 自定义流体。
- **雨天（40 槽稳定错峰）：** 主世界干燥生物按实体 id 稳定分 40 桶，仅在主世界 `isRaining()` 时逐 tick 处理一个槽位；WetAD1448 阶段 D 起雨槽热路径通过 MoreCallback `EntityEnvironmentQuery` 以 `FLAG_ALL` 一次批量取得有效性、维度、水状态与实际 `isRainingAt`（查询内部对同次查询的同方块坐标共享 `isRainingAt` 结果），不再在 JS 中逐实体调用坐标/雨水检测。其他维度完全不查雨，晴天不遍历干燥生物。玩家头部装备槽非空时遮雨，但水中仍会湿润；非玩家头饰不遮雨。
- **双轮互斥（WetBTuned）：** 水中轮只收水中实体（任意维度续期），雨轮只收主世界且不在水中的实体；水中实体不会同时留在雨轮被重复检测。入水/离水事件负责在两轮间迁移，槽位处理兜底自愈（漏掉离水事件→移出水中轮并回雨轮；漏掉入水事件→转入水中轮并立即附着）。水槽批量查询使用 `FLAG_WATER`（有效性+跨维度水状态，参考维度取主世界/回退服务端首个维度）；雨槽热路径迁移由 `FLAG_ALL` 的水状态位判定。
- **生命周期与重建：** 启动端监听 `EntityJoinLevelEvent`、`EntityLeaveLevelEvent`、`LivingDeathEvent`、`PlayerEvent$PlayerChangedDimensionEvent`、`LevelEvent$Unload` 并转发；覆盖水中出生、跨维度、卸载/死亡与维度卸载清理。脚本加载或 `/reload` 后首次 tick 一次性扫描当前世界重建时间轮，`ServerEvents.unloaded` 清空引用并清理批量源批次/查询批次、重置查询器与计数；时间轮处理时兜底移除死亡/失效/已离水/非主世界条目，避免引用泄漏。
- **冻结与兼容：** `global.isWet` / `global.removeWetness` 保持原接口，冻结消耗潮湿；冻结中禁止重新附着，解冻后由时间轮下一次槽位及时恢复。所有元素反应与冻结潮湿系数逻辑不变。
- **与实体着火互相抵消：** 带潮湿的实体每 tick 经独立监视集合 `wetnessFireWatch`（只收录已附着潮湿的实体，无潮湿零开销；记录预计到期 tick 惰性清理）检查一次；同时存在潮湿与着火时按剩余时长做减法 `c = min(湿润剩余 tick, 剩余火 tick)`，两侧各减 `c`：着火归零走 `global.extinguishEntityFire`（清 MoreFire 自定义火焰并清零 `remainingFireTicks`，接口不可用时回退直接清零），潮湿归零移除效果；只有一侧归零时另一侧保留差值（潮湿被削短时保留原等级/环境/可见性/图标参数重新附着）。潮湿归零后再次被雨/水打湿可继续抵扣剩余着火。实体死亡/离开世界/维度卸载/`global.removeWetness` 会清理监视条目。逐 tick 逻辑由 `weather-wetness-fireCancel` 埋点统计；专项测试：`tests/wetness_fire_cancel.test.cjs`。
- **批量查询接入（WetAD1448 阶段 D）：** 每槽维护一个独立 `EntityEnvironmentBatch` 源批次，与轮内记录严格同序；热路径用 `queryBatch.copyFrom(sourceBatch)` 一次性转入查询批次后调用 `EntityEnvironmentQuery.query(...)`，每次查询仍会清空查询批次并复用覆盖同一结果对象，脚本只在本次槽位内按索引立即读取，不跨查询/跨 tick 保存结果。水槽用 `FLAG_WATER`，雨槽用 `FLAG_ALL`；Java 查询容器只做通用有效性/维度/水/雨检测，冻结、头盔、药水、时间轮与所有潮湿业务仍在 KubeJS。查询类缺失、查询异常或结果长度不一致时会明确记录日志并停止该槽热路径处理，不静默退回逐实体检测。首次真正执行批量查询时各输出一次 `[潮湿] 批量环境查询已生效(water/rain)` 低频日志（含 flags/entities/queries），并可通过 `global.wetnessBatchReport()` 查看 `ready/waterQueries/rainQueries/entitiesQueried/failures/unavailableEvents` 等运行计数。
- **性能埋点与热点写法：** 保留 `weather-wetness-serverTick` 总耗时埋点，含 `weather-wetness-rebuild`、`weather-wetness-water-slot`、`weather-wetness-rain-slot` 子埋点；无水中实体且无雨天工作时提前返回。槽位业务循环内联冻结/头盔/效果读取/附着，桶内记录用实体 id 缓存键/槽位/是否玩家/冻结能力；环境判定整体交给 MoreCallback 批量查询，维度校验在 Java 内使用 `ResourceKey.equals`（避免逐实体字符串转换），冻结能力入桶时探测一次（生产冻结接口下热循环直接读取 `tide$isFrozen`，其余环境回退 `global.isFrozen`）。专项测试：`tests/weather_wetness.test.cjs`。
- **独立分段诊断（默认关闭）：** 模块常量 `WETNESS_DIAG_DEFAULT_ENABLED = false` 默认不采样、不调用任何计时函数；禁用态热路径函数内不含任何分段判断/计时，且不改动 `weather-wetness-*` 埋点边界。开启后走独立诊断路径，批量查询按槽记为 `envQuery`，采样记录分段为 `resultRead`/`helmet`/`freeze`/`effectRead`/`attach`/`maintenance`，独立存放于 `global.wetnessDiagReport()`（对象）与 `global.wetnessDiagLog()`（日志）。启用：临时将常量改为 `true` 并 `/reload` 或重启（或由脚本调用 `global.wetnessDiagSetEnabled(true)`），采样后 `global.wetnessDiagLog()` 查看、`global.wetnessDiagReset()` 清零；复原：改回 `false` 并 `/reload`（或 `global.wetnessDiagSetEnabled(false)`），确认 `global.wetnessDiagIsEnabled()` 为 `false`。

### 弓箭系统

> 服务端 Tick：[server_scripts/bow/PlayerTick.js](server_scripts/bow/PlayerTick.js)
> 客户端渲染：[client_scripts/bow/render.js](client_scripts/bow/render.js)

- **拉弓进度条：** 服务端每 2 tick 发送拉弓进度，客户端在准心下方渲染渐变色进度条（红→黄→绿）
- **满弓音效：** 满弓时播放 UI 音效

### 潜行系统 (StealthAPI)

> 启动端（统一读取）：[startup_scripts/stealth_system/main.js](startup_scripts/stealth_system/main.js)
> 服务端（网络同步）：[server_scripts/stealth_system/main.js](server_scripts/stealth_system/main.js)
> 客户端（黑边视角）：[client_scripts/stealth_system/main.js](client_scripts/stealth_system/main.js)

- **状态源：** StealthAPI 在玩家 persistentData 维护 `isStealth`（StealthTargetHandler 监听 LivingChangeTargetEvent 被索敌时立即置 false，StealthTracker 每 20 tick 扫描无目标时恢复 true，缺失默认 true）
- **统一读取：** `global.getStealthState(entity)` 供 `rainbow:clawofhorus`（隐匿时暴击加成）与 `rainbow:ender_air`（隐匿时按护甲数加伤）使用，缺失 key 时默认 true 与 StealthData 语义一致
- **网络同步：** 服务端每 5 tick 检测状态变化，变化时通过 `stealth_sync` 通道推送给客户端（≤0.25s 感知延迟）
- **潜行视角：** 客户端 `isStealth=true` **且按住潜行键(Shift)** 时在屏幕四周叠加黑色渐变黑边（Painter gradient，边缘不透明度 59%、厚度 16%），被索敌或松开潜行时平滑淡出

### 伤害系统

一套完整的伤害处理管线（大部分集中在 [startup_scripts/ForgeEvents.js](startup_scripts/ForgeEvents.js)），包含以下子模块：

> 入口：[startup_scripts/ForgeEvents/main.js](startup_scripts/ForgeEvents/main.js)
> 主事件：[startup_scripts/ForgeEvents.js](startup_scripts/ForgeEvents.js)

| 文件 | 功能 | 实现位置 |
|------|------|----------|
| `customAttributeDamage.js` | 自定义属性伤害计算 | [startup_scripts/ForgeEvents/customAttributeDamage.js](startup_scripts/ForgeEvents/customAttributeDamage.js) |
| `handleBackstabDamage.js` | 背刺判定（最高优先级）：佩戴暗杀短刀 + 隐匿状态 + 背面攻击伤害×1.2，联动泣血之刃回血 | [startup_scripts/ForgeEvents/handleBackstabDamage.js](startup_scripts/ForgeEvents/handleBackstabDamage.js) |
| `handleCuriosEffects.js` | 攻击者饰品特效：冰茶/曼巴之力按速度值增伤（其余旧逻辑已注释） | [startup_scripts/ForgeEvents/handleCuriosEffects.js](startup_scripts/ForgeEvents/handleCuriosEffects.js) |
| `handleWeaponEffects.js` | 武器效果处理 | [startup_scripts/ForgeEvents/handleWeaponEffects.js](startup_scripts/ForgeEvents/handleWeaponEffects.js) |
| `handleNonPlayerDamage.js` | 非玩家伤害处理 | [startup_scripts/ForgeEvents/handleNonPlayerDamage.js](startup_scripts/ForgeEvents/handleNonPlayerDamage.js) |
| `handleCoreCharging.js` | 核心充能处理（装填/连射核心 + 狂怒面具 FuryDamage 充能） | [startup_scripts/ForgeEvents/handleCoreCharging.js](startup_scripts/ForgeEvents/handleCoreCharging.js) |
| `handleAttackCurios.js` | 攻击饰品效果：末影之握（MoreFire 末影火 `endergetic:ender_fire` 3s）/ 生灵之触（MoreFire 生灵火 `dungeonsdelight:living_fire` 3s）/ 天秤座（交换双方药水效果） | [startup_scripts/ForgeEvents/handleAttackCurios.js](startup_scripts/ForgeEvents/handleAttackCurios.js) |
| `handleAttackWeapon.js` | 攻击武器效果：泰拉刃（power 1-4）；动力剑已注释停用 | [startup_scripts/ForgeEvents/handleAttackWeapon.js](startup_scripts/ForgeEvents/handleAttackWeapon.js) |
| `handleBigStomach.js` | 大胃袋：任务完成（bs_done）后消耗饱和度抵消伤害 | [startup_scripts/ForgeEvents/handleBigStomach.js](startup_scripts/ForgeEvents/handleBigStomach.js) |
| `handleDespairInsigniaDeath.js` | 极限证章：佩戴者造成的全部伤害降低50% | [startup_scripts/ForgeEvents/handleDespairInsigniaDeath.js](startup_scripts/ForgeEvents/handleDespairInsigniaDeath.js) |
| `handleFireworkDash.js` | 烟花拳套冲刺：击退 + 撞墙二次伤害（`FireworkDashImpact*` NBT） | [startup_scripts/ForgeEvents/handleFireworkDash.js](startup_scripts/ForgeEvents/handleFireworkDash.js) |
| `handleFreezeEffects.js` | 冻结机制：体积阈值 × Tide 温度系数（0.65..1.35）× 潮湿系数（0.9，与温度独立，不封顶）→ 蓝冰 UV + `freezeEntityForTicks`（阈值/6）；只保留原版细雪免疫，Boss 不再额外免疫 | [startup_scripts/ForgeEvents/handleFreezeEffects.js](startup_scripts/ForgeEvents/handleFreezeEffects.js) |
| ~~`handleItemAttributeModifier.js`~~ | 饕餮之锅已迁移至 MysticArtifacts；旧“已食用食物数（foodnumber）→ 攻击伤害”逻辑注释保留 | [startup_scripts/ForgeEvents/handleItemAttributeModifier.js](startup_scripts/ForgeEvents/handleItemAttributeModifier.js) |
| `handleProjectileIFrame.js` | 弹射物无敌帧重置（EXCLUDE_PLAYER=true，三类黑名单） | [startup_scripts/ForgeEvents/handleProjectileIFrame.js](startup_scripts/ForgeEvents/handleProjectileIFrame.js) |
| `handleUnholyCross.js` | 亵渎十字架：佩戴者造成伤害后额外造成一次 1 点真实伤害（自定义伤害类型 `rainbow:unholy_cross`，独立伤害实例） | [startup_scripts/ForgeEvents/handleUnholyCross.js](startup_scripts/ForgeEvents/handleUnholyCross.js) |
| `onPlayerDamaged.js` | 玩家受伤：动能核心（species:kinetic_core）受伤时 AOE 半径 7 | [startup_scripts/ForgeEvents/onPlayerDamaged.js](startup_scripts/ForgeEvents/onPlayerDamaged.js) |
| `onNonPlayerDamaged.js` | 非玩家受伤：驯服马受到的伤害传导给主人 | [startup_scripts/ForgeEvents/onNonPlayerDamaged.js](startup_scripts/ForgeEvents/onNonPlayerDamaged.js) |
| `onPlayerHurt.js` | 玩家受伤事件 | [startup_scripts/ForgeEvents/onPlayerHurt.js](startup_scripts/ForgeEvents/onPlayerHurt.js) |
| `onNonPlayerHurt.js` | 非玩家受伤事件 | [startup_scripts/ForgeEvents/onNonPlayerHurt.js](startup_scripts/ForgeEvents/onNonPlayerHurt.js) |
| `onEntityHurt.js` | 实体受伤事件 | [startup_scripts/ForgeEvents/onEntityHurt.js](startup_scripts/ForgeEvents/onEntityHurt.js) |
| `onBeforePlayerHurt.js` | 玩家受伤前事件 | [startup_scripts/ForgeEvents/onBeforePlayerHurt.js](startup_scripts/ForgeEvents/onBeforePlayerHurt.js) |
| `onBeforeNonPlayerHurt.js` | 非玩家受伤前事件 | [startup_scripts/ForgeEvents/onBeforeNonPlayerHurt.js](startup_scripts/ForgeEvents/onBeforeNonPlayerHurt.js) |
| `onBeforeNonEntityHurt.js` | 非实体受伤前事件 | [startup_scripts/ForgeEvents/onBeforeNonEntityHurt.js](startup_scripts/ForgeEvents/onBeforeNonEntityHurt.js) |
| `ForgeEvent.js` | 通用 Forge 事件 | [startup_scripts/ForgeEvents/ForgeEvent.js](startup_scripts/ForgeEvents/ForgeEvent.js) |

**核心 ForgeEvent 新增机制：** [startup_scripts/ForgeEvents.js](startup_scripts/ForgeEvents.js)

| 机制 | 说明 |
|------|------|
| 霜冻镐加速 | 挖掘硬度 > 5 的方块时挖掘速度 x16 |
| 背刺判定 | 佩戴 `rainbow:assassination_dagger` 的玩家在隐匿状态（`global.getStealthState`）+ 复用 FarmersDelight `BackstabbingEnchantment.isLookingBehindTarget`（背面±60°锥形）时伤害×1.2；未佩戴者不触发；装备泣血之刃额外恢复背刺伤害 50% 血量 |
| 决斗剑 | 按目标 UUID 记录当前目标；连续攻击同一目标伤害 ×1.5，被动闪避回血 4 点，极限闪避获得力量 I 3 秒 |
| 邪恶面具 | 依据生物血量/武器类型动态增加属性，非同类怪物不主动攻击 |
| ~~饕餮之锅~~ | 已迁移至 MysticArtifacts，现由 mod 的 `ItemAttributeModifierEvent` 处理 |
| 群系之剑 | 已收集群系数 > 0 时攻击附加百分比伤害（物品注册已注释，逻辑残留） |
| 怪肉消化 | 食用 `#rainbow:monster_meat` 30% 概率获得半怪物化，累计 5 分钟转怪物化 |
| 虚空嬗变 | `rainbow:raw_voidore` 可转化为 `createutilities:void_steel_ingot` |
| 睡眠噩梦 | 玩家醒来时概率在周围生成幻翼 |
| 下班时间 | `rainbow:off_work_time` 效果结束时清除对应召唤物（如鼠群） |
| 宝箱吊坠计数 | 击杀生物记录到 `kill` NBT |
| 大师球灵魂 | 击杀生物储存灵魂到 `Souls` NBT |
| 短射buff到期 | `rainbow:short_buff` 结束时射出 `alexscaves:ice_chunk` 投射物 |

### 怪物化系统

> 效果注册：[startup_scripts/MonsterEffects.js](startup_scripts/MonsterEffects.js)

- **触发：** 食用 `#rainbow:monster_meat` 标签食物有 30% 概率获得半怪物化
- **半怪物化（`rainbow:monstering`）：** 食物数值 x2，持续累计超过 5 分钟转化为怪物化
- **怪物化（`rainbow:monster`）：** 食物数值 x3，+30% 移速 / +50% 攻击 / +20 最大生命（MonsterEffects.js 属性修饰符），饥饿值归零时解除，吃怪肉延长持续时间，怪肉在 tooltip 中显示为"人肉"

### 量子密钥与曼德尔砖

复刻 MysticArtifacts 同名物品机制（不改动其 JAR），注册于 [startup_scripts/quantum_mandel/main.js](startup_scripts/quantum_mandel/main.js)。

- **量子密钥 `rainbow:quantum_key`：** 写入 NBT `CreationTime`，超 1200 tick（60 秒）失效
- **解锁：** 背包内曼德尔砖悬于光标次级点击量子密钥（`ItemStackedOnOtherEvent`）即解锁，过期播低音、有效播解锁音并消耗密钥
- **开砖：** 右键已解锁的 `rainbow:mandel_brick`，按 `mysticartifacts:gameplay/mandel_brick_reward` 战利品表发奖并消耗砖

### 民主防具

绝地潜兵风格四件套，注册于 [startup_scripts/democracy_armor/main.js](startup_scripts/democracy_armor/main.js)（rainbow 命名空间，避开 MysticArtifacts 原注册表）。

- **材质：** `rainbow:democracy`（基于 iron，耐久乘数 26，护甲值 6/9/11/6，附魔兼容 25，修复材料 `mysticartifacts:rubber`）
- **物品：** `rainbow:democracy_helmet/chestplate/leggings/boots`，GeckoLib 动画护甲，四件共用 `rainbow:geo/armor/b01_tactical.geo.json` 战术模型并按槽位裁剪骨骼

### 原版效果替换 (effectification)

注册于 [startup_scripts/effectification/main.js](startup_scripts/effectification/main.js)，配合 effectification 模组配置将原版抗火/抗性/力量替换为 rainbow 自定义效果（详见[自定义效果/药水](#自定义效果药水)表）。

### 伤害指示器系统

ParticleJS 文本粒子与伤害飘字基础设施（priority 4000），注册于 [startup_scripts/damage_indicators/main.js](startup_scripts/damage_indicators/main.js)。文字类型使用 `.pipeline('custom')`，由 ParticleJS 自有客户端管理器和网络通道创建、更新与渲染，绕开 RuOK 对 ParticleEngine 的接管；武士刀切割贴图粒子仍使用原版管线。

- **粒子类型：** `rainbow:damage_indicator_text`（custom 管线动态文本）、`rainbow:critical_damage_indicator_text`（放大版暴击文本）、`rainbow:katana_hit_cut`（武士刀命中六帧切割动画）
- **分色：** 物理红 / 魔法紫 / 真实伤害白；`rainbow:unholy_cross`、`rainbow:dismas_scarf` 等自定义伤害类型按注册表 ID 判定为真实伤害（`message_id` 为 player 时不会误判为普通攻击）；`rainbow:ancient_skull` 的 `message_id` 为 `ancient_skull`，按法术伤害显示魔法紫
- **全局 API：** `global.sendParticleText`、`global.sendParticleTextInFront`、`global.spawnDamageIndicator`
- **自动触发：** `LivingDamageEvent` 生成伤害数字并对近战播放切割动画；神化暴击与本次最终伤害合并为单个「暴击 12.3！」文本粒子，背刺伤害显示「背刺 12.3！」，两者同时触发则显示「背刺 暴击 12.3！」；这些提示使用放大字号并沿用对应伤害类型的文字颜色和描边（暴击不再统一改为亮红色），普通命中只显示数字；持 `mysticartifacts:blood_demon_sword` 格挡时飘「格挡！」；morecallback 神化闪避、原版跳劈分别飘「闪避！/重击！」。其他脚本仍可通过原有 `global.sendParticleText`、`global.sendParticleTextInFront` 接口发送文本粒子。
- **治疗提示：** 服务端监听 Forge `LivingHealEvent`，按目标当前缺失生命值截断后显示绿色 `2.0` 文本粒子（不带 `+` 前缀），满血不显示；实际恢复量小于 `1.0` 时不生成粒子，避免自然恢复/再生等高频小量恢复刷屏；覆盖 `heal()`、自然恢复、再生和瞬间治疗。事件在写回实际恢复量前触发，`setHealth` 这类直接写入不会触发。
- **数值格式：** 伤害与治疗数值直接使用 `toFixed(1)` 保留一位小数，使伤害粒子与 PowerfulDummy 假人的一位小数显示一致；异常时退回原值格式化。`tests/damage_indicators.test.cjs` 覆盖 `7.0499 → 7.0`、溢出治疗截断与满血过滤；未进游戏用假人复测。

### Cataclysm Boss 强化

> 实现：[server_scripts/Harbinger.js](server_scripts/Harbinger.js)

下界生成的先驱者（The Harbinger）/徘徊者被升级为「毁灭模式/噩梦绞肉锯」：改名换装调整血量；徘徊者周期召唤浮游炮观测者 I/II 型；先驱者半血 EMP 大招（范围真实伤害 + sundering + 双环爆）、低血冲撞充能与榴弹炮、移动破坏方块；减伤 40%、单次受伤上限 1/3；死亡掉落 `firelight:mech_star` / `witherite_smithing_template`。

### 心理卷轴

`rainbow:psychic_scroll` 实体（参考 DomesticationInnovation 心理墙），实现于 [server_scripts/psychic_scroll.js](server_scripts/psychic_scroll.js)。

- **召唤：** `global.summonPsychicScroll(player, seconds)` 在面前 2 格生成（主人 UUID 双通道写入）；测试命令 `/psychicscroll [秒]`
- **机制：** 位置锚定防推移、寿命 300 tick、检测盒内生物速度改为墙面向 ×2（施放者豁免）、抛射物前瞻平面拦截偏转加速，同实体 15 tick 冷却
- **复用：** 技能轮盘「口寄用之术」（`rainbow:kuchiyosenojutsu`）召唤通灵卷轴并展开心理墙

### 小宇宙物品

`rainbow:mini_world`，右键进入个人世界（MiniWorldApi 按玩家分配静态维度 `miniworld:personal` 内的个人地块），在个人世界内右键返回进入前的位置（返回点写入 persistentData，含维度/坐标/视角）。

> 实现：[server_scripts/rainbow/mini_world/main.js](server_scripts/rainbow/mini_world/main.js)
> 设计文档：[docs/superpowers/specs/2026-09-07-mini-world-item-design.md](docs/superpowers/specs/2026-09-07-mini-world-item-design.md)

### Dyeing 特效管理

> 清理：[server_scripts/dyeing/main.js](server_scripts/dyeing/main.js)
> 查询：[server_scripts/dyeing/getDyeingEffects.js](server_scripts/dyeing/getDyeingEffects.js)

- **重启清理：** 服务器加载时清空 Dyeing 模组全部残留特效（paint/uv/areaPaint/areaUV/screenOverlay 五类），防止重启后出现永久覆盖层
- **白名单：** `PRESERVED_EFFECT_IDS = ["mini_boss_creeper_armor"]`（迷你Boss 红色油漆标识）永久保留
- **查询 API：** `global.getActiveDyeingEffects(entity)` 返回实体当前全部特效（六类）；迷你月球护盾（`mini_moon_aura` 区域特效）经此判定免疫伤害（[server_scripts/rainbow/mini_moon/main.js](server_scripts/rainbow/mini_moon/main.js)）

### 版本检查系统

> 检测：[startup_scripts/version_check/](startup_scripts/version_check/)
> 播报：[server_scripts/version_check/main.js](server_scripts/version_check/main.js)

启动时按 `global._VERSION_CHECKS` 配置表检测模组版本（当前要求 `entityjs 0.6.6-1.20.1`、`jei 15.56.0.205`），不匹配或缺失时写入 `global._VERSION_WARNINGS`，玩家登录时逐条红色播报。

### 信标光束能量注入系统

> 实现：[server_scripts/energizedBeaconCrafting_server.js](server_scripts/energizedBeaconCrafting_server.js)
> 配置：脚本顶部 `BEACON_CONFIG`（唯一入口）

- 玩家手持触发物品（默认红石）右键信标，触发光束扫描
- 扫描光束经过的实体，根据光束颜色给予着火效果（RGB 亮度 → 强度映射）
- 逐格扫描光束路径上的刚玉簇 (`rainbow:corundum_cluster`)，按「刚玉颜色 + 刚玉背面方块」匹配 `BEACON_CONFIG.recipes`
- 配方命中：掉落 `output`，可选 `consume` 消耗或 `replaceWith` 替换催化剂方块；同一方块有冷却
- 未命中配方且背面是靶子方块时保留旧行为：按光束颜色亮度输出红石信号（`targetSignalTicks` 后复位）

`BEACON_CONFIG.recipes` 字段：

| 字段 | 说明 |
|------|------|
| `color` | 刚玉颜色：`red` / `orange` / `yellow` / `green` / `blue` / `indigo` / `violet` / `white` / `black`；`'any'` 或省略 = 不限 |
| `catalyst` | 刚玉背面方块 id，可写数组或标签 `#forge:...`；省略 = 任意方块 |
| `output` | 产物物品 id（掉落物），省略 = 只转换方块 |
| `count` | 产物数量，默认 1 |
| `consume` | `true` 时把催化剂方块变成空气，默认 `false` |
| `replaceWith` | 把催化剂方块替换为指定方块（设置后无视 `consume`） |
| `cooldown` | 该配方独立冷却 tick，默认使用 `cooldownTicks` |

```js
recipes: [
  { color: 'red', catalyst: 'minecraft:iron_block', output: 'minecraft:gold_ingot', count: 1, consume: true },
  { catalyst: 'minecraft:emerald_block', output: 'minecraft:diamond', replaceWith: 'minecraft:diamond_block' },
],
```

### 套装效果系统

注册表模式的套装效果框架（参考 `curios_skill_system/Skillwheel.js` 注册风格），支持槽位条件匹配 / 多阶段递进 / 属性+药水+命令三种效果类型。

> 实现：[server_scripts/set_system/SetEffect.js](server_scripts/set_system/SetEffect.js)

**注册 API：** `registerSet(id, config)`

| config 字段 | 说明 |
|------------|------|
| `name` | 套装显示名 |
| `slots` | 槽位条件数组，每项可含 `slot`(原版六槽 / `curios:xxx`) + `item` / `tag`，省略槽位则匹配任意槽 |
| `phases` | 阶段数组，每项含 `requiredCount`（达成件数）+ `effects` |

**效果类型：**

| type | 字段 | 说明 |
|------|------|------|
| `attribute` | `attribute` / `amount` / `operation` | 属性修饰符（ADDITION / MULTIPLY_BASE / MULTIPLY_TOTAL），激活时 add、失效时 remove |
| `potion` | `effect` / `amplifier` / `duration` / `target` / `particles` | `target`: `SELF`(永久,duration=-1) / `ATTACK_TARGET`(攻击命中附加,5s=100t) / `IMMUNE`(免疫该效果) |
| `command` | `activate` / `deactivate` / `repeat` / `repeatCommands` | 激活/失效时执行命令（以玩家为 @s）；`repeat`(秒) 激活期间循环执行 |

**评估机制：**

| 触发时机 | 行为 |
|----------|------|
| `inventoryChanged` | 即时强制重新评估（原版背包/盔甲变更） |
| tick 每 5 tick | 装备快照哈希轮询（捕获 curios 变更），哈希变化才重算 |
| tick 每 20 tick | 维护已激活效果（刷新永久药水/属性） |
| 登录 | 延迟 5 tick 强制评估（curios 就绪） |
| 死亡 / 下线 | 清除属性/永久药水，清空追踪状态 |

> 状态存内存 `ActiveSetTracker`（uuid → 激活阶段列表），重启后由登录/tick 自动重算

**已注册套装：**

| 套装 ID | 件套 | 效果 |
|---------|------|------|
| `iron_armor_example` | 2件 / 4件 | +4 最大生命 / +4 护甲 + 力量 I（永久） |
| `oreganized:electrum` | 2件 / 4件 | +1 动能伤害 / 额外 +2 动能伤害 |
| `royalvariations:royal_knight` | 2件 / 4件 | +1 宠物伤害 / 额外 +2 宠物伤害 |
| `relic_water` 水 | 4件 / 5件 | 每阶段 +5% 闪避率，5 件共 +10% |
| `relic_mountain` 岳 | 4件 / 5件 | 每阶段 +10% 击退抗性，5 件共 +20% |
| `relic_wind` 风 | 4件 / 5件 | 每阶段 +10% 移动速度，5 件共 +20% |
| `relic_thunder` 雷 | 4件 / 5件 | 每阶段 +5% 暴击率，5 件共 +10% |
| `relic_marsh` 泽 | 4件 / 5件 | 每阶段 +15% 暴击伤害，5 件共 +30% |
| `relic_fire` 火 | 4件 / 5件 | 每阶段 +2 攻击伤害，5 件共 +4 |
| `relic_earth` 地 | 4件 / 5件 | 每阶段 +4 最大生命，5 件共 +8 |
| `relic_heaven` 天 | 4件 / 5件 | 每阶段 +10% 飞行速度属性，5 件共 +20% |

元素套装只统计 Curios 中已佩戴、满五条词条且元素相同的圣遗物。当前配置有 4 个 charm 槽；按现有规划不改槽数，5 件阶段需以后由其他槽位来源实现。`minecraft:generic.flying_speed` 已挂到玩家属性表，但它对玩家实际飞行速度的影响须在游戏中验证。

> 新增套装在 [server_scripts/set_system/SetEffect.js](server_scripts/set_system/SetEffect.js) 的「套装定义区域」调用 `registerSet()` 即可

### Player 动画系统 (PlayerAnimator)

基于 `playeranimator` + `kubejs_playeranim` 的玩家动画封装，服务端调用、多人同步，供各功能系统统一触发角色动画。

> 全局函数封装：[server_scripts/player_animator/main.js](server_scripts/player_animator/main.js)（priority 1500）
> 演示命令：[server_scripts/player_animator/commands.js](server_scripts/player_animator/commands.js)（priority 1400）

**前置依赖 mod：** `kubejs_playeranim`（Kubejs_for_PlayerAnimator）+ `playeranimator`。

**全局 API：**

| 函数 | 说明 |
|------|------|
| `global.playPlayerAnim(player, animationId [, fadeTicks=20 [, ease="LINEAR"]])` | 为指定玩家播放动画，返回是否成功下发 |
| `global.stopPlayerAnim(player [, fadeTicks=20 [, ease="LINEAR"]])` | 停止玩家当前动画（带淡出） |

**命名空间补全规则：**

| 输入 | 解析结果 |
|------|----------|
| `"wave"` | `kubejs_playeranim:wave`（默认命名空间） |
| `"kubejs_playeranim:wave"` / `"mymod:wave"` | 原样返回 |
| `"minecraft:wave"` | 视作简写（ResourceLocationArgument 会把无命名空间的短 ID 解析为 `minecraft:`），替换为 `kubejs_playeranim:wave` |

**底层 API（由 KubeJSPlayerAnimPlugin 注册到 binding）：** `PlayerAnim.play(player, animationId, fadeTicks, ease)` / `PlayerAnim.stop(player, fadeTicks, ease)` / `PlayerAnimEvents.play`

**动画文件位置：**

| 场景 | 路径 |
|------|------|
| 默认命名空间（简短 ID） | `kubejs/assets/kubejs_playeranim/player_animation/<name>.json` |
| 自定义命名空间（完整 ID） | `kubejs/assets/<namespace>/player_animation/<path>.json` |

> 动画需为 playerAnimator Java emote 格式（含 `name` + `emote` 顶层字段，时间单位 tick、骨骼驼峰命名、旋转用 pitch/yaw/roll、位置单位 block）。Blockbench 导出的 Bedrock 格式需转换后方可使用。

**演示命令（需权限等级 2）：**

| 命令 | 说明 |
|------|------|
| `/playanim <animationId> [fadeTicks] [ease]` | 为自己播放动画（animationId 用 ResourceLocation 格式，支持冒号） |
| `/stopanim [fadeTicks] [ease]` | 停止自己的动画 |
| `/playanimwave` | 快捷播放挥手动画（= `/playanim kubejs_playeranim:wave 10 EASEINOUTQUAD`） |

### 登录系统 (SQLiteJS)

玩家进入世界时若为生存模式会被切换为观察者模式并锁定，输入密码登录成功后恢复原模式并传送回「进入世界时记录的位置」。账户名固定为玩家 ID，账户数据存入 SQLite（sqlitejs 模组提供的全局对象 `SQLite`），密码只保存「随机盐 + SHA-256 摘要」。

| 项目 | 说明 |
|------|------|
| 主入口 | [`server_scripts/login_system/main.js`](server_scripts/login_system/main.js)（登录事件 + 指令注册） |
| 状态机 | [`server_scripts/login_system/Login.js`](server_scripts/login_system/Login.js)（模式锁定、进入点记录、内存会话、业务逻辑） |
| 数据层 | [`server_scripts/login_system/Database.js`](server_scripts/login_system/Database.js)（建表、加盐哈希、失败计数） |
| 数据库文件 | `<gameDir>/kubejs/sqlite/login.db`，表 `accounts`（目录由 `config/sqlitejs-common.toml` 的 `dbFolder` 决定） |

**指令：**

| 命令 | 权限 | 说明 |
|------|------|------|
| `/register <密码>` | 0 | 注册（4~32 位、不能含空格），成功后自动登录并回到进入点 |
| `/login <密码>` | 0 | 登录；成功后恢复原游戏模式并传送回进入点 |
| `/changepassword <旧密码> <新密码>` | 0 | 修改密码 |
| `/logout` | 0 | 退出登录并重新锁定为观察者（登出点记为新的进入点） |
| `/loginadmin reset <玩家> <新密码>` | 2 | 管理员重置密码并解除锁定，支持离线玩家 |

**规则：**

| 规则 | 实现 |
|------|------|
| 进入世界记录起点 | `loginRecordEntry` → 玩家 persistentData 的 `login_entry_dim/x/y/z/yaw/pitch` |
| 生存 → 观察者 | `loginHandleJoin` → `loginLock`；需要登录的模式名单见 `LOGIN_LOCK_MODES`（默认仅 `survival`） |
| 创造模式静默 | `LOGIN_SILENT_MODES`（默认 `creative`）内的模式不锁定、不发送注册/登录提示；仅当 `login_locked=true`（上次未登录就退出）时继续登录流程 |
| 30 分钟免登录 | `global.loginSessions`（纯内存，服务器重启失效），时长常量 `LOGIN_SESSION_MS` |
| 连续 5 次密码错误 | `LOGIN_MAX_FAIL` 次后写入 `lock_until` 并踢出，锁定时长 `LOGIN_LOCK_MS`（5 分钟） |
| 数据库不可用 | 直接放行、不锁定，避免玩家被永久困在观察者模式 |

> 注意：密码通过聊天栏指令输入，会留在客户端聊天记录与服务器日志中；本系统只保证数据库侧不落明文。

---

## 饰品提示规范

KubeJS 新增的饰品统一用《泰拉瑞亚》式短句概括用途，用《以撒的结合》EID 式分行列出触发条件、精确数值和例外。玩家不按键也要能判断是否值得佩戴。

### 首屏与详情

- 第一行写 `[被动]`、`[触发]` 或 `[主动]`，后接一句完整效果。常驻属性和环境条件用被动，命中、受击、饮酒等事件用触发，需要玩家操作的技能用主动。兼有两种效果时，先说主动操作，再列常驻效果。
- 正文最多三条时全部显示。超过三条且有可隐藏内容时，保留首句、所有 `[代价]` 和实时状态，末行显示 `按[SHIFT]查看详细`。按住 SHIFT 后补齐细节。自动换行和实时状态不计入条数，背景文字计入。
- 每行只说一个规则。先交代对谁、何时、产生什么效果，再补概率、持续时间、范围、叠加上限、重置条件与冷却。首句尽量控制在 24 个汉字内，切勿以「开启某机制」「获得加成」或素材署名开头。
- 使用 `攻击伤害 +3`、`移速 +15%`、`伤害 ×1.2`、`持续 5 秒`、`半径 8 格`、`最多 5 层`。区分点数与格数、当前值与上限。20 tick 换算为 1 秒。正文用游戏内中文名称，不写代码标识、内部计数流程、调试信息或未实现的效果。
- Curios 已显示栏位，无需再写「佩戴于 charm 栏位」。默认层和详情共用同一组数据，不手写 SHIFT 或 ALT 提示，不在注册脚本另加重复的 `.tooltip()`。

| 源文案标记 | 呈现 | 适用内容 |
|---|---|---|
| `[主动]` / `[触发]` / `[被动]` | 金色类型，白色正文，水蓝数值 | 核心操作或效果 |
| 不带标记 | 圆点分行 | 额外收益、联动和具体算法 |
| `[代价]` | 红色，始终可见 | 消耗、属性惩罚、无法卸下、强制结算。敌人受到的减益属于收益 |
| `[限制]` / `[冷却]` | 灰色，保留标签 | 互斥、作用对象、共用冷却、失效条件 |
| `[当前状态]` | 空一行后用水蓝色显示 | 从本件物品或当前玩家读取的层数、储量和进度，多个读数共用一个标题 |
| `[背景]` | 深灰，放在最后 | 可选趣味句或署名，不承载玩法规则 |

### 添加与验收

1. 对照注册属性、事件处理和 [技能轮盘](server_scripts/curios_skill_system/Skillwheel.js) 核实倍率、范围、单位和分支条件。将 ID 加入 [统一渲染器](client_scripts/rainbow_accessory_tooltips/main.js) 的 `DEFAULT_CHARM_IDS` 或 `SLOT_OVERRIDES`。实际栏位由 Curios 标签决定，同时检查 [Tag.js](server_scripts/Tag.js) 后置添加的物品。
2. 在 [tooltips.js](client_scripts/tooltips.js) 已接入 `wrapLegacyEvent` 的回调中添加说明。已有专题表继续在对应表内维护。使用显式标记，避免依赖旧文案自动推断。下例为借风符的写法。

```js
event.addAdvanced('rainbow:borrowed_wind', (item, advanced, text) => {
    text.add('[主动] 立即恢复 1 次翻滚充能')
    text.add('[代价] 消耗 3 格饥饿值')
    text.add('[限制] 充能已满时无效，兑换后至少保留 7 点饥饿值')
    text.add('[冷却] 30 秒')
    text.add('[背景] 风不白借，粮不白吃')
})
```

3. 本例首屏只显示主动效果、饥饿代价和展开提示。动态读数另用 `text.add('[当前状态] 已储存弹药：' + stored + ' / 256')`，缺少数据时给出合理默认值。回调只读取数据，不修改物品或玩家。
4. 在本仓库执行 `node --test tests/rainbow_accessory_tooltip_format.test.cjs`。同步至隔离 TestClient，核对默认行、展开内容、状态变化、重复栏位和脚本日志。改动注册脚本须完整重启。虚拟 SHIFT 不会改变原版键盘状态，验收记录需区分单元测试与实际按键观察。

---

## 饰品图鉴

### 护符槽 (Charm)
荷鲁斯之爪、血战沙场之证、暴食之符、贪咀护符、大胃袋、武器大师勋章、幸运符文、猎宝者护符、怪物猎人勋章、曙旼始灵、极限证章、装填核心、连射核心、天琴座、觉之瞳、莉莉丝之拥、幽匿亲和（停用）、重力核心、巨人戒指、石鬼像、发条怀表、迷你月球、雪碧、远古之庇护、海牙吊坠、狱牙吊坠、宝箱吊坠、圣经、赌徒骰子、闪电瓶（停用）、心灵宝石、大师球、共生徽章、鸦羽骨哨、净化绢布、心脏系列 x5、黏液棒、泣血之刃、寻友护符、混沌核心、七阳之戒、日曜石、箭袋、快速箭袋、诅咒王冠、末影之握、生灵之触、点金手套、被诅咒的骨头、末地空气、神射手、天秤座、云靴、吐根酊、图鉴百科、图鉴四篇、流浪软糖包、兽性面具、超级激素、多心经、狂怒面具、葵花宝典、血轮珠、强盗围巾、要你命3000、肩甲、扣挠之手、通灵卷轴、魔术箱

### 背部 (Back)
TNT、核弹、TNT 桶、破片炸弹、孢子炸弹、末地烛、精灵（`mysticartifacts:artifact_spirit`）、皇家法杖、所有旗帜（16 种）、create 背罐（铜/下界合金）

> 标签：[server_scripts/Tag.js#L74-L77](server_scripts/Tag.js#L74-L77) + [server_scripts/Tag.js#L117](server_scripts/Tag.js#L117)

### 头部 (Head)
~~饕餮之锅~~（已迁移至 MysticArtifacts）、煎锅、金切肉刀、篮子

> 标签：[server_scripts/Tag.js#L79-L81](server_scripts/Tag.js#L79-L81)

### 技能腰带 (Belt)
火遁·豪火灭却

---

## Curios 自定义渲染

> 实现：[client_scripts/curios_render.js](client_scripts/curios_render.js)

| 渲染物品 | 槽位 | 效果描述 |
|----------|------|----------|
| `rainbow:sunglasses` | head | 太阳镜，翻转 180° 跟随头部旋转，缩放 0.9 | 
| `farmersdelight:skillet` | head | 煎锅，翻转 180° 平贴在头顶 | 
| `dungeonsdelight:golden_cleaver` | head | 金切肉刀，斜插在头侧 | 
| ~~`rainbow:eldritch_pan`~~ | head | 饕餮之锅已迁移至 MysticArtifacts，渲染由 mod 的 `EldritchPanCurioRenderer` 注册 | 
| `farmersdelight:basket` | head | 篮子，略向下偏移 | 
| `minecraft:tnt` | back | TNT，背部居中 | 
| `alexscaves:nuclear_bomb` | back | 核弹，背部居中 | 
| `rottencreatures:tnt_barrel` | back | TNT 桶，背部居中 | 
| `oreganized:shrapnel_bomb` | back | 破片炸弹，背部居中 | 
| `savage_and_ravage:spore_bomb` | back | 孢子炸弹，背部居中 | 
| `minecraft:end_rod` | back | 末地烛，背部向上 0.9 格，旋转 -45° | 
| `create:netherite_backtank` | back | 下界合金背罐，背部放大 2x | 
| `create:copper_backtank` | back | 铜背罐，背部放大 2x | 
| `royalvariations:royal_staff` | back | 皇家法杖，背部竖直显示 | 
| 16 种旗帜 | back | 各色旗帜，背部放大 1.5x | 

---

## 盔甲纹饰祝福系统 (圣经)

> 注册：[startup_scripts/Registry/Registry_curios.js](startup_scripts/Registry/Registry_curios.js)
> 伤害抵消：[startup_scripts/ForgeEvents/handleTheBible.js](startup_scripts/ForgeEvents/handleTheBible.js)

`rainbow:the_bible` 根据玩家穿戴的纹饰盔甲数量（复杂度，最大 4）提供伤害抵消：

- 每穿戴 1 件带纹饰 (Trim) 的盔甲，受到的伤害 -1
- 4 件全带纹饰时，受到的所有伤害 -4
- 抵消后伤害最低为 0

---

## Docker 通用型系统

> 注册：[startup_scripts/docker/main.js](startup_scripts/docker/main.js)
> 交互：[server_scripts/docker/docker_interaction.js](server_scripts/docker/docker_interaction.js)
> 旧版配方已注释：[server_scripts/Recipes.js#L72-L93](server_scripts/Recipes.js#L72-L93)

**统一后的 Docker 方块** `rainbow:docker`，普通右键打开 ApricityUI 控制面板（切换 6 种模式、绑定/解除绑定、清空缓存、查看红石与库存状态），潜行右键仍可循环切换模式，面向上方不传输：

| 模式 | 名称 | 功能 |
|------|------|------|
| 0 | 末影型 | 红石脉冲 → 将物品转移到绑定者的末影箱 |
| 1 | 末影加强型 | 红石脉冲 → 将物品转移到绑定者的物品栏 |
| 2 | 玩家坐标代理 | 红石脉冲 → 实时记录绑定者的坐标和维度 |
| 3 | 背包代理 | 红石脉冲 → 同步绑定者物品栏 9-35 槽到方块库存 |
| 4 | 物品栏代理 | 红石脉冲 → 同步绑定者快捷栏 0-8 槽到方块库存 |
| 5 | 末影箱代理 | 红石脉冲 → 同步绑定者末影箱到方块库存 |

- **绑定：** 潜行右键或控制面板绑定 UUID，面板内可解除绑定
- **控制面板：** [apricity/docker/panel.html](../apricity/docker/panel.html)，客户端桥接 [client_scripts/docker/main.js](client_scripts/docker/main.js)；服务端逐次校验坐标、方块类型、8 格距离与绑定归属，切换模式会清空缓存物品
- **代理模式 (mode ≥ 2)：** 玩家下线自动清空方块库存
- **旧版 6 独立方块已废弃**，由统一 Docker 替代

---

## 网关波次挑战

> 配置：[data/gateways/gateways/](data/gateways/gateways/)
> 配方移除：[server_scripts/Recipes.js#L11-L18](server_scripts/Recipes.js#L11-L18)（移除原版网关珍珠配方）

| 网关 ID | 说明 |
|----------|------|
| `overworldian_nights` | 主世界夜晚，4 波次 |
| `hellish_fortress` | 地狱堡垒 |
| `emerald_grove` | 翡翠树林 |
| `ettle_nest` | 艾特尔巢穴 |
| `netherexp` | 下界扩展 |
| `alexs_hell` | Alex 地狱 |
| `endless/blaze` | 无尽烈焰人 |
| `basic/blaze` | 基础烈焰人 |
| `basic/enderman` | 基础末影人 |
| `basic/slime` | 基础史莱姆 |

**装备套装：** 铁套、铁套+钻石武器、金套+斧、链甲+弓

### 传送门怪物编队（MineTeam）

> 实现：[server_scripts/gateway_team/main.js](server_scripts/gateway_team/main.js)

监听 GatewaysJS 的 `GatewaysEvents.waveEntitySpawned`，把 GatewaysToEternity 生成的怪物
写入 MineTeam 隐藏队伍 `mine_team_hidden_gateway`（显示名「传送门军团」，颜色 `#8B5CF6`）。
隐藏队伍玩家不可加入、不出现在选队界面；同队怪物按 MineTeam 规则互不攻击。
队伍在 `ServerEvents.loaded` 预建，世界卸载后重建；MineTeam 缺失时只提示一次并跳过。
参数集中在文件顶部 `GATEWAY_TEAM_ID` / `GATEWAY_TEAM_COLOR` / `GATEWAY_TEAM_NAME`。
同一脚本还定义后室追猎者与巡逻队共用的 `backroom_mobs` 隐藏队伍创建/编队入口。
验证：`MinecraftServer` + `TestClient` 联调，`gateways:basic/slime` 3/3 进入队伍（证据
`Docs/Evidence/20261127-171252-gateway-team/`）。

---

## 悬赏车队系统

> 配置：[data/](data/) 目录内 caravan 相关文件

包含 8 种车队类型，每种 3 个等级：

| 车队 | 生态群系 | 货物 |
|------|----------|------|
| 沙漠矿工 | 沙漠 | 矿石类 |
| 沙漠收割者 | 沙漠 | 农作物 |
| 沙漠盗墓者 | 沙漠 | 宝藏类 |
| 丛林收割者 | 丛林 | 农作物 |
| 丛林盗墓者 | 丛林 | 宝藏类 |
| 丛林异域 | 丛林 | 异域物品 |
| 平原掠夺者 | 平原 | 补给 |
| 平原收割者 | 平原 | 农作物 |
| 平原染料商 | 平原 | 染料 |
| 雪地矿工 | 雪地 | 矿石类 |
| 雪地猎人 | 雪地 | 毛皮 |
| 雪地渔夫 | 雪地 | 鱼类 |
| 沼泽矿工 | 沼泽 | 矿石类 |
| 沼泽收割者 | 沼泽 | 农作物 |
| 沼泽炼金术士 | 沼泽 | 炼金材料 |

---

## 许愿喷泉配方

> 配置：[data/](data/) 目录内 wishing_well 相关文件

共 50+ 个许愿喷泉配方，覆盖几乎所有原版结构。

---

## 灵魂火系统

> 配置：[data/soul_fire_d/fires/](data/soul_fire_d/fires/)
> 火焰定义兼容：[server_scripts/morefire_compat.js](server_scripts/morefire_compat.js)

自定义灵魂火配方与火焰伤害定义，覆盖原版、下界扩展、末地扩展、地下城美食；MoreFire 兼容脚本统一配置原版火/灵魂火/dungeonsdelight 活体火/endergetic 末影火/netherexp 远古火/caverns_and_chasms 铜火的颜色、伤害与雨中熄灭规则。其中灵魂火（`minecraft:soul_fire`）方块与实体火焰均不受水、雨影响（`setBlockWaterExtinguish(false)` / `setBlockRainExtinguish(false)` / `setEntityWaterExtinguish(false)` / `setEntityRainExtinguish(false)`）。

末影之握、生灵之触的攻击附火通过 `MoreFire.ignite(entity, fireId, ticks)` 实现，分别使用本项目设定的 `endergetic:ender_fire`（末影火）与 `dungeonsdelight:living_fire`（生灵火）火焰定义。

### 魂火喷火器

> 方块注册：[startup_scripts/soul_flamethrower/main.js](startup_scripts/soul_flamethrower/main.js)
> 火焰属性：[server_scripts/morefire_compat.js](server_scripts/morefire_compat.js)
> 喷火器兼容：[MyMods/morefire](../../../MyMods/morefire)（原生 Mixin，说明见 [Docs/SoulFlamethrowerMoreFire.md](../../../Docs/SoulFlamethrowerMoreFire.md)）

ClangingHowl 喷火器（`clanginghowl:flamethrower`）带魂火附魔（`clanginghowl:soul_burner`）时接入本项目 MoreFire 自定义魂火 `rainbow:soul_flame`（MoreFire 类型方块，可在任意地面存活，接触/持续燃烧伤害 2.0、青色火焰、水雨均不灭）：

- 地面魂火：MoreFire 在喷火器 `onUseTick` 的放置调用点直接写入 `rainbow:soul_flame`（校验 canSurvive，失败回退原版火状态），不经过二次替换；
- 实体魂火：MoreFire 包装喷火器 `onUseTick` / `use` 中的 `setSecondsOnFire` 调用，按实际使用的物品判定 `soul_burner` 后通过 `MoreFireRuntime.ignite` 附着 `rainbow:soul_flame`，保留原版燃烧时长、凝固汽油加成与火焰替换事件；
- KubeJS 仅保留 `rainbow:soul_flame` 方块注册与 `morefire_compat.js` 火焰属性配置，不再监听 `LivingHurtEvent` / `NeighborNotifyEvent`。

无附魔喷火器行为不变；未安装 ClangingHowl 或 `rainbow:soul_flame` 未注册时自动回退原版火焰。方块注册在 startup，修改后需重启游戏生效。

---

## 成就系统

> 数据：[data/rainbow/advancements/](data/rainbow/advancements/)；清单与生成器：
> [tools/advancements/generate.cjs](tools/advancements/generate.cjs)；测试：
> [tests/advancements.test.cjs](tests/advancements.test.cjs)；设计说明：
> [Docs/AdvancementTree.md](../../../Docs/AdvancementTree.md)。

旧 `rainbow` 进度已全部删除；同时覆盖清理当前 **33 个内容命名空间、919 个第三方可见进度、
25 个第三方根标签**，使界面只保留两个 `Reliable Advancements` 标签。`rainbow` 侧现有
113 个节点：

| 根进度 | 标签 | 内容 |
|--------|------|------|
| `rainbow:combat/root` | 战斗主线 | 基础战斗 → 下界/末地/试炼密室 → 灾变八王与结构 → 灾变拓展 → EEEAB 遗迹 → Alex 洞穴/复兴 → 巨兽 → 怪猎五龙结构 → 血肉科技 → 皇家变种/邪魔拓展/扭曲监守者 → 终焉猎场 |
| `rainbow:items/root` | 万物图鉴 | 自制武装、Curios 套装/奇物、Create 工业与附魔工业、农夫乐事/酿酒/双钓鱼、33 个内容命名空间代表物品、图鉴与后室、Etched/Waystones/Lootr、主要 Boss 战利品与综合收藏 |

两个根节点带 `Reliable Advancements` 的 `better_tab` 与分支配色字段；条件全部使用原版触发器
（`tick`、`inventory_changed`、`player_killed_entity`、`location`、`changed_dimension`）。

第三方进度清理规则：25 个原根节点移除 `display`；非根节点保留原条件和显示字段以兼容
Quark 的运行时补丁，但统一 `hidden=false`、关闭 toast/聊天公告并移除奖励；旧路线不再生成
标签、不产生弹窗或奖励，也不保留隐藏进度标记。

```powershell
node tools\advancements\generate.cjs       # 重建 113 个整合进度并覆盖 919 个第三方进度
node --test tests\advancements.test.cjs    # 进度树/生成同步/关键契约测试
```

状态：静态测试、跨 jar ID 核对与隔离桌面 `TestClient` 数据包加载通过；界面自动布局与逐项
触发尚未逐线实测。证据：`Docs\Evidence\20261224-advancement-visible\`、
`Docs\Evidence\20261224-advancement-full-live3\`。

---

## 命令系统

| 命令 | 说明 | 实现位置 |
|------|------|----------|
| `/tpa <玩家名>` | 发起传送请求，`/tpaccept` / `/tpdeny` 响应（60 秒有效、30 秒冷却，后室维度内禁用） | [server_scripts/Plugins.js](server_scripts/Plugins.js) |
| `/back` | 返回死亡地点（无冷却、一次性使用，死亡记录存 `PlayerPersisted.back_record`，后室维度内禁用） | [server_scripts/Plugins.js](server_scripts/Plugins.js) |
| `/home` | 返回个人重生点（床/重生锚），未设置或失效时回主世界世界出生点；后室维度内禁用 | [server_scripts/home/main.js](server_scripts/home/main.js) |
| `/playanim <animationId> [fadeTicks] [ease]` | 为自己播放玩家动画（需 OP2） | [server_scripts/player_animator/commands.js](server_scripts/player_animator/commands.js) |
| `/stopanim [fadeTicks] [ease]` | 停止自己的玩家动画（需 OP2） | [server_scripts/player_animator/commands.js](server_scripts/player_animator/commands.js) |
| `/playanimwave` | 快捷播放挥手动画（需 OP2） | [server_scripts/player_animator/commands.js](server_scripts/player_animator/commands.js) |
| `/fgreader <玩家>` / `check <entry>` / `stats` | 查询 Field-Guide 图鉴收集进度（导出 `global.FieldGuideReader`） | [server_scripts/fieldguide_reader.js](server_scripts/fieldguide_reader.js) |
| `/psychicscroll [秒]` | 召唤测试心理卷轴 | [server_scripts/psychic_scroll.js](server_scripts/psychic_scroll.js) |
| `/getblock` / `/getplayer` | 调试命令：查询方块/玩家信息 | [server_scripts/Utils.js](server_scripts/Utils.js) |
| `/getattributes` / `/gethostilemobs` | 列出全部注册属性 / MONSTER 类别实体（需 OP2） | [server_scripts/get_attributes.js](server_scripts/get_attributes.js)、[server_scripts/get_hostile_mobs.js](server_scripts/get_hostile_mobs.js) |

## UI 修改

### 工具提示
> 实现：[client_scripts/tooltips.js](client_scripts/tooltips.js)

- **食物自动提示：** `#rainbow:food_tooltip` 标签物品自动显示食物效果（名称+等级+时长），使用 `MobEffectUtil.formatDuration` 格式化
- **按 SHIFT 查看详细：** 巨人戒指、重力核心、血战沙场之证、赌徒骰子、大胃王、冒险护符、绝望之证、暴食之符、金猪护符、怪物护符、时空核心、远古神盾、共生徽章、迷你月球
- **按 ALT 查看详细：** 秘封琥珀（显示基因信息+属性效果；实体基因系统已停用，现仅显示“无基因信息”）
- **NBT 信息显示：** 连射核心能量值、海牙吊坠耐久、狱牙吊坠灵魂数、宝箱吊坠击杀数、远古神盾绑定 UUID
- **新增 tooltip：** 圣饼（10% 减伤+3s 无敌帧）、大师球（灵魂储存+莉莉丝联动免死；第四条参考的 `pet_system` 停用后，“右键回收被脑控的佣兵生物”提示仍为未清理残留）、荷鲁斯之爪（生物盯上时暴击加成）、先驱者动力剑（分解立场状态与能量，已注释停用）、决斗细剑（闪避与 UUID 连击）、炮兵电台/信标球（绑定模式与坐标，已注释停用）

### JEI 修改
> 实现：[client_scripts/jei.js](client_scripts/jei.js)

- 隐藏物品：结构方块、拼图方块、屏障、调试棒、命令方块

### 背包界面
> 打开菜单按钮服务器：[server_scripts/open_menu_button_server.js](server_scripts/open_menu_button_server.js)（客户端脚本 `open_menu_button_client.js.back` 已停用）
> 引导提示：[client_scripts/keytips/invScreen.js](client_scripts/keytips/invScreen.js)

- 左下角"文本显示"按钮（切换引导提示开关 `global.isEnabled`）
- 引导提示高亮饰品栏、属性栏、时装栏，显示半透明遮罩和指示线

### 悬赏物品提示
> 实现：[client_scripts/tooltips.js](client_scripts/tooltips.js)

- `rainbow:bounty_contract` 有委托时显示悬赏名称与右键定位/召唤传送门提示；无委托时提示与傻子村民交互打开 ApricityUI 悬赏板。

### 弓蓄力进度条
> 服务端：[server_scripts/bow/PlayerTick.js](server_scripts/bow/PlayerTick.js)
> 客户端：[client_scripts/bow/render.js](client_scripts/bow/render.js)

- 屏幕中央下方渲染渐变色进度条（红→黄→绿）

### 末影箱按钮
> 实现：[client_scripts/ender_chest_button/main.js](client_scripts/ender_chest_button/main.js)

生存背包 GUI 的图鉴按钮左侧挂载原生 `ImageButton`，点击经 `server` 通道（`open_menu: "enderchest"`）打开末影箱；位置自适应跟随图鉴按钮、跨 resize 重挂，兼容 Quark 背包界面。

### 套装 tooltip
> 实现：[client_scripts/set_system/SetTooltip.js](client_scripts/set_system/SetTooltip.js)

`SetDisplayRegistry` 注册表（`name`/`items`/`desc`）在套装物品名下方插入 `[套装]` 金色标题与介绍行；当前注册琥珀金（`oreganized:electrum`）与皇家骑士（`royalvariations:royal_knight`）两套，与[套装效果系统](#套装效果系统)联动。

### 物品冷却蒙版同步
> 客户端：[client_scripts/cooldown_mask_sync.js](client_scripts/cooldown_mask_sync.js)
> 服务端反射工具：[startup_scripts/Utils.js](startup_scripts/Utils.js)

服务端减少物品冷却时不重置蒙版，而是前移冷却窗口并经 `kubejs_cd_shift` 通道同步客户端，保证冷却蒙版进度瞬间前跳且总时长基准不漂移。

---

## 战利品修改

> 实现：[server_scripts/Loot.js](server_scripts/Loot.js)

### 实体掉落
- 疣猪 → 火腿（`netherexp:hogham`）
- 流浪商人 → 绿宝石
- 蟑螂 → 粑粑（`alexscaves:guano`）
- 笼头怪 → 废料（`dungeonsdelight:stained_scrap`）
- 僵尸 → 腐烂之心（权重 1/11）
- 尸壳 → 沙蚀之心（权重 1/11）
- 溺尸 → 溺尸之心（权重 1/11）
- chilled → 霜冻之心（权重 1/11）
- 粘液僵尸 → 粘液之心（权重 1/11）

### 方块掉落
- 始冰矿 → 始冰（`rainbow:origin_ice`）
- 末地矿 → 末地原矿（`rainbow:raw_endore`）
- 末影篝火 → 末地石
- 旗帜工作台 → 工作台本身

### 钓鱼
- 添加 `rainbow:ccb`（权重 1/11）

### 猫的晨礼
- 添加粑粑（`alexscaves:guano`，权重 10）

### 佣兵无掉落
- 历史规则：被驯服生物（`OwnerName` 不为空）不掉落任何物品；此规则仍在 [server_scripts/Loot.js](server_scripts/Loot.js)，但第四条参考的 `pet_system` 已停用，且未清理该 `OwnerName` 残留。

### 灵脂蜡块 docker 掉落
- 被 `forge:spawn_type=MOB_SUMMONED` 且有 docker 数据的实体可配置额外掉落
- 新增 `rainbow:rainbow_chest` 战利品表，`rainbow:soul_hex_block` 标记的怪物击杀后触发该战利品

---

## 配方修改

> 实现：[server_scripts/Recipes.js](server_scripts/Recipes.js)

### 配方删除/替换
- 删除附魔金苹果配方
- 删除 7 个网关珍珠配方
- 删除 `environmental:cherry_pie` / `truffle_pie`
- 替换背包单元箱配方（铁粒 → 潜影盒）
- 删除虚空钢锭混合配方
- 删除 15+ 个 HMaG 物品配方

### 自定义配方（精选列表）

| 输出 | 配方简述 | 代码行 |
|------|----------|--------|
| `rainbow:super_mechanism` | 精密构件 + 下界之星 + 缠魂粉 → 序列组装（概率产出 + 废料返回） | L268-L279 |
| `rainbow:oil` (流体) | 粑粑 + 蟑螂翅碎片 → 加热搅拌 | L337 |
| `rainbow:number_water` (流体) | 超精密构件 + 石油 → 50mB 液态逻辑（60 tick） | L281 |
| `rainbow:miracle` | 液态逻辑 50mb → 七彩石 | L284 |
| `rainbow:rainbow_stone` | 9 种刚玉簇 → 9 个七彩石 | L447 |
| 逻辑数字合成 | 360 个配方：Num1 + Op + Num2 = 结果 | L460-L494 |
| `create:creative_motor` | 7x7 大型配方，消耗大量超精密构件 | L392-L400 |
| `rainbow:ice_tea` | 冰 + 柠檬 + 糖 → 农夫乐事烹饪（蜂蜜瓶容器） | L243-L249 |
| `rainbow:docker_ender` | 木板 + 末影箱 | L73-L76 |
| `rainbow:frostium_pickaxe` | 3x 始冰碎片 + 2x 木棍 | L258-L261 |
| `rainbow:amber_bee` | 琥珀好奇心 + 玻璃瓶 | L279 |
| `rainbow:controller` | 创造发射器 + 铁锭 + 铁按钮 | L212-L215 |
| `rainbow:oceantooth_necklace` | 海带 + 鲨鱼牙齿 | L105-L108 |
| `mysticartifacts:ender_kunai` | 虚空钢锭 + 紫水晶碎片 + 末影珍珠 | L197-L200 |
| 命名牌复制 | 线 + 木板 + 命名牌 → 保留模板不退材 | L225 |
| 传送石降价 | 绿宝石 + 末影珍珠 | L219 |
| 音乐播放器 | 唱片机 + 铁锭 + 红石 | L269 |
| 光盘刻录机 | 音符盒 + 铁锭 + 红石 | L272 |
| 计算机 | 红石灯 + 铁锭 + 红石中继器 | L275 |
| 下界反应堆 | 4x 下界合金锭 + 4x 黑曜石 + 钻石 | L424 |

### Create 产线配方（精选）

| 配方 | 说明 | 代码行 |
|------|------|--------|
| 熔渣 → 红石/萤石/铅/银 | 4 种副产品产线 | L312-L373 |
| 毒化烂泥 → 未加工废料 | 8x 废料 + 金属桶 | L178 |
| 黑石 → 煤炭 + 下界合金碎片 | 极低概率 (0.01%) | L306 |
| 泥土 → 燧石 | 粉碎，500tick | L222 |
| 下界岩量产 | 岩浆 + 圆石 + 煤粉 → 搅拌 | L316 |
| 黄铜块 | 锌块 + 铜块 → 加热搅拌 | L416 |
| 液态经验 → 青金石 | 200mb 经验 + 精炼石棉 | L419 |
| 超经验 | 古籍 + 青金石 + 1000mb 经验 → 超经验粒 → 超高热搅拌 | L344-L346 |
| 腐肉制作 | 咖喱肉类 → 缠魂 | L282 |
| 煤炭转化 | 木炭 → 缠魂（75% 概率） | L291 |
| 缠魂棒 | 烈焰棒 → 缠魂（75% 概率） | L300 |
| 臭屁瓶 | 粑粑 + 瓶装云 → 搅拌 | L334 |
| 细雪桶 | 水桶 → 缠魂 | L294 |
| 雪球 | 细雪桶 + 圆石 → 5x 雪球 + 桶 | L297 |
| 凋零骷髅头 | 玩家头 → 缠魂 | L343 |

### 切石机加强
- 铁门 → 3x 铁栏杆
- 大齿轮 → 小齿轮
- 大水车 → 水车
- 齿轮 → 传动杆
- 南瓜 → 雕刻南瓜

### 光源合成
- 火把 x1-9 → 对应亮度 1-9
- 灯笼 x1-6 → 对应亮度 10-15

### 斩切刀锻造升级
- 农夫乐事刀 + 对应材料 + `rainbow:cleaver_upgrade` → 对应 dungeon 斩切刀（锻造台）

---

## 标签系统

> 实现：[server_scripts/Tag.js](server_scripts/Tag.js)

### 物品标签
| 标签 | 内容 |
|------|------|
| `rainbow:food` | 所有食物（`global.foodlist`） |
| `curios:charm` | create 背罐、皇家法杖、死亡之眼、剑群护符、号角、虚空蠕虫之眼、冰茶 |
| `curios:back` | TNT/破片炸弹/孢子炸弹/末地烛/精灵/全部 16 种旗帜 |
| `curios:head` | 煎锅/金切肉刀/篮子（饕餮之锅由 MysticArtifacts 自带标签） |
| `skillwheel:skills` / `skillwheel:skills_ui` | 全部 21 个技能饰品 + 邪恶面具 |
| `skillwheel:submenu` | 天琴座 |
| `minecraft:arrows` | 霜冻箭/铅弹/TNT箭/毒性箭/幽匿箭/下界之声/空爆箭/虚空箭 |
| `rainbow:monster_meat` | 怪肉 |
| `rainbow:docker` | 4 种后室发射器 |
| `rainbow:oldbook` | 古籍（`quark:ancient_tome`） |
| `rainbow:food_tooltip` | 自动提示标签（atmospheric/cavedelight/dungeonsdelight/species） |
| `rainbow:pika` | 回旋镖（pickarang/flamerang） |
| ~~`offhandattack:is_duel` / `offhandattack:is_hands`~~ | 已注释停用；双持武器改由 [data/offhandattack/](data/offhandattack/) 的 `is_dual` 标签控制（铁/钻石/下界合金剑与斧） |
| `rainbow:venison` | 鹿肉（raw_venison/venison） |

### 方块标签
| 标签 | 内容 |
|------|------|
| `create:chest_mounted_storage` | 全部 quark 箱子（17 种）+ 虚空箱 |
| `rainbow:void_ore_replaceable` | 末地石 |
| `rainbow:archaeology` | 可疑的沙子/沙砾/灵魂沙等 6 种 |
| `rainbow:corundum_cluster` | 全部 9 种刚玉簇 |

---

## 声音系统

> 实现：[startup_scripts/sound.js](startup_scripts/sound.js)

自定义声音注册（16 个，全部为 `rainbow:voice.*` 前缀）：

- `rainbow:voice.skillwheel` - 技能轮盘通用音效
- `rainbow:voice.eye_of_satori` - 觉之瞳音效
- `rainbow:voice.whistle` - 战壕哨音效
- `rainbow:voice.null` - 空音效（天琴座）
- `rainbow:voice.inspiration` / `improvement` / `sonatina` / `the_end` - 天琴座·鼓舞/战曲/小奏/终曲
- `rainbow:voice.tenshi` - 迷你月球音效
- `rainbow:voice.man` - 曼巴之力音效
- `rainbow:voice.warning` - 警告音效
- `rainbow:voice.prayer` - 圣经祈祷音效
- `rainbow:voice.super_hormone` - 超级激素音效
- `rainbow:voice.kuchiyosenojutsu` - 口寄用之术音效
- `rainbow:voice.animals` - 动物音效

---

## 全局常量

> 启动常量：[startup_scripts/CONST.js](startup_scripts/CONST.js)（priority 20000）
> 服务器常量：[server_scripts/CONST.js](server_scripts/CONST.js)
> 客户端常量：[client_scripts/CONST.js](client_scripts/CONST.js)

- `global.foodlist` - 所有食物 ID 列表（server CONST.js 遍历全部物品填充）
- `global.swordlist` - 所有剑 ID 列表
- `global.attributes` - 所有属性 key 列表
- `global.deathRecords` - 死亡记录（[server_scripts/Plugins.js](server_scripts/Plugins.js)，供 `/back` 使用）
- `global.isEnabled` - UI 引导提示开关（[client_scripts/keytips/](client_scripts/keytips/)）
- `global.GeneEffectMap` - 基因效果映射表（已停用；[startup_scripts/gene_system/config.js](startup_scripts/gene_system/config.js) 整段注释）
- `global.CURIONUMBER = 4` - 饰品栏数量
- `global.CURSES` - 诅咒附魔列表（消失诅咒 + 绑定诅咒）
- `global.NEWFILENUMBER` - 新文件计数器
- `global.MAX_STORAGE = 20` - 最大存储量
- `global.biomelist` - 群系列表（60+ 群系，UTF+ 引用）
- `global.SUPER_MECHAISM` - 超精密构件合成成功率
- `global.COLORS` - 彩虹九色颜色映射
- `global.allEnchantments` - 全部附魔注册表导出
- `global.MATH_PI` - 硬编码 π 常量（Rhino 下 Math.PI 为 undefined，见 AGENTS.md 规范）
- `global._VERSION_CHECKS` / `global._VERSION_WARNINGS` - 模组版本检查配置与警告（[startup_scripts/version_check/](startup_scripts/version_check/)）
- `global.tpaRequests` - TPA 传送请求表（[server_scripts/Plugins.js](server_scripts/Plugins.js)）

> 各端 CONST.js 还集中加载 Java 类（含 tryLoadClass 容错，如 CombatRoll、FieldGuide、Tide、Cataclysm 系列类），规范见 AGENTS.md：`Java.loadClass` 只允许写在 CONST.js。

---

## 全局工具库

跨系统共享的工具函数（同文件夹内可直接调用，跨脚本经 `global.*` 访问）。

| 文件 | 主要导出 | 说明 |
|------|----------|------|
| [server_scripts/Utils.js](server_scripts/Utils.js) | `everyTicks`、`randomBool`、`randomInRange`、`SecoundToTick`、`isEnemy`、`nbtToJs`、船/矿车转化、结构与群系查询 | 通用工具库，含调试命令 `/getblock`、`/getplayer` |
| [startup_scripts/Utils.js](startup_scripts/Utils.js) | `getMaterialJS` 材质表、GLFW 键值表、按键查询、原版物品冷却反射工具链 | 冷却窗口前移（`global.shiftCooldownWindowById` 等）保持总时长基准，经 `kubejs_cd_shift` 通道同步客户端蒙版 |
| [server_scripts/Utils_Curios.js](server_scripts/Utils_Curios.js) | `hasCurios`、`listCurios*`、`getCuriosItem*`、槽位增删锁 `CuriosSlotMethod` | Curios 只读/管理封装 |
| [startup_scripts/Utils_Curios.js](startup_scripts/Utils_Curios.js) | 同上 + `canUnequipNotOnCooldown` | 通用卸下判定，被全包 Capability 构建器复用 |
| [server_scripts/combatroll_util.js](server_scripts/combatroll_util.js) | `combatRollCanRoll`、`combatRollTrigger`、`combatRollPerfectDodge`、`getCombatRollInfo` | CombatRoll 翻滚服务端复刻（含翻滚无敌窗口反射；真实翻滚状态由客户端独占） |
| [server_scripts/fieldguide_reader.js](server_scripts/fieldguide_reader.js) | `global.FieldGuideReader`（`/fgreader` 命令） | Field-Guide 图鉴收集进度读取 |
| [server_scripts/freeze_util.js](server_scripts/freeze_util.js) | `global.freezeEntity`、`global.isFrozen`、`global.unfreezeEntity` 等 | Tide `FreezableMob` 冻结封装 |
| [server_scripts/MobEffectsVFX_Helper.js](server_scripts/MobEffectsVFX_Helper.js) | `global.MobEffectsVFX.spawnEffectParticles` | 按药水效果逻辑生成上升/下降彩色粒子 |
| [server_scripts/morefire_compat.js](server_scripts/morefire_compat.js) | `configureFire` | MoreFire 各模组火焰定义（原版/灵魂火/活体火/末影火/远古火/铜火） |
| [client_scripts/camera_utils.js](client_scripts/camera_utils.js) | `global.setCameraEntity`、`global.resetCamera` | 视角切换公共封装（觉之瞳附身视角等使用） |

---

## 方块交互机制

> 实现：[server_scripts/discord.js](server_scripts/discord.js)、[server_scripts/BlockEvents.js](server_scripts/BlockEvents.js)

### 发射器末影珍珠骑乘
发射器发射末影珍珠时，同时生成一个 `falling_block`（伪装成发射器）骑乘在珍珠上飞行。

> [server_scripts/discord.js#L35-L63](server_scripts/discord.js#L35-L63)

### Create 扳手旋转原版红石方块
手持 `create:wrench` 右键活塞/发射器/投掷器/漏斗/观察者/中继器/比较器，按 Create 逻辑旋转方向。

> [server_scripts/discord.js#L65-L125](server_scripts/discord.js#L65-L125)

### Shift+右键调整音符盒音调
潜行右键音符盒降低一个半音，播放声音和音符粒子。

> [server_scripts/discord.js#L128-L172](server_scripts/discord.js#L128-L172)

### 虚空矿石传送机制
挖掘虚空矿 80% 概率传送到周围末地石位置。

> [server_scripts/discord.js#L200-L241](server_scripts/discord.js#L200-L241)

### Create 流体管道窗口切换
空手右键 `create:encased_fluid_pipe` 切换管道窗口开关。

> [server_scripts/BlockEvents.js#L104-L121](server_scripts/BlockEvents.js#L104-L121)

### 捏雪球
空手右键雪块/雪层获得雪球（消耗 1 饱食度）。

> [server_scripts/BlockEvents.js#L66-L68](server_scripts/BlockEvents.js#L66-L68)

### 切洋葱效果
在砧板上切洋葱/巨型洋葱时，攻击半径内恶魂、转化黑曜石为哭泣黑曜石。

> [server_scripts/BlockEvents.js#L72-L79](server_scripts/BlockEvents.js#L72-L79)

### 远程标靶信号器
潜行右键靶子绑定坐标和维度，跨维度远程发送红石信号。

> [server_scripts/BlockEvents.js#L254-L284](server_scripts/BlockEvents.js#L254-L284)

### 末影 Docker 绑定
潜行右键绑定玩家 UUID，Shift+右键循环切换 6 种模式，普通右键打开 ApricityUI 控制面板。

> [server_scripts/docker/docker_interaction.js](server_scripts/docker/docker_interaction.js)

---

## 杂项机制

### 实体替换
> [server_scripts/EntityEvents.js#L100-L106](server_scripts/EntityEvents.js#L100-L106)

- `shifted_lens:flying_fish` → 替换为 `alexsmobs:flying_fish`

### 实体禁生成
> [server_scripts/EntityEvents.js#L67-L96](server_scripts/EntityEvents.js#L67-L96)

- 禁止 `youkaisfeasts:deer` 和 `youkaisfeasts:crab` 生成

### 自爆背包
> [server_scripts/EntityEvents.js#L137-L159](server_scripts/EntityEvents.js#L137-L159)

死亡时如果背部饰品栏有爆炸物，自动召唤对应爆炸实体并清空槽位：
- TNT → `minecraft:tnt`
- 破片炸弹 → `oreganized:shrapnel_bomb`
- 孢子炸弹 → `savage_and_ravage:spore_bomb`
- 核弹 → `alexscaves:nuclear_bomb`（播放核弹警报，延迟 2 秒爆炸）

### 黏液棒脱衣
> [server_scripts/EntityEvents.js#L11-L25](server_scripts/EntityEvents.js#L11-L25)

手持黏液棒攻击生物，移除其所有护甲并掉落。

### 撼俑免疫动能伤害
> [server_scripts/EntityEvents.js#L28-L30](server_scripts/EntityEvents.js#L28-L30)

`species:quake` 免疫 `generic` 类型伤害（防止崩溃）。

### 赌徒骰子冷却
> [server_scripts/EntityEvents.js#L165-L175](server_scripts/EntityEvents.js#L165-L175)

击杀生物时根据幸运值概率重置主副手物品冷却。

### 怪物护符狂暴
> [server_scripts/EntityEvents.js#L177-L179](server_scripts/EntityEvents.js#L177-L179)

佩戴怪物猎人勋章击杀生物获得狂暴效果 5 秒。

### 大师球 + 莉莉丝拥抱：灵魂替死
> [server_scripts/EntityEvents.js#L110-L134](server_scripts/EntityEvents.js#L110-L134)

同时佩戴大师球（`rainbow:dead_river`）和莉莉丝之拥时，致死伤害消耗 1 灵魂抵消，回满血量。

### 矿车/船安装
> [server_scripts/ItemEvents.js](server_scripts/ItemEvents.js)

手持箱子右键船 → 转化为箱船；手持箱子/熔炉/TNT/漏斗等右键矿车 → 转化为对应功能矿车。

### 回旋镖抛掷
> [server_scripts/ItemEvents.js](server_scripts/ItemEvents.js)

右键带 `#rainbow:pika` 标签的回旋镖（pickarang/flamerang），自动抛掷背包中所有回旋镖。

### 纸潜行右键
> [server_scripts/ItemEvents.js](server_scripts/ItemEvents.js)

消耗纸获得粑粑（恶搞功能）。

### 月光水晶右键看月亮
> [server_scripts/ItemEvents.js](server_scripts/ItemEvents.js)

获得迷你月球。

### 悬赏委托书校验
> [校验与传送门触发逻辑](server_scripts/bounty_system/main.js)

### 下界音之器
> tooltip：[client_scripts/tooltips.js#L411-L413](client_scripts/tooltips.js#L411-L413)

`rainbow:docker_nether_on` 收集附近唱片机音乐，产生下界之音。配方使用 `rainbow:docker_nether_off` + 钻石。

### 村民英雄礼物
> 已注释：[server_scripts/Loot.js#L68-L121](server_scripts/Loot.js#L68-L121)

各职业村民英雄礼物表（已注释）：
- 制箭师 → 鲨鱼牙箭
- 屠夫 → 血肉巧克力慕斯
- 牧师 → 附魔金苹果
- 农民 → 滕州大肉面
- 渔夫 → 鳞甲
- 皮匠 → 熊皮
- 图书管理员 → 精准采集附魔书
- 石匠 → 武器大师勋章
- 武器匠 → 净化绢布
- 工具匠 → 黏液棒

### 切洋葱获得蔬菜皮
> [server_scripts/Recipes.js#L96-L103](server_scripts/Recipes.js#L96-L103)

农夫乐事切洋葱额外产出 `overweight_farming:vegetable_peels`。

### 逻辑数字运算
> [server_scripts/Recipes.js#L460-L494](server_scripts/Recipes.js#L460-L494)

360 个自动生成配方：任意两个逻辑数字 + 运算符 → 计算结果（不可计算时产出 `missingno`）。

### 七彩石材料转化
> [server_scripts/Recipes.js#L449-L451](server_scripts/Recipes.js#L449-L451)

七彩石 + Create 材料 + 岩浆 → 64 个该材料（循环量产）。

### 说明书配方
> [server_scripts/Recipes.js#L194](server_scripts/Recipes.js#L194)

泥土 → Patchouli 百科全书。

### 创造蛋糕
> [server_scripts/Recipes.js#L209](server_scripts/Recipes.js#L209)

`missingno` + `plus` + `plus` → 创造性闪耀蛋糕。

### 月光捕捉彩蛋
> [server_scripts/moon_capture/main.js](server_scripts/moon_capture/main.js)

夜晚（主世界、视线无遮挡）按太阳角反推月亮方位，pitch 误差 ≤2.825° 且方位在时间窗口内判定「看月亮成功」：
- 手持木棍右键看月亮 → 消耗木棍获得 `rainbow:mini_moon`
- 手持迷你月球右键 → 执行 `/clanginghowl meteor_shower start` 召唤流星雨并消耗

### 食物摊椅子
> [server_scripts/food_stall/food_stall_chairs.js](server_scripts/food_stall/food_stall_chairs.js)

帕瓦椅子 `rainbow:food_stall_chairs`：右键生成隐形标记盔甲架作为座位并骑乘坐下，坐椅玩家无敌；再次右键下车，潜行右键收回方块归还物品；破坏拦截（创造模式除外），`PlayerEvents.tick` 每 10 tick 校验座位生命周期。

### 实体生成黑名单 (inControl)
> [server_scripts/inControl/main.js](server_scripts/inControl/main.js)

`EntityEvents.spawned` 拦截黑名单实体（当前仅 `species:treeper`）禁止生成。

### 虚空蠕虫传送门补丁 (IA)
> [server_scripts/IA/IA_void.js](server_scripts/IA/IA_void.js)

Alex's Mobs 虚空蠕虫体节经传送门时（`PortalTicks==5`）自动施加 `rainbow:void` 效果（头部除外），沿体节链遍历并用 persistentData 防止重复施加。

### 饰品槽位重置
> [server_scripts/curios_initialization/main.js](server_scripts/curios_initialization/main.js)

玩家登录时强制头部槽位为 1，并遍历槽位类型移除历史遗留的旧自定义饰品槽，防止饰品栏混乱。

### 第三方物品 Curios 挂载
> [startup_scripts/ItemEvents.js](startup_scripts/ItemEvents.js)

为其他模组物品挂载 Curios 能力与属性：锡纸/鞍背蛋韧性、魔术硬币闪避、滴水兽护甲、动能核心限戴、百鱼全书按 Tide 图鉴进度发里程碑奖励、铜套/银套/防爆套属性、Cataclysm 饰品 charm 栏补属性、新手腰带翻滚强化等。

### 百鱼手册
> 规则：[startup_scripts/fishing_journal/rules.js](startup_scripts/fishing_journal/rules.js)，实现：[startup_scripts/fishing_journal/main.js](startup_scripts/fishing_journal/main.js)

旧版“按图鉴进度给幸运”已移除，改为两套独立奖励：

| 触发 | 奖励 |
|------|------|
| 佩戴手册达到 10% | 鱼饵×8、鱼片×4 |
| 佩戴手册达到 25% | 鱼类探测器、幸运鱼饵×4、绿宝石×4 |
| 佩戴手册达到 50% | 农历、天气收音机、木箱 |
| 佩戴手册达到 75% | 钻石钓竿、深渊鱼饵×4、紫珀箱 |
| 佩戴手册达到 100% | 幸运符文、迈达斯钓竿、黑曜石箱×2 |
| 钓到稀有鱼类 | 鱼饵×2、绿宝石×1 |
| 钓到极稀有鱼类 | 幸运鱼饵×2、鹦鹉螺壳×1 |
| 钓到传说鱼类 | 磁力鱼饵×2、海洋之心×1、木箱×1 |

里程碑每个玩家永久只领一次，领取进度保存在玩家 `persistentData.fish_journal_milestone`；特殊鱼类奖励每次钓获都会发放，不需要佩戴手册。手册 tooltip 会显示已同步的当前图鉴进度。

---

## 开发辅助与测试

| 目录/文件 | 说明 |
|-----------|------|
| [tools/tests/](tools/tests/) | PowerShell 契约测试，对脚本源码做正则断言（输出 PASS / 抛出失败）：`ancientaegis`（组队逻辑）、`dyeing_const`（Dyeing 类真实加载）、`ice_lantern`（冰灯冻结技能）、`power_sword`（验证整项注释停用，原代码保留供恢复）、`rainbow_duel`（UUID 连击 + 闪避属性）、`stealth_system`（CompoundTag 读取）、`whistle_personal_world`（个人维度传送）、`wooden_sword_inlay`（木剑镶嵌接线与规范）、`apostle_rhino`（Rhino 引擎中的使徒脚本检查；目录另有 2 个 Java 辅助源文件） |
| [tests/](tests/) | `node --test "tests/*.test.cjs"` 事件替身逻辑测试，主要包括：`blood_moon`（血月调度与迷你 Boss）、`backroom_hunters`（后室追猎者）、`bounty_system`（ApricityUI 悬赏板与坐标/传送门契约）、`combat_rebalance`（战斗重平衡）、`damage_indicators`（伤害数字格式化与颜色/暴击合并）、`dyeing_cleanup_order`、`food_tooltip`、`holy_blood`、`parasite_moon`、`perf_bench`、`perf_commands`、`relic_element_awakening`、`sharpshooter_charm`、`soul_diamond`、`soul_flamethrower`、`whistle_return`、`wooden_sword_inlay`、`alien_meteor`、`apostle`。这些测试主要验证事件替身/静态行为，不能替代游戏内实测。 |
| [docs/superpowers/](docs/superpowers/) | 功能设计文档，specs（设计）与 plans（实现）成对维护：炮击标定器（2026-09-04）、小宇宙物品（2026-09-07）、使徒实体（2026-09-27） |
| [model_sources/](model_sources/) | Blockbench 工程源文件（`apostle/` 使徒实体含改版备份与渲染图），最终导出到 `assets/rainbow/geo` 与 `textures` |
| [probe/](probe/) | ProbeJS 生成的 TypeScript 类型（`probe/generated/`），配合 [jsconfig.json](jsconfig.json) 与 [.vscode/settings.json](.vscode/settings.json) 提供编辑器补全 |
| [config-manager/](config-manager/) / [default-config-manager/](default-config-manager/) | 各模组配置的受管备份与默认配置（含 `createbigcannons-server.toml` 中文注释版、`create-server.toml` 风扇 39 tick 配平） |
| [startup_scripts/ForgeEvents/README.md](startup_scripts/ForgeEvents/README.md) | 战斗事件目录自述：主入口调用顺序契约、新增伤害功能六步流程、编码约定与验证清单 |
| 杂项 | [startup_scripts/Title.js](startup_scripts/Title.js)（模组显示名改为 Crafty Core Builders）、[startup_scripts/Modification.js](startup_scripts/Modification.js)（火盆匣挖掘速度 / 隐匿腰带潜行属性）、[client_scripts/utils/getUI.js](client_scripts/utils/getUI.js)（GUI 调试，默认关闭）、[server_scripts/Tag.js](server_scripts/Tag.js)（`shiledattack:charge_attack` 标签添加原版木剑） |

测试命令：`pwsh tools/tests/<名称>_contract_test.ps1`（源码契约）、`node --test "tests/*.test.cjs"`（事件替身逻辑）。

> 数据包补充：[data/createbigcannons/](data/createbigcannons/) 大口径炮弹秒杀属性、[data/create/](data/create/) 土豆炮自定义弹药 `rainbow:shit`（粘附+缓慢）、[data/dialog/](data/dialog/) 对话示例（垃圾桶按钮触发 `/dialog show hello_world`）、[data/rainbow/](data/rainbow/) 另含虚空矿/始冰矿世界生成与宝箱吊坠战利品表、[data/offhandattack/](data/offhandattack/) 可双持武器标签。
