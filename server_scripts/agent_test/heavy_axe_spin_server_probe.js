/*
 * 重斧击飞/旋转验收探针（服务端）：提供命中命令与逐 tick 轨迹采样。
 * 仅测试用途，由 client_scripts/agent_test/heavy_axe_spin_probe.js 调用。
 */
(function () {
    const HeavyAxeLaunchEvents = Java.loadClass('com.uniye.mysticartifacts.event.HeavyAxeLaunchEvents')
    const ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
    const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
    const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
    const EquipmentSlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
    const FakePlayerFactory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')

    // name -> recorder
    let records = {}

    function round(v, digits) {
        let p = Math.pow(10, digits == null ? 4 : digits)
        return Math.round(Number(v) * p) / p
    }

    function snapshot(e, t) {
        return {
            t: t,
            x: round(e.getX(), 4), y: round(e.getY(), 4), z: round(e.getZ(), 4),
            ground: Boolean(e.onGround()),
            alive: Boolean(e.isAlive()),
            hp: round(e.getHealth(), 3)
        }
    }

    // 逐 tick 位置差作为速度（KubeJS 脚本内直接读服务端实体 deltaMovement 会触发包装异常）
    function addDerivedVelocity(rec, sample) {
        let prev = rec.prevSample
        if (prev == null || sample.gone) {
            sample.vx = 0; sample.vy = 0; sample.vz = 0
        } else {
            let dt = sample.t - prev.t
            if (dt <= 0) dt = 1
            sample.vx = round((sample.x - prev.x) / dt, 5)
            sample.vy = round((sample.y - prev.y) / dt, 5)
            sample.vz = round((sample.z - prev.z) / dt, 5)
        }
        rec.prevSample = sample
        return sample
    }

    function startRecord(name, entity, level, before) {
        records[name] = {
            name: name,
            entityId: Number(entity.getId()),
            before: before,
            afterAttack: null,
            samples: [],
            tickCount: 0,
            entity: entity,
            prevSample: null
        }
        return records[name]
    }

    function findTagged(level, tag) {
        let it = level.getAllEntities().iterator()
        while (it.hasNext()) {
            let e = it.next()
            try {
                if (e.isAlive() && e.getTags().contains(tag)) {
                    return e
                }
            } catch (err) {
            }
        }
        return null
    }

    ServerEvents.tick(function (event) {
        let names = Object.keys(records)
        if (names.length === 0) {
            return
        }
        let server = event.server
        if (server == null) {
            return
        }
        let level = server.overworld()
        if (level == null) {
            return
        }
        for (let i = 0; i < names.length; i++) {
            let rec = records[names[i]]
            if (rec == null || rec.flushed) {
                continue
            }
            if (rec.samples.length >= 260) {
                continue
            }
            rec.tickCount = (rec.tickCount == null ? 0 : rec.tickCount) + 1
            let rel = rec.tickCount
            let e = rec.entity
            if (e == null) {
                rec.samples.push({ t: rel, gone: true })
                continue
            }
            let aliveNow = false
            try {
                aliveNow = Boolean(e.isAlive())
            } catch (err) {
            }
            if (!aliveNow) {
                rec.samples.push({ t: rel, gone: true })
                continue
            }
            rec.samples.push(addDerivedVelocity(rec, snapshot(e, rel)))
        }
    })

    function summarize(rec) {
        let s = rec.samples
        let maxY = -1e9
        let maxZ = -1e9
        let maxHoriz = 0
        let firstLand = null
        let bounceStart = null
        let finalLand = null
        let hadAmped = false
        let last = null
        let bx = rec.before != null ? rec.before.x : (s.length > 0 ? s[0].x : 0)
        let bz = rec.before != null ? rec.before.z : (s.length > 0 ? s[0].z : 0)
        let by = rec.before != null ? rec.before.y : 150
        for (let i = 0; i < s.length; i++) {
            let q = s[i]
            if (q.gone) {
                break
            }
            last = q
            if (q.y > maxY) maxY = q.y
            if (q.z > maxZ) maxZ = q.z
            let dx = q.x - bx
            let dz = q.z - bz
            let h = Math.sqrt(dx * dx + dz * dz)
            if (h > maxHoriz) maxHoriz = h
            if (q.ground) {
                if (firstLand == null && i > 0 && q.y > by - 0.001) {
                    firstLand = q
                } else if (firstLand != null && bounceStart != null && finalLand == null) {
                    finalLand = q
                }
            } else if (firstLand != null && bounceStart == null && q.y > firstLand.y + 0.2) {
                bounceStart = q
            }
        }
        return {
            name: rec.name,
            entityId: rec.entityId,
            before: rec.before,
            afterAttack: rec.afterAttack,
            maxY: round(maxY, 4),
            rise: round(maxY - by, 4),
            maxZ: round(maxZ, 4),
            maxHorizontal: round(maxHoriz, 4),
            firstLandTick: firstLand == null ? null : firstLand.t,
            firstLandHealth: firstLand == null ? null : firstLand.hp,
            bounceStartTick: bounceStart == null ? null : bounceStart.t,
            finalLandTick: finalLand == null ? null : finalLand.t,
            hadAmped: hadAmped,
            last: last,
            sampleCount: s.length
        }
    }

    function handleHit(ctx, tag, recName) {
        let player = ctx.source.playerOrException
        let level = ctx.source.level
        let target = findTagged(level, tag)
        if (target == null) {
            console.info('MAHA_HIT missing=' + tag)
            return 0
        }
        let before = snapshot(target, 0)
        let rec = startRecord(recName, target, level, before)
        player.attackStrengthTicker = 100
        player.attack(target)
        rec.afterAttack = snapshot(target, 0)
        console.info('MAHA_HIT tag=' + tag + ' record=' + recName + ' item=' + String(player.getMainHandItem()))
        return 1
    }

    function handleHitForce(ctx, tag, recName) {
        let player = ctx.source.playerOrException
        let level = ctx.source.level
        let target = findTagged(level, tag)
        if (target == null) {
            return 0
        }
        target.invulnerableTime = 0
        player.attackStrengthTicker = 100
        let before = snapshot(target, 0)
        let rec = startRecord(recName, target, level, before)
        player.attack(target)
        rec.afterAttack = snapshot(target, 0)
        console.info('MAHA_HITFORCE tag=' + tag + ' record=' + recName)
        return 1
    }

    function handleHitMulti(ctx, tagA, recA, tagB, recB) {
        let player = ctx.source.playerOrException
        let level = ctx.source.level
        let a = findTagged(level, tagA)
        let b = findTagged(level, tagB)
        if (a == null || b == null) {
            return 0
        }
        let ra = startRecord(recA, a, level, snapshot(a, 0))
        let rb = startRecord(recB, b, level, snapshot(b, 0))
        player.attackStrengthTicker = 100
        player.attack(a)
        ra.afterAttack = snapshot(a, 0)
        player.attackStrengthTicker = 100
        player.attack(b)
        rb.afterAttack = snapshot(b, 0)
        console.info('MAHA_HITMULTI a=' + ra.name + ' b=' + rb.name)
        return 1
    }

    function handleFakeHit(ctx, tag, recName) {
        let player = ctx.source.playerOrException
        let level = ctx.source.level
        let target = tag === 'self' ? player : findTagged(level, tag)
        if (target == null) {
            return 0
        }
        let stack = player.getMainHandItem().copy()
        if (String(stack).indexOf('air') >= 0 || stack.isEmpty()) {
            console.info('MAHA_FAKEHIT missing_item=' + String(stack))
            return 0
        }
        let fake = FakePlayerFactory.getMinecraft(level)
        fake.setPos(0.5, 150.0, 0.5)
        let before = snapshot(target, 0)
        let rec = startRecord(recName, target, level, before)
        fake.setItemSlot(EquipmentSlot.MAINHAND, stack)
        fake.attack(target)
        rec.afterAttack = snapshot(target, 0)
        console.info('MAHA_FAKEHIT tag=' + tag + ' item=' + String(stack) + ' record=' + recName + ' target=' + target.getClass().getName())
        return 1
    }

    function handleFlush(ctx, recName) {
        let rec = records[recName]
        if (rec == null) {
            console.info('MAHA_FLUSH missing=' + recName)
            return 0
        }
        if (!rec.flushed) {
            rec.flushed = true
            let summary = summarize(rec)
            let payload = {
                summary: summary,
                before: rec.before,
                afterAttack: rec.afterAttack,
                samples: rec.samples
            }
            console.info('MAHA_TRACE ' + recName + ' ' + JSON.stringify(payload))
        }
        return 1
    }

    ServerEvents.commandRegistry(function (event) {
        const { commands: Commands, arguments: Arguments } = event

        function stringArg(name) {
            return Arguments.STRING.create(event)
        }

        // 把参数列表按输入顺序折叠成 Brigadier 链
        function buildSub(literal, argNames, handler) {
            let node = Commands.literal(literal)
            let chain = null
            for (let i = argNames.length - 1; i >= 0; i--) {
                let arg = Commands.argument(argNames[i], stringArg(argNames[i]))
                if (chain == null) {
                    chain = arg.executes(handler)
                } else {
                    chain = arg.then(chain)
                }
            }
            node = node.then(chain)
            return node
        }

        let root = Commands.literal('maha_axe')
            .requires(function (source) { return source.hasPermission(0) })

        root = root.then(buildSub('hit', ['tag', 'record'], function (ctx) {
            return handleHit(ctx, String(Arguments.STRING.getResult(ctx, 'tag')),
                String(Arguments.STRING.getResult(ctx, 'record')))
        }))
        root = root.then(buildSub('hitforce', ['tag', 'record'], function (ctx) {
            return handleHitForce(ctx, String(Arguments.STRING.getResult(ctx, 'tag')),
                String(Arguments.STRING.getResult(ctx, 'record')))
        }))
        root = root.then(buildSub('hitmulti', ['tagA', 'recA', 'tagB', 'recB'], function (ctx) {
            return handleHitMulti(ctx,
                String(Arguments.STRING.getResult(ctx, 'tagA')),
                String(Arguments.STRING.getResult(ctx, 'recA')),
                String(Arguments.STRING.getResult(ctx, 'tagB')),
                String(Arguments.STRING.getResult(ctx, 'recB')))
        }))
        root = root.then(buildSub('fakehit', ['tag', 'record'], function (ctx) {
            return handleFakeHit(ctx,
                String(Arguments.STRING.getResult(ctx, 'tag')),
                String(Arguments.STRING.getResult(ctx, 'record')))
        }))
        root = root.then(Commands.literal('flush')
            .then(Commands.argument('record', stringArg('record')).executes(function (ctx) {
                return handleFlush(ctx, String(Arguments.STRING.getResult(ctx, 'record')))
            })))
        root = root.then(Commands.literal('dropall').executes(function (ctx) {
            records = {}
            return 1
        }))

        event.register(root)
    })
})()
