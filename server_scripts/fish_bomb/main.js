// priority: 500
// 炸鱼机制：仅原版 TNT 在海洋群系的水中爆炸后，
// 从整合包 #minecraft:fishes 的普通鱼中无放回抽取 5 种，在爆炸位置生成掉落物。

const FISH_BOMB_DROP_COUNT = 5;
const FISH_BOMB_FISH_TAG = TagKey.create(Registries.ITEM, new ResourceLocation('minecraft', 'fishes'));
const FISH_BOMB_OCEAN_TAG = TagKey.create(Registries.BIOME, new ResourceLocation('minecraft', 'is_ocean'));

// 整合包 #minecraft:fishes 里混有熟鱼和鱼块；炸鱼只抽整条生鱼，避免掉落熟食。
function fishBombIsRawFishId(itemId) {
    let id = String(itemId);
    let separator = id.indexOf(':');
    let path = separator >= 0 ? id.substring(separator + 1) : id;
    if (path.indexOf('cooked') >= 0) return false;
    if (path.indexOf('_chunk') >= 0) return false;
    if (path.indexOf('_slice') >= 0) return false;
    return true;
}

// Tide 只允许 common 档；稀有、极稀有、传说或读取失败一律排除，避免随机到稀有鱼。
function fishBombIsCommonTideFish(stack) {
    if (TideFishDataClass == null) return false;
    try {
        // FishData.get 有多个重载，Rhino 传入 KubeJS ItemStack 会报方法歧义；
        // 使用唯一签名的 getOrThrow(ItemStack)，缺失数据时由 catch 安全排除。
        let data = TideFishDataClass.getOrThrow(stack);
        if (data == null) return false;
        let profile = data.profile();
        if (profile == null) return false;
        let rarity = profile.rarity();
        if (rarity == null) return false;
        return String(rarity.getKey()) === 'common';
    } catch (error) {
        console.log('[炸鱼] 读取 Tide 鱼类稀有度失败: ' + error);
        return false;
    }
}

// Stardew 加入 #minecraft:fishes 的鱼全部是传说鱼，整命名空间排除。
function fishBombIsCommonFish(stack) {
    if (stack == null || stack.isEmpty()) return false;
    let id = String(stack.id);
    if (!fishBombIsRawFishId(id)) return false;
    if (id.indexOf('stardew_fishing:') === 0) return false;
    if (id.indexOf('tide:') === 0) return fishBombIsCommonTideFish(stack);
    return true;
}

// 运行时解析标签；其他钓鱼模组加入的整条普通鱼自动进入奖池。
function fishBombCollectFishIds() {
    let result = [];
    let seen = {};
    let items = Ingredient.of(FISH_BOMB_FISH_TAG).getItemIds();
    let iterator = items.iterator();
    while (iterator.hasNext()) {
        let id = String(iterator.next());
        if (seen[id] === true) continue;
        let stack = Item.of(id, 1);
        if (!fishBombIsCommonFish(stack)) continue;
        seen[id] = true;
        result.push(id);
    }
    return result;
}

// 无放回抽样，确保一次爆炸得到的 5 种鱼互不重复。
function fishBombPickFish(pool, count, random) {
    let candidates = pool.slice();
    let picked = [];
    while (picked.length < count && candidates.length > 0) {
        let value = random();
        if (!isFinite(value) || value < 0) value = 0;
        if (value >= 1) value = 0.9999999999999999;
        let index = Math.floor(value * candidates.length);
        picked.push(candidates.splice(index, 1)[0]);
    }
    return picked;
}

// Rhino 无法解析 Holder.is(TagKey) 的重载；改用当前世界动态注册表的群系标签集合。
function fishBombIsOcean(level, x, y, z) {
    let pos = new BlockPos(Math.floor(x), Math.floor(y), Math.floor(z));
    let holder = level.getBiome(pos);
    let members = level.registryAccess().registryOrThrow(Registries.BIOME).getTag(FISH_BOMB_OCEAN_TAG);
    return members.isPresent() && members.get().contains(holder);
}

function fishBombSpawnDrops(level, x, y, z) {
    let pool = fishBombCollectFishIds();
    // 不把 Math.random 的 Java 包装直接当回调传入，避免 Rhino 将返回包装成非原始值。
    let picked = fishBombPickFish(pool, FISH_BOMB_DROP_COUNT, () => Math.random());
    for (let i = 0; i < picked.length; i++) {
        let stack = Item.of(picked[i], 1);
        if (stack == null || stack.isEmpty()) {
            console.log('[炸鱼] 跳过无效鱼类物品: ' + picked[i]);
            continue;
        }
        let drop = new ItemEntity(level, x, y + 0.25, z, stack);
        level.addFreshEntity(drop);
    }
    return picked;
}

function fishBombOnExplosion(event) {
    try {
        if (event == null) return false;
        let level = event.getLevel();
        if (level == null || level.isClientSide()) return false;

        let explosion = event.getExplosion();
        if (explosion == null) return false;
        let source = explosion.getDirectSourceEntity();
        if (source == null) return false;

        let sourceId = String(source.getType());
        if (sourceId !== 'minecraft:tnt') return false;
        if (!source.isInWater()) return false;

        // Explosion.getPosition() 的 Vec3 字段在 Rhino 中仍是 FieldAndMethods，
        // 直接读取来源实体坐标，既同属爆炸位置也避免包装对象进入 Math.floor。
        let x = source.getX();
        let y = source.getY();
        let z = source.getZ();
        if (!fishBombIsOcean(level, x, y, z)) return false;

        let picked = fishBombSpawnDrops(level, x, y, z);
        console.log('[炸鱼] ' + sourceId + ' 在海洋水下爆炸，生成 ' + picked.length + ' 种鱼: ' + picked.join(', '));
        return picked.length > 0;
    } catch (error) {
        console.log('[炸鱼] 处理爆炸事件失败: ' + error);
        return false;
    }
}

global.fishBombOnExplosion = fishBombOnExplosion;
