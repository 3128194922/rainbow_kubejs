// priority: 2000
// ==========================================
// 🔢 常量定义与初始化脚本
// ==========================================

const Integer = Java.loadClass("java.lang.Integer");
const ForgeRegistries = Java.loadClass("net.minecraftforge.registries.ForgeRegistries");
const Vec3 = Java.loadClass("net.minecraft.world.phys.Vec3");
const DamageTypeTags = Java.loadClass('net.minecraft.tags.DamageTypeTags')
//const FlameProjectileEntity = Java.loadClass("dev.hexnowloading.dungeonnowloading.entity.projectile.FlameProjectileEntity");
//const DNLEntityTypes = Java.loadClass("dev.hexnowloading.dungeonnowloading.registry.DNLEntityTypes");
//const BackpackHelper = Java.loadClass('com.mrcrayfish.backpacked.BackpackHelper')
const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
const Registries = Java.loadClass("net.minecraft.core.registries.Registries");
const Mob = Java.loadClass('net.minecraft.world.entity.Mob')
const AABB = Java.loadClass('net.minecraft.world.phys.AABB')
const MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
const InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
const TamableAnimal = Java.loadClass('net.minecraft.world.entity.TamableAnimal');
const NearestAttackableTargetGoal = Java.loadClass("net.minecraft.world.entity.ai.goal.target.NearestAttackableTargetGoal")
const SpiderTargetGoal = Java.loadClass("net.minecraft.world.entity.monster.Spider$SpiderTargetGoal")
const HurtByTargetGoal = Java.loadClass("net.minecraft.world.entity.ai.goal.target.HurtByTargetGoal")
const MeleeAttackGoal = Java.loadClass("net.minecraft.world.entity.ai.goal.MeleeAttackGoal")
const PathfinderMob = Java.loadClass("net.minecraft.world.entity.PathfinderMob")
const IronGolem = Java.loadClass("net.minecraft.world.entity.animal.IronGolem")
const LivingEntity = Java.loadClass("net.minecraft.world.entity.LivingEntity")
const CustomGoal = Java.loadClass("net.liopyu.entityjs.util.ai.CustomGoal")
const FlyingMob = Java.loadClass("net.minecraft.world.entity.FlyingMob")
const ClipContext = Java.loadClass("net.minecraft.world.level.ClipContext")
const HitResultType = Java.loadClass("net.minecraft.world.phys.HitResult$Type")
const Pickarang = Java.loadClass("org.violetmoon.quark.content.tools.entity.rang.Pickarang");
const ServerPlayer = Java.loadClass("net.minecraft.server.level.ServerPlayer");
const PickarangModule = Java.loadClass("org.violetmoon.quark.content.tools.module.PickarangModule");

const ServerLevel = Java.loadClass('net.minecraft.server.level.ServerLevel')
// /home：在 MiniWorldApi 等可选依赖加载前先取得原版玩家类，避免可选类缺失中断后续常量。
const HomePlayerClass = Java.loadClass('net.minecraft.world.entity.player.Player')
const Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
const TagKey = Java.loadClass('net.minecraft.tags.TagKey')
const Registry = Java.loadClass('net.minecraft.core.Registry')
const SpeciesDamageTypes = Java.loadClass('com.ninni.species.registry.SpeciesDamageTypes')
const SpeciesParticles = Java.loadClass('com.ninni.species.registry.SpeciesParticles')
const SpeciesSoundEvents = Java.loadClass('com.ninni.species.registry.SpeciesSoundEvents')
const SoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')
const Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster')
const DeathLaserBeam = Java.loadClass('com.github.L_Ender.cataclysm.entity.projectile.Death_Laser_Beam_Entity')
const RemovalReason = Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason')
const DEFAULT_IGNORE_TAG = TagKey.create(Registries.ENTITY_TYPE, new ResourceLocation("species", "cant_be_damaged_by_dummy"))

const Spectre = Java.loadClass('com.ninni.species.server.entity.mob.update_3.Spectre');
const BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
// 后室黑暗机制：读取玩家所在方块的光照层级（LightLayer.BLOCK）。
const LightLayer = Java.loadClass('net.minecraft.world.level.LightLayer');
// 悬赏安全坐标：读取不把树叶当落脚地面的高度图类型。
const HeightmapTypes = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
const DoubleArgumentType = Java.loadClass('com.mojang.brigadier.arguments.DoubleArgumentType')
const Component = Java.loadClass('net.minecraft.network.chat.Component')
const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
const ListTag = Java.loadClass('net.minecraft.nbt.ListTag')
const Direction = Java.loadClass('net.minecraft.core.Direction')
const DirectionAxisDirection = Java.loadClass('net.minecraft.core.Direction$AxisDirection')
const DirectionAxis = Java.loadClass('net.minecraft.core.Direction$Axis')
// CBC 瞄准: 炮塔基座方块状态属性 (VERTICAL_DIRECTION: down=正立/up=倒置)
const BlockStateProperties = Java.loadClass('net.minecraft.world.level.block.state.properties.BlockStateProperties')

