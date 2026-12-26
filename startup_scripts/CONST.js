// priority: 20000
// ==========================================
// 全局常量定义
// Global Constants Definition
// ==========================================

const Tiers = Java.loadClass("net.minecraft.world.item.Tiers")
const UUID = Java.loadClass("java.util.UUID");
const ItemStack = Java.loadClass("net.minecraft.world.item.ItemStack")
const ProjectileWeaponItem = Java.loadClass('net.minecraft.world.item.ProjectileWeaponItem')
const Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
const InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
const InteractionResult = Java.loadClass('net.minecraft.world.InteractionResult')
const InteractionResultHolder = Java.loadClass('net.minecraft.world.InteractionResultHolder')
const UseAnim = Java.loadClass('net.minecraft.world.item.UseAnim')
const ItemProperties = Java.loadClass('net.minecraft.world.item.Item$Properties')
const Rarity = Java.loadClass('net.minecraft.world.item.Rarity')
const MaceItem = Java.loadClass('com.mti.backport.mace.item.MaceItem')
const ANNIHILATION_MACE_ID = "rainbow:annihilation_mace"
const ANNIHILATION_MACE_MAX_CHARGE_TICKS = 72000
// 原版跳劈冷却期间通过 Forge CriticalHitEvent 的 DENY 结果取消暴击倍率。
const ForgeEventResult = Java.loadClass('net.minecraftforge.eventbus.api.Event$Result')
const ClickAction = Java.loadClass('net.minecraft.world.inventory.ClickAction')
const EquipmentSlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
const SoundEvents = Java.loadClass('net.minecraft.sounds.SoundEvents')
const SoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')
// 始冰矿使用冰的地图颜色，避免默认石头灰
const MapColor = Java.loadClass('net.minecraft.world.level.material.MapColor')
// 狂怒面具播放新音效前，向附近客户端发送指定声音的停止包。
const ClientboundStopSoundPacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundStopSoundPacket')
const AABB = Java.loadClass('net.minecraft.world.phys.AABB')
const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
const Direction = Java.loadClass('net.minecraft.core.Direction')
const Mob = Java.loadClass('net.minecraft.world.entity.monster.Monster');
// 血月：Forge 睡眠拒绝结果、自然生成类型与敌对实体分类。
const BedSleepingProblem = Java.loadClass('net.minecraft.world.entity.player.Player$BedSleepingProblem')
const MobSpawnType = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
const MobCategory = Java.loadClass('net.minecraft.world.entity.MobCategory')
const LivingEntity = Java.loadClass("net.minecraft.world.entity.LivingEntity")
const Difficulty = Java.loadClass("net.minecraft.world.Difficulty")
const Vec2 = Java.loadClass("net.minecraft.world.phys.Vec2")
const FlyingMob = Java.loadClass("net.minecraft.world.entity.FlyingMob")
const WaterAnimal = Java.loadClass("net.minecraft.world.entity.animal.WaterAnimal")
const WallClimberNavigation = Java.loadClass("net.minecraft.world.entity.ai.navigation.WallClimberNavigation")
const isClient = Platform.isClientEnvironment()
const Minecraft = isClient ? Java.loadClass("net.minecraft.client.Minecraft") : null
const Animal = Java.loadClass("net.minecraft.world.entity.animal.Animal")
// 肩甲骑乘强化使用 AbstractHorse 覆盖马、驴、骡及其马类变种。
const AbstractHorse = Java.loadClass("net.minecraft.world.entity.animal.horse.AbstractHorse")
const Villager = Java.loadClass("net.minecraft.world.entity.npc.Villager")
const Entitys = Java.loadClass('net.minecraft.world.entity.Entity')
const AttributeModifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
// 基因系统需要显式选择 AttributeModifier 的操作枚举重载。
const AttributeModifierOperation = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
const JavaString = Java.loadClass("java.lang.String");

