// priority: 400
// 悬赏传送门 ID、随机选项、坐标筛选与权限判定：独立于事件，便于离线验证。
const RAINBOW_BOUNTY_PI = 3.141592653589793;
// 不安全的落脚/占位方块：岩浆、火焰、岩浆块、仙人掌、甜浆果、细雪、凋灵玫瑰、营火、滴水石锥等。
const RAINBOW_BOUNTY_UNSAFE_BLOCKS = {
    'minecraft:lava': true,
    'minecraft:fire': true,
    'minecraft:soul_fire': true,
    'minecraft:magma_block': true,
    'minecraft:cactus': true,
    'minecraft:sweet_berry_bush': true,
    'minecraft:powder_snow': true,
    'minecraft:wither_rose': true,
    'minecraft:campfire': true,
    'minecraft:soul_campfire': true,
    'minecraft:pointed_dripstone': true,
    'minecraft:big_dripleaf': true,
    'minecraft:small_dripleaf': true,
    'minecraft:scaffolding': true
};

// gateway 对象在本系统注册，字符串则引用已经存在的复杂传送门。
function rainbowBountyGatewayId(bounty) {
    if (bounty == null || bounty.gateway == null) return null;
    if (typeof bounty.gateway == 'string') return bounty.gateway;
    return bounty.gateway.id;
}

// 从可用悬赏中无放回抽取；有其他选项时，“换一批”不会重复上一批的完整组合。
function rainbowBountyPickOffers(bounties, count, isAvailable, random, previous) {
    let pool = [];
    let seen = {};
    for (let bounty of bounties) {
        let id = rainbowBountyGatewayId(bounty);
        if (bounty == null || bounty.id == null || seen[bounty.id]) continue;
        seen[bounty.id] = true;
        if (id != null && isAvailable(id)) pool.push(bounty);
    }
    let offers = [];
    while (offers.length < count && pool.length > 0) {
        let index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
        offers.push(pool.splice(index, 1)[0]);
    }
    if (previous != null && previous.length == offers.length && offers.length > 0) {
        // 上一批 ID 转成集合，保留原重复判定并避免循环内反复线性查找。
        let previousIndex = {};
        for (let previousId of previous) previousIndex[previousId] = true;
        let same = true;
        for (let offer of offers) {
            if (previousIndex[offer.id] !== true) same = false;
        }
        if (same) {
            let alternatives = [];
            for (let bounty of pool) {
                if (previousIndex[bounty.id] !== true) alternatives.push(bounty);
            }
            if (alternatives.length > 0) {
                let index = Math.min(alternatives.length - 1, Math.floor(random() * alternatives.length));
                offers[offers.length - 1] = alternatives[index];
            }
        }
    }
    return offers;
}

function rainbowBountyDimension(level) {
    let dimension = level.dimension;
    if (dimension != null && typeof dimension.location == 'function') return String(dimension.location());
    return String(dimension);
}

function rainbowBountyBiomeAllowed(level, x, y, z, blacklist) {
    let holder = level.getBiome(new BlockPos(x, y, z));
    let key = holder.unwrapKey().orElse(null);
    if (key == null) return false;
    let biomeId = String(key.location());
    for (let entry of blacklist) {
        if (entry.charAt(0) == '#') {
            let tag = TagKey.create(Registries.BIOME, new ResourceLocation(entry.substring(1)));
            // 群系来自当前世界动态注册表；用标签集合查询，避开 Rhino 的 Holder.is 重载歧义。
            let biomeRegistry = level.registryAccess().registryOrThrow(Registries.BIOME);
            let members = biomeRegistry.getTag(tag);
            if (members.isPresent() && members.get().contains(holder)) return false;
        } else if (entry == biomeId) {
            return false;
        }
    }
    return true;
}

function rainbowBountyBlockId(state) {
    try {
        let block = state.getBlock();
        if (block == null) return '';
        let key = ForgeRegistries.BLOCKS.getKey(block);
        return key == null ? '' : String(key);
    } catch (error) {
        return '';
    }
}

function rainbowBountyBlockSafe(state) {
    if (state == null) return false;
    if (!state.getFluidState().isEmpty()) return false;
    return RAINBOW_BOUNTY_UNSAFE_BLOCKS[rainbowBountyBlockId(state)] !== true;
}

// 玩家与坐标点之间的实际距离（双方都有 y 时按三维坐标计算，否则退化为水平坐标距离）。
function rainbowBountyDistance(from, to) {
    let dx = Number(from.x) - Number(to.x);
    let dz = Number(from.z) - Number(to.z);
    let dy = 0;
    if (from.y != null && to.y != null) {
        dy = Number(from.y) - Number(to.y);
    }
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function rainbowBountyCanStand(level, x, y, z) {
    if (y <= level.getMinBuildHeight() + 1 || y >= level.getMaxBuildHeight() - 3) return false;
    // 传送门周围留出 3x3 的实心安全地面与三格高的安全空间，避开液体、火焰、仙人掌、甜浆果、细雪等危险方块。
    for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
            let floor = level.getBlockState(new BlockPos(x + dx, y - 1, z + dz));
            if (floor.isAir() || !floor.getFluidState().isEmpty() || !floor.blocksMotion()) return false;
            if (!rainbowBountyBlockSafe(floor)) return false;
            for (let dy = 0; dy <= 2; dy++) {
                let pos = new BlockPos(x + dx, y + dy, z + dz);
                let space = level.getBlockState(pos);
                if (!space.getFluidState().isEmpty() || !space.getCollisionShape(level, pos).isEmpty()) return false;
                if (!rainbowBountyBlockSafe(space)) return false;
            }
        }
    }
    return true;
}