// Dyeing mod: UV/油漆/区域油漆/屏幕覆盖层等实体染色数据入口（服务端）
// Dyeing 模组：使用 2dyeing-1.0.0.jar 的实际 Java 包名。
const DyeingMod = Java.loadClass('com.dyeing.DyeingMod')

// 通灵卷轴技能: 可投掷物判定类（弹射体类层次）
const ThrowableItemProjectile = Java.loadClass('net.minecraft.world.entity.projectile.ThrowableItemProjectile')
// 使徒冲刺撞击: 实体碰撞移动类型（SELF 模式，冲刺位移自动处理撞墙停止）
const MoverType = Java.loadClass('net.minecraft.world.entity.MoverType')
const AbstractArrow = Java.loadClass('net.minecraft.world.entity.projectile.AbstractArrow')
const Projectile = Java.loadClass('net.minecraft.world.entity.projectile.Projectile')
// 先驱者动力剑已整项注释停用；其 GeckoJS 动画接口随技能逻辑一并停用。
//const GeoItem = Java.loadClass('software.bernie.geckolib.animatable.GeoItem')

// 第一阶段规范整理：服务端所有 Java 类统一在本文件加载，并使用无 $ 前缀变量。
const SwordItem = Java.loadClass('net.minecraft.world.item.SwordItem')
// 武器标签：近战武器覆盖剑/斧/三叉戟；弓/弩等 ProjectileWeaponItem 明确排除。
const AxeItem = Java.loadClass('net.minecraft.world.item.AxeItem')
const TridentItem = Java.loadClass('net.minecraft.world.item.TridentItem')
const ProjectileWeaponItem = Java.loadClass('net.minecraft.world.item.ProjectileWeaponItem')
// 纯挖掘工具不进入武器标签；斧已在上方单独判定。
const PickaxeItem = Java.loadClass('net.minecraft.world.item.PickaxeItem')
const ShovelItem = Java.loadClass('net.minecraft.world.item.ShovelItem')
const HoeItem = Java.loadClass('net.minecraft.world.item.HoeItem')
const EnchantmentHelper = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper')
const UUID = Java.loadClass('java.util.UUID')
// 小宇宙物品：个人世界进入与返回 API（由 miniWorld 模组提供）
const MiniWorldApi = Java.loadClass('com.miniworld.api.MiniWorldApi')
const ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
// 鸦羽骨哨：为非玩家实体跨维度传送到 miniWorld 地块出生点提供 Forge 传送器接口
const ITeleporter = Java.loadClass('net.minecraftforge.common.util.ITeleporter')
const PortalInfo = Java.loadClass('net.minecraft.world.level.portal.PortalInfo')
const Player = Java.loadClass('net.minecraft.world.entity.player.Player')
const CuriosApi = Java.loadClass('top.theillusivec4.curios.api.CuriosApi')
// Living Wind：风暴精华主动技能读取/修改服务端风向
const LivingWindApi = Java.tryLoadClass('com.macatmovie.livingwind.api.WindApi')
const LivingWindSavedData = Java.tryLoadClass('com.macatmovie.livingwind.server.WindSavedData')
const LivingWindNetworking = Java.tryLoadClass('com.macatmovie.livingwind.network.WindNetworking')
const FreezableMob = Java.loadClass('com.li64.tide.data.FreezableMob')
const DispenserBlock = Java.loadClass('net.minecraft.world.level.block.DispenserBlock')
const MobCategory = Java.loadClass('net.minecraft.world.entity.MobCategory')
const SimpleMenuProvider = Java.loadClass('net.minecraft.world.SimpleMenuProvider')
const CraftingMenu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu')
const ChestMenu = Java.loadClass('net.minecraft.world.inventory.ChestMenu')
const Optional = Java.loadClass('java.util.Optional')
const JavaBoolean = Java.loadClass('java.lang.Boolean')
const AttributeModifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
const AttributeModifierOperation = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
const JavaString = Java.loadClass('java.lang.String')
const MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
const FluidTags = Java.loadClass('net.minecraft.tags.FluidTags')
const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const MATH_PI = 3.141592653589793

