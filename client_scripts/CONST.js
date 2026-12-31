// priority: 10000
// 第一阶段规范整理：客户端所有 Java 类集中加载，类变量不使用 $ 前缀。
const Minecraft = Java.loadClass("net.minecraft.client.Minecraft");
const CameraType = Java.loadClass('net.minecraft.client.CameraType')
const Entitys = Java.loadClass('net.minecraft.world.entity.Entity')
const RenderType = Java.loadClass('net.minecraft.client.renderer.RenderType')
const CombatRoll = Java.tryLoadClass('net.combatroll.CombatRoll')
const CombatRollAttributes = Java.tryLoadClass('net.combatroll.api.EntityAttributes_CombatRoll')
// 末影箱按钮 (ender_chest_button) 使用的类
// 注意：$ImageButton 不能命名为 $Button，keytips/invScreen.js 已声明 let $Button（共享作用域会冲突）
// 禁止加载 java.lang.System / java.nio.file.* 等类：
// KubeJS 2001 默认类过滤器拦截整个 java.lang(白名单除外)/java.io/java.nio 包（BuiltinKubeJSPlugin.registerClasses），
// 且放行列表只能由 mod jar 的 kubejs.classfilter.txt 提供，脚本无法读取配置文件
const ImageButton = Java.loadClass("net.minecraft.client.gui.components.ImageButton")
const ResourceLocation = Java.loadClass("net.minecraft.resources.ResourceLocation")
// 风之翼背部独立模型：Curios 渲染按 ModelResourceLocation 取 wind_wing_back
const ModelResourceLocation = Java.loadClass("net.minecraft.client.resources.model.ModelResourceLocation")
// 创造背包首次打开预建（creative_prewarm）
const CreativeModeInventoryScreen = Java.loadClass("net.minecraft.client.gui.screens.inventory.CreativeModeInventoryScreen")
const MobEffectUtil = Java.loadClass('net.minecraft.world.effect.MobEffectUtil')
const LivingEntity = Java.loadClass('net.minecraft.world.entity.LivingEntity')
const GLFW = Java.loadClass('org.lwjgl.glfw.GLFW')
const Color = Java.loadClass("java.awt.Color")
// 轴向旋转四元数工厂（cannon_target 信标球 billboard 渲染使用 YP 轴）
const Axis = Java.loadClass("com.mojang.math.Axis")
const ForgeRegistries = Java.loadClass("net.minecraftforge.registries.ForgeRegistries")
// StealthAPI 客户端边框控制器（潜行黑边 / 超级激素黄边；mod 未安装时为 null）
const StealthOverlay = Java.tryLoadClass('com.stealthapi.client.StealthOverlay')

// 自动装弹盒：读取 Iron's Artifice 原生弹药盒 NBT，用于动态 tooltip。
const BulletContainerContents = Java.tryLoadClass('io.redspace.irons_artifice.item.BulletContainerContents')

// 性能配置探针：读取运行期内存值，核验 managed config 已被模组实际吃入
const OptimizationRuOKConfig = Java.tryLoadClass('team.teampotato.ruok.config.RuOK')
const OptimizationFleroviumConfig = Java.tryLoadClass('com.moepus.flerovium.ConfigParser')
const OptimizationGnetumMod = Java.tryLoadClass('me.decce.gnetum.Gnetum')
const OptimizationFastChunkGenChunkAccess = Java.tryLoadClass('com.misanthropy.fastchunkgen.opts.chunk_access.ModuleEntryPoint')
const OptimizationFastChunkGenWorldGen = Java.tryLoadClass('com.misanthropy.fastchunkgen.threading.worldgen.ModuleEntryPoint')
const JavaInteger = Java.loadClass('java.lang.Integer')
// 后室实机探针：只在 Playwright 的 pwsp-backroom-* 场景读取服务端状态并触发真实撤离入口。
const BackroomRunManagerClient = Java.tryLoadClass('com.servermod.backroomroguelike.session.BackroomRunManager')
const BackroomRunDataClient = Java.tryLoadClass('com.servermod.backroomroguelike.session.BackroomRunData')
const BackroomRecoveryDataClient = Java.tryLoadClass('com.servermod.backroomroguelike.session.BackroomRecoveryData')
const BackroomMineTeamApiClient = Java.tryLoadClass('com.xiaohunao.mine_team.api.MineTeamAPI')
const BackroomMiniBossApiClient = Java.tryLoadClass('com.rainbow.miniboss.api.MiniBossApi')
const BackroomBlockPosClient = Java.loadClass('net.minecraft.core.BlockPos')
// 后室黑暗机制探针：读取客户端方块光照等级。
const BackroomLightLayerClient = Java.loadClass('net.minecraft.world.level.LightLayer')
// 后室密码失效探针：读取铁门 open 属性、写入事件框架的维度持久状态。
const BackroomBlockStatePropertiesClient = Java.loadClass('net.minecraft.world.level.block.state.properties.BlockStateProperties')
const BackroomCompoundTagClient = Java.loadClass('net.minecraft.nbt.CompoundTag')
// 后室精神污染探针：读取 Dyeing 客户端屏幕覆盖层状态（需要把玩家 uuid 转成 java.util.UUID）。
const BackroomDyeingScreenOverlayClient = Java.loadClass('com.dyeing.client.ClientScreenOverlayManager')
const BackroomUUIDClient = Java.loadClass('java.util.UUID')
// 后室精神污染探针：读取 Dyeing 动态噪声场渲染器状态（Shader/降级/区域数/区域签名）。
const DyeingNoiseFieldRendererClient = Java.loadClass('com.dyeing.client.NoiseFieldRenderer')