const CleaverEntity = Java.tryLoadClass('net.yirmiri.dungeonsdelight.common.entity.misc.CleaverEntity')
const DDEntities = Java.tryLoadClass('net.yirmiri.dungeonsdelight.core.registry.DDEntities')
const DDSounds = Java.tryLoadClass('net.yirmiri.dungeonsdelight.core.registry.DDSounds')

const AbstractArrow = Java.loadClass('net.minecraft.world.entity.projectile.AbstractArrow')
// 盾反判定抛射体使用：判断伤害来源的直接实体是否为抛射物
const Projectile = Java.loadClass('net.minecraft.world.entity.projectile.Projectile')
const Player = Java.loadClass('net.minecraft.world.entity.player.Player')
const Stats = Java.loadClass('net.minecraft.stats.Stats')
const EnchantmentHelper = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper')
const Enchantments = Java.loadClass('net.minecraft.world.item.enchantment.Enchantments')

// SoundEvents / SoundSource 已在上方集中声明，避免重复类加载。
// 伤害类型标签（用于判定抛射体伤害 IS_PROJECTILE 等）
const DamageTypeTags = Java.loadClass('net.minecraft.tags.DamageTypeTags')
// 自定义伤害类型（极限闪避围巾反击伤害等）：构造 DamageSource 使用
const DamageSource = Java.loadClass('net.minecraft.world.damagesource.DamageSource')
// 电系兼容：给被电系伤害命中的目标附着 eeeabsmobs 感电效果
const MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
const Registries = Java.loadClass('net.minecraft.core.registries.Registries')
// 血肉科技饰品：按实体标签识别 clanginghowl:techno_flesh 生物。
const TagKey = Java.loadClass('net.minecraft.tags.TagKey')
const ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
const LootParams = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams')
const LootContextParams = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams')
const LootContextParamSets = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets')

const ItemTags = Java.loadClass('net.minecraft.tags.ItemTags')
const PotionBuilder = Java.loadClass("dev.latvian.mods.kubejs.misc.PotionBuilder")
const DeferredRegisterCreate = Java.loadClass("net.minecraftforge.registries.DeferredRegister")[
    "create(net.minecraftforge.registries.IForgeRegistry,java.lang.String)"
]
const EntityType = Java.loadClass('net.minecraft.world.entity.EntityType')

// 迷你Boss词条系统：药水效果判断（刺客词条判隐身）与光照层（暗影词条算亮度）
const MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
const LightLayer = Java.loadClass('net.minecraft.world.level.LightLayer')

// 第一阶段规范整理：启动端类名统一使用无 $ 前缀，并集中在本文件加载。
const SlotAttribute = Java.tryLoadClass('top.theillusivec4.curios.api.SlotAttribute')
const CuriosApi = Java.tryLoadClass('top.theillusivec4.curios.api.CuriosApi')
const RangedAttribute = Java.loadClass('net.minecraft.world.entity.ai.attributes.RangedAttribute')
let _DefaultAttributes = null
const KeyMapping = isClient ? Java.tryLoadClass('net.minecraft.client.KeyMapping') : null
const MATH_PI = 3.141592653589793

// DefaultAttributes 会在类初始化时读取实体属性注册表，必须等 Forge 属性阶段完成后再加载。
function getDefaultAttributesClass() {
    try {
        if (_DefaultAttributes == null) {
            _DefaultAttributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.DefaultAttributes')
        }
        return _DefaultAttributes
    } catch (e) {
        console.log('DefaultAttributes 懒加载失败: ' + e)
        return null
    }
}

// Tide 运行时类统一由启动常量文件懒加载，避免在 startup 阶段提前触发 mod 注册流程。
function getTideClass(name) {
    try {
        if (global._tideClasses == null) global._tideClasses = {};
        if (global._tideClasses[name] != null) return global._tideClasses[name];
        let cls = Java.tryLoadClass(name);
        global._tideClasses[name] = cls;
        if (cls == null) console.log("getTideClass 未加载到类: " + name);
        return cls;
    } catch (e) {
        console.log("getTideClass 加载失败(" + name + "): " + e);
        return null;
    }
}