// 迷你Boss词条系统：装备槽位（缴械词条卸甲用）
const EquipmentSlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
// 迷你Boss词条系统：爆炸破坏模式（自爆词条，BLOCKS=破坏方块）
const LevelExplosionInteraction = Java.loadClass('net.minecraft.world.level.Level$ExplosionInteraction')
// 自爆背包：引信炸弹实体。构造器直接接收 owner，爆炸伤害才会归属佩戴者。
const PrimedTnt = Java.loadClass('net.minecraft.world.entity.item.PrimedTnt')
const ShrapnelBomb = Java.tryLoadClass('galena.oreganized.content.entity.ShrapnelBomb')
const SporeBomb = Java.tryLoadClass('com.teamabnormals.savage_and_ravage.common.entity.item.SporeBomb')
// 迷你Boss词条系统：药水效果分类（驱散词条判定正面效果）
const MobEffectCategory = Java.loadClass('net.minecraft.world.effect.MobEffectCategory')
// 迷你Boss词条系统：方块注册表（演化蜘蛛词条放置蜘蛛网）
const Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks')

// 登录系统（login_system）：游戏模式枚举（生存↔观察者切换）用于锁定/恢复玩家模式。
// 密码哈希本体是 java.security.MessageDigest（不在 KubeJS 类过滤器禁用名单内），
// 用 tryLoadClass 兜底：万一被拦截也不会让 CONST.js 整体加载失败。
const GameType = Java.loadClass('net.minecraft.world.level.GameType')
const MessageDigest = Java.tryLoadClass('java.security.MessageDigest')

// 可选模组类：用 tryLoadClass 保持原脚本的缺失模组容错行为。
const CombatRoll = Java.tryLoadClass('net.combatroll.CombatRoll')
const CombatRollEnchantments = Java.tryLoadClass('net.combatroll.api.Enchantments_CombatRoll')
const FieldGuideProgressManager = Java.tryLoadClass('com.evandev.fieldguide.server.progress.FieldGuideProgressManager')
const FieldGuidePlayerProgress = Java.tryLoadClass('com.evandev.fieldguide.server.progress.PlayerFieldGuideProgress')
const FieldGuideServerManager = Java.tryLoadClass('com.evandev.fieldguide.server.ServerFieldGuideManager')
// 后室追猎者：读取正式模组的本局记录；缺少模组时不阻断其他服务端脚本。
const BackroomRunData = Java.tryLoadClass('com.servermod.backroomroguelike.session.BackroomRunData')
const BackroomRunManager = Java.tryLoadClass('com.servermod.backroomroguelike.session.BackroomRunManager')
// 后室追猎者：走 Forge 出生初始化事件，保留突变生物的原生装备和第三方生成钩子。
const ForgeEventFactory = Java.loadClass('net.minecraftforge.event.ForgeEventFactory')
const MobSpawnType = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
const TideUtils = Java.tryLoadClass('com.li64.tide.util.TideUtils')
const ThermometerItem = Java.tryLoadClass('galena.oreganized.content.item.ThermometerItem')
// MineTeam 队伍：心脏召唤物读取玩家有效颜色、写入同一颜色队伍；缺失模组时不阻断其他脚本。
const MineTeamUtil = Java.tryLoadClass('com.xiaohunao.mine_team.common.util.TeamUtil')
const MineTeamSync = Java.tryLoadClass('com.xiaohunao.mine_team.common.team.TeamSync')
// 传送门编队：用 MineTeam 公开 API 创建/分配隐藏队伍；缺失模组时不阻断其他脚本。
const MineTeamAPI = Java.tryLoadClass('com.xiaohunao.mine_team.api.MineTeamAPI')
//const FireManager = Java.loadClass('it.crystalnest.soul_fire_d.api.FireManager')
//const Fire = Java.loadClass('it.crystalnest.soul_fire_d.api.Fire')
const BiConsumer = Java.loadClass('java.util.function.BiConsumer')
//const FireTyped = Java.loadClass('it.crystalnest.soul_fire_d.api.type.FireTyped')
const CombatRollResourceLocation = ResourceLocation
const CombatRollEnchantmentHelper = EnchantmentHelper
const CombatRollAttributes = Attributes
const CombatRollLivingEntity = LivingEntity

