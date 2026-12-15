// Iron's Artifice 枪械 Curios：仅提供装备期间生效的被动属性，不绘制或引用贴图。
(function () {
    const IRONS_ARTIFICE_CURIOS = [
        {
            id: 'rainbow:steady_stock',
            name: '稳固枪托',
            rarity: 'rare',
            slot: 'curios:back',
            attributes: [
                ['irons_artifice:camera_recoil_multiplier', 'steady_stock_recoil', -0.2, 'multiply_total'],
                ['irons_artifice:in_air_penalty', 'steady_stock_air', -0.2, 'multiply_total'],
                ['irons_artifice:reload_speed_multiplier', 'steady_stock_reload', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:quick_reload_belt',
            name: '快装弹带',
            rarity: 'rare',
            slot: 'curios:belt',
            attributes: [
                ['irons_artifice:reload_speed_multiplier', 'quick_reload_belt_speed', 0.25, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:ballistic_calibration_scope',
            name: '定风校准镜',
            rarity: 'epic',
            slot: 'curios:head',
            attributes: [
                ['irons_artifice:bullet_speed', 'calibration_scope_speed', 0.1, 'multiply_total'],
                ['irons_artifice:gravity', 'calibration_scope_gravity', -0.2, 'multiply_total'],
                ['irons_artifice:bullet_drag', 'calibration_scope_drag', 0.01, 'multiply_total'],
                ['irons_artifice:reload_speed_multiplier', 'calibration_scope_reload', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:ammo_recovery_box',
            name: '弹药回收盒',
            rarity: 'epic',
            slot: 'curios:back',
            attributes: [
                ['irons_artifice:ammo_consume_chance', 'ammo_recovery_box_save', -0.25, 'multiply_total'],
                ['irons_artifice:reload_speed_multiplier', 'ammo_recovery_box_reload', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:heavy_bullet',
            name: '重弹头',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:damage', 'heavy_bullet_damage', 0.15, 'multiply_total'],
                ['irons_artifice:knockback', 'heavy_bullet_knockback', 1, 'addition'],
                ['irons_artifice:fire_rate', 'heavy_bullet_fire_rate', -0.1, 'multiply_total'],
                ['irons_artifice:bullet_speed', 'heavy_bullet_speed', -0.05, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:spread_ring',
            name: '霰射扩散环',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:projectile_count', 'spread_ring_pellets', 1, 'addition'],
                ['irons_artifice:fire_rate', 'spread_ring_fire_rate', -0.15, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:armor_piercing_spike',
            name: '穿甲尖钉',
            rarity: 'rare',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:piercing', 'armor_piercing_spike_piercing', 1, 'addition'],
                ['irons_artifice:damage', 'armor_piercing_spike_damage', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:ricochet_charm',
            name: '跳弹护符',
            rarity: 'rare',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:ricochet', 'ricochet_charm_bounces', 1, 'addition'],
                ['irons_artifice:damage', 'ricochet_charm_damage', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:hunter_charm',
            name: '寻猎符',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:seeking', 'hunter_charm_seeking', 0.2, 'addition'],
                ['irons_artifice:damage', 'hunter_charm_damage', -0.15, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:mag_rail_coil',
            name: '磁轨线圈',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:bullet_speed', 'mag_rail_coil_speed', 0.2, 'multiply_total'],
                ['irons_artifice:gravity', 'mag_rail_coil_gravity', -0.2, 'multiply_total'],
                ['irons_artifice:fire_rate', 'mag_rail_coil_fire_rate', -0.15, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:full_auto_trigger',
            name: '全自动扳机',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:force_auto_fire', 'full_auto_trigger_mode', 1, 'addition'],
                ['irons_artifice:fire_rate', 'full_auto_trigger_fire_rate', -0.1, 'multiply_total']
            ]
        },
        {
            id: 'rainbow:breach_core',
            name: '破障核心',
            rarity: 'epic',
            slot: 'curios:charm',
            attributes: [
                ['irons_artifice:breaks_blocks', 'breach_core_blocks', 1, 'addition'],
                ['irons_artifice:block_damage_multiplier', 'breach_core_block_damage', 0.5, 'multiply_total']
            ]
        }
    ]

    function registerIronsArtificeCurio(event, entry) {
        let builder = event.create(entry.id)
            .displayName(entry.name)
            .rarity(entry.rarity)
            .maxStackSize(1)
            .tag(entry.slot)

        let capability = CuriosJSCapabilityBuilder.create()
            .canUnequip(canUnequipNotOnCooldown)
            .canEquip((slotContext, stack) => {
                let entity = slotContext.entity()
                if (entity == null) return false
                try {
                    return !hasCurios(entity, entry.id)
                } catch (error) {
                    console.log('[枪械饰品] 检查重复佩戴失败: ' + entry.id + ' -> ' + error)
                    return false
                }
            })

        for (let index = 0; index < entry.attributes.length; index++) {
            let attribute = entry.attributes[index]
            capability.addAttribute(attribute[0], attribute[1], attribute[2], attribute[3])
        }

        builder.attachCuriosCapability(capability)
    }

    StartupEvents.registry('item', event => {
        for (let index = 0; index < IRONS_ARTIFICE_CURIOS.length; index++) {
            registerIronsArtificeCurio(event, IRONS_ARTIFICE_CURIOS[index])
        }
    })
})()
