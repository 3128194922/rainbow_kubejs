// 魂火喷火器 × MoreFire 原生兼容：隔离实机探针的服务端命令（仅 pwsp-soulflame- runId 生效）。
// 不直接操纵 MoreFireRuntime.ignite 作为验证手段；物品使用走真实 player.startUsingItem / gameMode.useItem 调用链。
(function () {
    const ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
    const Items = Java.loadClass('net.minecraft.world.item.Items')
    const InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
    const ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const MoreFireRuntime = Java.loadClass('com.morefire.MoreFireRuntime')
    const MoreFireRegistry = Java.loadClass('com.morefire.MoreFireRegistry')
    const CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
    const ListTag = Java.loadClass('net.minecraft.nbt.ListTag')

    function log(msg) {
        console.log('[soulflame-probe] ' + String(msg))
    }

    function handOf(name) {
        return String(name) === 'off' ? InteractionHand.OFF_HAND : InteractionHand.MAIN_HAND
    }

    function otherOf(name) {
        return String(name) === 'off' ? InteractionHand.MAIN_HAND : InteractionHand.OFF_HAND
    }

    function enchantment(path) {
        let ench = ForgeRegistries.ENCHANTMENTS.getValue(new ResourceLocation('clanginghowl', path))
        if (ench == null) throw new Error('missing enchantment clanginghowl:' + path)
        return ench
    }

    function enchantEntry(id, level) {
        let entry = new CompoundTag()
        entry.putString('id', id)
        entry.putShort('lvl', level)
        return entry
    }

    function makeStack(soul, napalm, burst) {
        let item = ForgeRegistries.ITEMS.getValue(new ResourceLocation('clanginghowl', 'flamethrower'))
        if (item == null) throw new Error('missing item clanginghowl:flamethrower')
        let stack = new ItemStack(item)
        let tag = stack.getOrCreateTag()
        tag.putInt('Fuel', 1600)
        tag.putInt('Max Fuel', 1600)
        let enchants = new ListTag()
        if (soul > 0) enchants.add(enchantEntry('clanginghowl:soul_burner', soul))
        if (napalm > 0) enchants.add(enchantEntry('clanginghowl:napalm_stream', napalm))
        if (burst > 0) enchants.add(enchantEntry('clanginghowl:fuel_burst', burst))
        if (enchants.size() > 0) tag.put('Enchantments', enchants)
        return stack
    }

    function findTagged(level, tag) {
        let iterator = level.getAllEntities().iterator()
        while (iterator.hasNext()) {
            let entity = iterator.next()
            try {
                if (entity != null && entity.isAlive() && entity.getTags().contains(tag)) return entity
            } catch (ignored) {
            }
        }
        return null
    }

    function give(ctx, handName, soul, napalm, burst) {
        let player = ctx.source.playerOrException
        let hand = handOf(handName)
        let other = otherOf(handName)
        let stack = makeStack(soul, napalm, burst)
        player.setItemInHand(hand, stack)
        player.setItemInHand(other, new ItemStack(Items.AIR))
        try {
            player.getCooldowns().removeCooldown(stack.getItem())
        } catch (ignored) {
        }
        let tag = stack.getOrCreateTag()
        log('give hand=' + handName + ' soul=' + soul + ' napalm=' + napalm + ' burst=' + burst +
            ' item=' + String(stack.getItem()) + ' nbt=' + String(tag) +
            ' levels=' + Number(stack.getEnchantmentLevel(enchantment('soul_burner'))) + '/' +
            Number(stack.getEnchantmentLevel(enchantment('napalm_stream'))) + '/' +
            Number(stack.getEnchantmentLevel(enchantment('fuel_burst'))))
        return 1
    }

    function startStream(ctx, handName) {
        let player = ctx.source.playerOrException
        let hand = handOf(handName)
        player.startUsingItem(hand)
        log('stream-start hand=' + handName + ' using=' + Boolean(player.isUsingItem()) + ' item=' + String(player.getItemInHand(hand)))
        return 1
    }

    function stopStream(ctx) {
        let player = ctx.source.playerOrException
        player.stopUsingItem()
        log('stream-stop')
        return 1
    }

    function burst(ctx, handName) {
        let player = ctx.source.playerOrException
        let hand = handOf(handName)
        let stack = player.getItemInHand(hand)
        try {
            player.getCooldowns().removeCooldown(stack.getItem())
        } catch (ignored) {
        }
        let result = player.gameMode.useItem(player, player.level, stack, hand)
        log('burst hand=' + handName + ' result=' + String(result) + ' stack=' + String(stack) + ' using=' + Boolean(player.isUsingItem()))
        return 1
    }

    function prefire(ctx, tag) {
        let player = ctx.source.playerOrException
        let entity = findTagged(player.level, tag)
        if (entity == null) throw new Error('prefire target missing: ' + tag)
        let ok = MoreFireRuntime.ignite(entity, new ResourceLocation('minecraft', 'fire'), 100)
        log('prefire tag=' + tag + ' ok=' + Boolean(ok) + ' fire=' + String(MoreFireRuntime.currentFire(entity)) +
            ' ticks=' + Number(MoreFireRuntime.fireTime(entity)))
        return 1
    }

    function logDefinition(id) {
        let def = MoreFireRegistry.get(new ResourceLocation(id))
        if (def == null) {
            log('def ' + id + ' = null')
            return
        }
        log('def ' + id + ' color=' + def.definitionColor() + ' autoColor=' + Boolean(def.autoEntityFireColor()) +
            ' damage=' + def.fireDamage() + ' ticks=' + def.defaultFireTicks() +
            ' blockWater=' + Boolean(def.blockWaterExtinguish()) + ' blockRain=' + Boolean(def.blockRainExtinguish()) +
            ' entityWater=' + Boolean(def.entityWaterExtinguish()) + ' entityRain=' + Boolean(def.entityRainExtinguish()))
    }

    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands, arguments: Arguments } = event
        const INT = Arguments.INTEGER
        const STR = Arguments.STRING

        function guarded(action, label) {
            return function (ctx) {
                try {
                    return action(ctx)
                } catch (error) {
                    log(label + ' ERROR ' + error)
                    return 0
                }
            }
        }

        event.register(Commands.literal('soulflame')
            .requires(function (source) { return source.hasPermission(0) })
            .then(Commands.literal('give')
                .then(Commands.argument('hand', STR.create(event))
                    .then(Commands.argument('soul', INT.create(event))
                        .then(Commands.argument('napalm', INT.create(event))
                            .then(Commands.argument('burst', INT.create(event))
                                .executes(guarded(function (ctx) {
                                    return give(ctx, String(STR.getResult(ctx, 'hand')),
                                        Number(INT.getResult(ctx, 'soul')),
                                        Number(INT.getResult(ctx, 'napalm')),
                                        Number(INT.getResult(ctx, 'burst')))
                                }, 'give')))))))
            .then(Commands.literal('stream')
                .then(Commands.literal('start')
                    .then(Commands.argument('hand', STR.create(event))
                        .executes(guarded(function (ctx) {
                            return startStream(ctx, String(STR.getResult(ctx, 'hand')))
                        }, 'stream-start'))))
                .then(Commands.literal('stop').executes(guarded(stopStream, 'stream-stop'))))
            .then(Commands.literal('burst')
                .then(Commands.argument('hand', STR.create(event))
                    .executes(guarded(function (ctx) {
                        return burst(ctx, String(STR.getResult(ctx, 'hand')))
                    }, 'burst'))))
            .then(Commands.literal('prefire')
                .then(Commands.argument('tag', STR.create(event))
                    .executes(guarded(function (ctx) {
                        return prefire(ctx, String(STR.getResult(ctx, 'tag')))
                    }, 'prefire'))))
            .then(Commands.literal('clearplayer').executes(guarded(function (ctx) {
                let player = ctx.source.playerOrException
                MoreFireRuntime.extinguish(player)
                log('clearplayer')
                return 1
            }, 'clearplayer')))
            .then(Commands.literal('def').executes(guarded(function (ctx) {
                logDefinition('rainbow:soul_flame')
                logDefinition('minecraft:fire')
                logDefinition('minecraft:soul_fire')
                return 1
            }, 'def')))
        )
    })

    // 只对显式测试标签生效：取消 minecraft:fire -> rainbow:soul_flame 的替换，验证取消语义与原生回退。
    MoreFireEvents.fireReplace(function (event) {
        try {
            let entity = event.getEntity()
            if (entity != null && entity.getTags().contains('sf_cancel_replace')
                && String(event.getAttemptedFireId()) === 'rainbow:soul_flame') {
                event.cancelEvent()
                log('fireReplace cancelled tag=sf_cancel_replace current=' + String(event.getCurrentFireId()))
            }
        } catch (error) {
            log('fireReplace listener ERROR ' + error)
        }
    })
})()