// 先驱者系统使用的 Forge/Cataclysm 类集中加载，避免在功能脚本内重复加载。
const LivingDamageEvent = Java.loadClass('net.minecraftforge.event.entity.living.LivingDamageEvent')
// 迷你Boss 已迁移到 MiniBoss mod；KubeJS 只保留桥接，不再加载旧 IA/effects/main 逻辑。
const MiniBossApi = Java.tryLoadClass('com.rainbow.miniboss.api.MiniBossApi')

// Hunting Quest 1.2.2 的原生任务板入口，供傻子村民交互使用。
const RainbowHuntingQuestGuildCore = Java.tryLoadClass('com.kuzhi.huntingquest.block.GuildCoreBlock')
const WitherHomingMissile = Java.loadClass('com.github.L_Ender.cataclysm.entity.projectile.Wither_Homing_Missile_Entity')
const IAnimatedEntity = Java.loadClass('com.github.L_Ender.lionfishapi.server.animation.IAnimatedEntity')
const AnimationHandler = Java.loadClass('com.github.L_Ender.lionfishapi.server.animation.AnimationHandler')
const TheHarbinger = Java.loadClass('com.github.L_Ender.cataclysm.entity.AnimationMonster.BossMonsters.The_Harbinger_Entity')
const ModEntities = Java.loadClass('com.github.L_Ender.cataclysm.init.ModEntities')
const WitherMissile = Java.loadClass('com.github.L_Ender.cataclysm.entity.projectile.Wither_Missile_Entity')

// 性能监测（system/perf）：纳秒级计时。
// 注意：java.lang.System/Runtime 被 KubeJS 类过滤器默认拒绝（内置插件 deny "java.lang" 前缀，
// classfilter.txt 仅从 mod jar 内读取，用户侧无法放开），
// 改用 net.minecraft.Util.getNanos()（内部即 System.nanoTime()，纳秒精度相同）；
// JVM 内存读取无允许的替代类，monitor 已移除内存指标。
const MCUtil = Java.loadClass('net.minecraft.Util')
// 性能监测（system/perf）：/perf 命令的整数参数解析
const IntegerArgumentType = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')


global.foodlist = []; //食物列表初始化
global.swordlist = []; //剑列表初始化
global.weaponlist = []; //武器列表初始化（供 rainbow:weapons 标签使用）
// 食物稳定下标表：保留原数组供随机选择，同时支持常数时间反查。
global.foodlistIndex = {};

// 远程武器排除表：弓弩/枪械/投掷武器不进入武器标签，也不触发近战无敌帧惩罚。
// 原版弓弩可由 ProjectileWeaponItem 识别，这里补充模组枪械与特殊远程物品。
const RANGED_WEAPON_IDS = {
    'minecraft:bow': true,
    'minecraft:crossbow': true,
    'tkgun:portable_launcher': true,
    'tkgun:auto_portable_launcher': true,
    'tkgun:bowgun': true,
    'tkgun:abyssal_ancient_cannon': true,
    'tkgun:veritas_et_justitia': true,
    'irons_artifice:flintlock': true,
    'irons_artifice:musket': true,
    'irons_artifice:blunderbuss': true,
    'irons_artifice:blackpowder_revolver': true,
    'irons_artifice:six_shooter': true,
    'irons_artifice:arquebus': true,
    'irons_artifice:clockwork_rifle': true,
    'netherexp:shotgun_fist': true,
    'netherexp:pump_charge_shotgun': true,
    'netherexp:jackhammer_fist': true,
    'cataclysm:cursed_bow': true,
    'cataclysm:wither_assault_shoulder_weapon': true,
    'cataclysm:void_assault_shoulder_weapon': true,
    'cataclysm:laser_gatling': true,
    'cataclysm:astrape': true,
    'cataclysm:ceraunus': true,
    'cataclysm:wrath_of_the_desert': true,
    'quark:pickarang': true,
    'quark:flamerang': true,
    'royalvariations:royal_bow': true,
    'royalvariations:royal_staff': true,
    'tide:starlight_bow': true,
    'alexsmobsdelight:banana_bow': true,
    'mutantmore:adaptive_crossbow': true,
    'scepterofdominion:dominion_scepter': true,
    'scepterofdominion:scepter_of_dominion': true
};

function isRangedWeaponId(itemId) {
    return RANGED_WEAPON_IDS[String(itemId)] === true;
}

// 允许 startup_scripts 的近战判定复用同一份远程武器名单。
global.isRangedWeaponId = isRangedWeaponId;