global.CURIONUMBER = 4
// 诅咒附魔集合：通过对象键做常数时间成员查询。
global.CURSES = [
    "minecraft:binding_curse",
    "minecraft:vanishing_curse",
    "mynethersdelight:poaching"
]
// 诅咒附魔索引表：保留 global.CURSES 数组接口，成员查询改为常数时间键查找。
global.CURSE_INDEX = {};
for (let curseId of global.CURSES) global.CURSE_INDEX[curseId] = true;
global.NEWFILENUMBER = 3;
global.MAX_STORAGE = 20; // 限制最多收容数量
global.biomelist = [];

//超构建产出概率
global.SUPER_MECHAISM = Math.random().toFixed(2);
console.log(`超构建概率：${global.SUPER_MECHAISM}`)

// FarmersDelight 背刺附魔判定类（静态方法 isLookingBehindTarget 判断攻击者是否在目标背后）
const BackstabbingEnchantment = Java.tryLoadClass('vectorwing.farmersdelight.common.item.enchantment.BackstabbingEnchantment')

// Dyeing 模组：使用 2dyeing-1.0.0.jar 的实际 Java 包名。
const DyeingMod = Java.loadClass('com.dyeing.DyeingMod')
const PaintData = Java.loadClass('com.dyeing.data.PaintData')

// ParticleJS 文本粒子与武士刀切割粒子在 startup_scripts/damage_indicators 注册。
// MysticArtifacts 武士刀格挡粒子读取的完美格挡窗口配置；粒子脚本会在类缺失时回退默认值。
const MysticArtifactsConfig = Java.tryLoadClass('com.uniye.mysticartifacts.Config')

// Living Wind 风向 API：风暴精华根据当前风向与玩家视角夹角决定是否附加属性。
const LivingWindApi = Java.tryLoadClass('com.macatmovie.livingwind.api.WindApi')
// 风之翼：读取 CombatRoll 服务端配置中的翻滚饥饿消耗。
const CombatRoll = Java.tryLoadClass('net.combatroll.CombatRoll')

global.COLORS = {
    白: [1.00, 1.00, 1.00],
    红: [1.00, 0.25, 0.25],
    橙: [1.00, 0.63, 0.25],
    黄: [1.00, 1.00, 0.25],
    绿: [0.25, 1.00, 0.25],
    蓝: [0.25, 1.00, 1.00],
    靛: [0.25, 0.25, 1.00],
    紫: [1.00, 0.25, 1.00],
    黑: [0.06, 0.06, 0.06]
  }
  

//GUIJS 演示：原版熔炉配方查询与临时容器
const RecipeType = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
const SimpleContainer = Java.loadClass('net.minecraft.world.SimpleContainer')

// 木剑镶嵌系统：客户端与服务端用同一个种子取随机数，保证铁砧预览与服务端产物一致。
const JavaRandom = Java.loadClass('java.util.Random')
// 木剑镶嵌系统：保留铁砧改名时写入自定义名称组件。
const Component = Java.loadClass('net.minecraft.network.chat.Component')

//获取全部附魔
global.allEnchantments = []

ForgeRegistries.ENCHANTMENTS.getKeys().forEach(id => {
  global.allEnchantments.push(new ResourceLocation(id.toString()))
})


// 强制脱索覆盖普通Mob与Brain攻击记忆，不依赖错误的Monster类别名。
const TargetingMob = Java.loadClass('net.minecraft.world.entity.Mob');
const MemoryModuleType = Java.loadClass('net.minecraft.world.entity.ai.memory.MemoryModuleType');

// MineTeam死亡Clone完整复制与自带同步入口。
const MineTeamCapability = Java.tryLoadClass('com.xiaohunao.mine_team.common.capability.TeamCapability');

// 魂火喷火器：NeighborNotifyEvent 的 getLevel() 返回 LevelAccessor，需用 ServerLevel 判定后取玩家列表。
const ServerLevel = Java.loadClass('net.minecraft.server.level.ServerLevel')