// 远处区块未加载时 Level.getHeight 会返回世界最低高度；先读取区块，再查询真实地表。
// 接取与触发复核共用此入口，不添加永久强加载票据，也不放宽安全地形要求。
function rainbowBountySurfaceHeight(level, x, z) {
    let pos = new BlockPos(x, 0, z);
    level.getChunkAt(pos);
    return level.getHeightmapPos(HeightmapTypes.MOTION_BLOCKING_NO_LEAVES, pos).getY();
}

function rainbowBountySurface(level, x, z, blacklist) {
    let y = rainbowBountySurfaceHeight(level, x, z);
    if (!rainbowBountyBiomeAllowed(level, x, y, z, blacklist)) return null;
    if (!rainbowBountyCanStand(level, x, y, z)) return null;
    return { x: x, y: y, z: z };
}

function rainbowBountyFindTarget(level, player, config, random) {
    let minDistance = Number(config.minDistance);
    let maxDistance = Number(config.maxDistance);
    if (!Number.isFinite(minDistance) || !Number.isFinite(maxDistance)
        || minDistance < 0 || maxDistance < minDistance || maxDistance <= 0) return null;
    // 候选点中心先避开边界：安全位置会在中心附近 ±3 格偏移，附近偏移后仍需由坐标距离复核。
    let margin = Math.min(8, (maxDistance - minDistance) / 4);
    let sampleMin = minDistance + margin;
    let sampleMax = maxDistance - margin;
    for (let attempt = 0; attempt < config.maxAttempts; attempt++) {
        let distance = sampleMin + random() * (sampleMax - sampleMin);
        let angle = random() * 2 * RAINBOW_BOUNTY_PI;
        let x = Math.round(player.x + Math.cos(angle) * distance);
        let z = Math.round(player.z + Math.sin(angle) * distance);
        let y = rainbowBountySurfaceHeight(level, x, z);
        if (!rainbowBountyBiomeAllowed(level, x, y, z, config.biomeBlacklist)) continue;
        let surface = rainbowBountyFindSpawn(level, { x: x, y: y, z: z }, config.biomeBlacklist, 3);
        if (surface == null) continue;
        // 按最终坐标点计算实际距离并限制在配置范围内，避免出生点偏移或高度差导致越界。
        let actualDistance = rainbowBountyDistance(player, surface);
        if (actualDistance < minDistance || actualDistance > maxDistance) continue;
        surface.dimension = rainbowBountyDimension(level);
        return surface;
    }
    return null;
}

function rainbowBountyFindSpawn(level, target, blacklist, radius) {
    for (let distance = 0; distance <= radius; distance++) {
        for (let dx = -distance; dx <= distance; dx++) {
            for (let dz = -distance; dz <= distance; dz++) {
                if (distance > 0 && Math.abs(dx) != distance && Math.abs(dz) != distance) continue;
                let surface = rainbowBountySurface(level, target.x + dx, target.z + dz, blacklist);
                if (surface != null && Math.abs(surface.y - target.y) <= 4) return surface;
            }
        }
    }
    return null;
}

function rainbowBountyCanTrigger(player, state, card, radius) {
    if (state == null || card == null || state.status != 'accepted') return false;
    if (card.owner != player.uuid || card.id != state.id || card.token != state.token) return false;
    if (state.dimension != player.dimension) return false;
    let dx = player.x - state.x;
    let dy = player.y - state.y;
    let dz = player.z - state.z;
    return dx * dx + dy * dy + dz * dz <= radius * radius;
}

// 从传送门波次配置推导界面显示的限时秒数；没有时限时返回 0。
function rainbowBountyTimeLimitSeconds(bounty) {
    if (bounty == null || bounty.gateway == null || typeof bounty.gateway == 'string') return 0;
    let waves = bounty.gateway.waves;
    if (waves == null) return 0;
    let maxTicks = 0;
    for (let wave of waves) {
        if (wave != null && wave.maxTime != null && wave.maxTime > maxTicks) maxTicks = wave.maxTime;
    }
    if (maxTicks <= 0) return 0;
    return Math.floor(maxTicks / 20);
}

// 悬赏板卡片使用的摘要数据；只包含客户端展示需要的字段。
function rainbowBountyOfferView(bounty) {
    let gateway = bounty.gateway;
    let description = '';
    if (gateway != null && typeof gateway !== 'string' && gateway.tooltipText != null) {
        description = String(gateway.tooltipText);
    }
    let category = bounty.category != null ? String(bounty.category) : '悬赏委托';
    return {
        id: String(bounty.id),
        name: String(bounty.name),
        category: category,
        description: description,
        timeLimitSeconds: rainbowBountyTimeLimitSeconds(bounty)
    };
}