/**
 * 计算物品在主手时的攻击力：玩家基础攻击力 1 + 物品主手攻击力修饰符。
 * 仅用于武器识别；攻击力修饰符多数为 ADDITION，按数值累加即可满足阈值判断。
 */
function getItemAttackDamage(itemStack) {
    try {
        if (itemStack == null || itemStack.isEmpty()) return 1.0;
        let modifiers = itemStack.getAttributeModifiers(EquipmentSlot.MAINHAND);
        if (modifiers == null) return 1.0;
        let attackModifiers = modifiers.get(Attributes.ATTACK_DAMAGE);
        if (attackModifiers == null) return 1.0;

        let bonus = 0.0;
        let iterator = attackModifiers.iterator();
        while (iterator.hasNext()) {
            let modifier = iterator.next();
            bonus += modifier.getAmount();
        }
        return 1.0 + bonus;
    } catch (e) {
        console.log("武器标签：读取攻击力失败: " + e);
        return 1.0;
    }
}

/**
 * 判断物品是否属于武器：
 * 1. 剑/斧/三叉戟等近战类直接判定；
 * 2. 弓弩/枪械/投掷武器明确排除；
 * 3. 其他自定义近战武器按主手攻击力 > 1 识别；
 * 4. 镐/锹/锄不因攻击力被误判为武器。
 */
function isWeaponItem(item, itemStack) {
    if (item == null) return false;
    if (item instanceof SwordItem) return true;
    if (item instanceof AxeItem) return true;
    if (item instanceof TridentItem) return true;
    if (item instanceof ProjectileWeaponItem) return false;
    if (isRangedWeaponId(itemStack.getId())) return false;
    if (item instanceof PickaxeItem || item instanceof ShovelItem || item instanceof HoeItem) return false;
    return getItemAttackDamage(itemStack) > 1.0;
}

// 物品同化配置
/*global.UNIFIED_ITEMS = [
    {
        tag: 'rainbow:pomegranate',
        items: ['collectorsreap:pomegranate', 'fruitfulfun:pomegranate']
    }
    // 可以在这里继续添加其他需要同化的物品组
];*/

// 遍历所有物品，将可食用物品加入 global.foodlist
Ingredient.all.itemIds.forEach(itemId => {
    const itemStack = Item.of(itemId);
    const item = itemStack.item;
    if (item.foodProperties) {
        if (global.foodlistIndex[String(itemId)] === undefined) global.foodlistIndex[String(itemId)] = global.foodlist.length;
        global.foodlist.push(itemId);
    }
    // 检查是否为剑（通过类判断）
    if (item instanceof SwordItem) {
        global.swordlist.push(itemId);
    }
    // 收集武器：类判定 + 自定义武器攻击力兜底。
    if (isWeaponItem(item, itemStack)) {
        global.weaponlist.push(itemId);
    }
});
console.log(`食物列表初始化：${global.foodlist.length}`)
console.log(`剑列表初始化：${global.swordlist.length}`)
console.log(`武器列表初始化：${global.weaponlist.length}`)

global.attributes = []; //玩家属性大全

// 属性注册表仅读取，不重新绑定，使用 const 符合项目变量规范。
const attributes = ForgeRegistries.ATTRIBUTES.getValues();

attributes.forEach(attr=>{
    let key = ForgeRegistries.ATTRIBUTES.getKey(attr);
    if (key) {
        global.attributes.push(key.toString());
    }
})
console.log(`属性列表初始化：${global.attributes.length}`)

// 钓鱼饰品：Tide 运行时上下文、鱼数据与额外抽鱼入口；缺 mod 时保持 null。
const TideHookAccessorClass = Java.tryLoadClass('com.li64.tide.registries.entities.misc.fishing.HookAccessor')
const TideModClass = Java.tryLoadClass('com.li64.tide.Tide')
const TideFishDataClass = Java.tryLoadClass('com.li64.tide.data.fishing.FishData')

// 自动装弹盒：Iron's Artifice 枪械/弹药盒原生 API；缺失模组时由脚本自行跳过。
const GunItem = Java.tryLoadClass('io.redspace.irons_artifice.item.GunItem')
const GunplayManager = Java.tryLoadClass('io.redspace.irons_artifice.item.GunplayManager')
const BulletContainerItem = Java.tryLoadClass('io.redspace.irons_artifice.item.BulletContainerItem')
const BulletContainerContents = Java.tryLoadClass('io.redspace.irons_artifice.item.BulletContainerContents')
const BulletContainerMutable = Java.tryLoadClass('io.redspace.irons_artifice.item.BulletContainerContents$Mutable')
