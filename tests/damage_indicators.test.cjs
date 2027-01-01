// 执行实际飘字脚本；只替换 Forge 和 ParticleJS 边界，验证合并数量与命中归属。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CRITICAL = 'com.morecallback.event.ApothicCriticalHitEvent';
const DAMAGE = 'net.minecraftforge.event.entity.living.LivingDamageEvent';
const HEAL = 'net.minecraftforge.event.entity.living.LivingHealEvent';
const TICK = 'net.minecraftforge.event.TickEvent$ServerTickEvent';

function harness() {
    const hooks = new Map();
    const particles = [];
    const errors = [];
    const context = vm.createContext({
        console: { log: value => errors.push(String(value)) },
        global: {},
        StartupEvents: { registry: () => {} },
        ForgeEvents: { onEvent: (id, callback) => hooks.set(id, callback) },
        ParticleJS: { spawn: (level, id, options) => particles.push({ level, id, ...options }) },
        Registries: { DAMAGE_TYPE: 'damage_type' },
        ResourceKey: { create: (registry, location) => ({ registry, location: String(location) }) },
        ResourceLocation: class ResourceLocation {
            constructor(namespace, location) {
                if (location === undefined && String(namespace).indexOf(':') >= 0) {
                    let parts = String(namespace).split(':');
                    this.namespace = parts[0];
                    this.location = parts[1];
                } else {
                    this.namespace = namespace;
                    this.location = location;
                }
            }
            toString() {
                return this.namespace + ':' + this.location;
            }
        }
    });
    const file = path.join(__dirname, '..', 'startup_scripts', 'damage_indicators', 'main.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    const level = { isClientSide: () => false, getTime: () => 100 };
    function entity(id, x = 20, health = 10, maxHealth = 20) {
        return {
            level, getUuid: () => id, getX: () => x, getY: () => 64,
            getZ: () => 30, getEyeY: () => 65.6, getBbHeight: () => 1.8,
            getRandomX: () => x, getRandomZ: () => 30,
            getHealth: () => health, getMaxHealth: () => maxHealth
        };
    }
    function fire(id, event) {
        assert.ok(hooks.has(id), '未注册事件：' + id);
        hooks.get(id)(event);
        assert.deepEqual(errors, []);
    }
    return {
        particles, entity, level, fire,
        crit: (target, source) => fire(CRITICAL, { getTarget: () => target, getDamageSource: () => source }),
        damage: (target, source, amount = 12.25) => fire(DAMAGE, {
            getEntity: () => target, getSource: () => source, getAmount: () => amount
        }),
        heal: (target, amount) => fire(HEAL, {
            getEntity: () => target, getAmount: () => amount
        })
    };
}

// DamageSource 继承 Java Object.equals；同类型的两次攻击仍是不同伤害源实例。
function source(type = 'arrow') {
    return { getMsgId: () => type, equals(other) { return this === other; } };
}

test('普通命中只生成一个伤害文本粒子，坐标来自受击目标', () => {
    const h = harness();
    h.damage(h.entity('victim'), source());
    assert.equal(h.particles.length, 1);
    assert.equal(h.particles[0].text, '12.3');
    assert.deepEqual([h.particles[0].x, h.particles[0].y, h.particles[0].z], [20, 65.6, 30]);
});

test('普通与暴击伤害数字都使用无重力上浮淡出参数', () => {
    const source = fs.readFileSync(
        path.join(__dirname, '..', 'startup_scripts', 'damage_indicators', 'main.js'),
        'utf8'
    );
    for (const snippet of ['.lifetime(35)', '.gravity(0)', '.friction(0.9)', '.velocity(0, 0.1, 0)', ".behavior('fade')"]) {
        assert.ok(source.split(snippet).length - 1 >= 2, '缺少两份粒子定义：' + snippet);
    }
});

test('伤害数字按一位小数显示，与假人显示一致', () => {
    const h = harness();
    h.damage(h.entity('victim'), source(), 7.04);
    assert.equal(h.particles[0].text, '7.0');
});

test('暴击事件不单独飘字，最终伤害合并为一个文本且标记只消费一次', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    assert.equal(h.particles.length, 0);
    h.damage(target, hit);
    assert.equal(h.particles.length, 1);
    assert.equal(h.particles[0].text, '暴击 12.3！');
    assert.equal(h.particles[0].textColor, 0xFF0000);
    assert.equal(h.particles[0].textOutlineColor, 0x330000);
    h.damage(target, hit);
    assert.equal(h.particles[1].text, '12.3');
});

test('同一目标的其他伤害源不会抢走暴击标记', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    h.damage(target, source());
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['12.3', '暴击 12.3！']);
});

test('同一伤害源命中其他目标不会串用暴击标记', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    h.damage(h.entity('other', 40), hit);
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['12.3', '暴击 12.3！']);
});

test('被取消伤害的未消费标记在tick结束清理，下一次攻击显示普通数字', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    h.fire(TICK, { phase: 'END' });
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['12.3']);
});

test('tick开始阶段不清除正在等待伤害的标记', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    h.fire(TICK, { phase: 'START' });
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['暴击 12.3！']);
});

test('下一tick的命中不继承迟到的旧暴击标记', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.crit(target, hit);
    h.level.getTime = () => 101;
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['12.3']);
});

test('同一Java伤害源的不同脚本包装通过equals匹配', () => {
    const h = harness(), target = h.entity('victim'), identity = {};
    const wrap = () => ({ getMsgId: () => 'arrow', identity, equals(other) { return this.identity === other.identity; } });
    h.crit(target, wrap());
    h.damage(target, wrap());
    assert.deepEqual(h.particles.map(p => p.text), ['暴击 12.3！']);
});

// 普通命中和暴击均保留分类颜色。
test('魔法和真实伤害普通命中与暴击均保留分类颜色', () => {
    for (const [type, color] of [['magic', 0xAA00FF], ['generic', 0xFFFFFF]]) {
        const h = harness(), target = h.entity('victim'), hit = source(type);
        h.damage(target, hit);
        assert.equal(h.particles[0].textColor, color);
        h.crit(target, hit);
        h.damage(target, hit);
        assert.equal(h.particles.length, 2);
        assert.equal(h.particles[1].text, '暴击 12.3！');
        assert.equal(h.particles[1].textColor, color);
        assert.equal(h.particles[1].textOutlineColor, color === 0xFFFFFF ? 0x333333 : 0x220033);
    }
});

test('自定义真实伤害类型按注册表 ID 显示白色伤害数字', () => {
    const h = harness(), target = h.entity('victim');
    const hit = {
        getMsgId: () => 'player',
        is(key) {
            return key != null && String(key.location) === 'rainbow:dismas_scarf';
        },
        equals(other) { return this === other; }
    };
    h.damage(target, hit, 6);
    assert.equal(h.particles.length, 1);
    assert.equal(h.particles[0].textColor, 0xFFFFFF);
    assert.equal(h.particles[0].textOutlineColor, 0x333333);
});

test('客户端事件不生成文本或暴击标记', () => {
    const h = harness(), target = h.entity('victim'), hit = source();
    h.level.isClientSide = () => true;
    h.crit(target, hit);
    h.damage(target, hit);
    assert.equal(h.particles.length, 0);
    h.level.isClientSide = () => false;
    h.damage(target, hit);
    assert.deepEqual(h.particles.map(p => p.text), ['12.3']);
});

test('伤害数字粒子缩放为原先的一半（普通 0.85 / 暴击 1.2）', () => {
    const file = path.join(__dirname, '..', 'startup_scripts', 'damage_indicators', 'main.js');
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /\.scale\(0\.85\)/);
    assert.match(source, /\.scale\(1\.2\)/);
    assert.doesNotMatch(source, /\.scale\(1\.7\)|\.scale\(2\.4\)/);
});

test('治疗事件显示实际恢复量，不把溢出治疗算进飘字', () => {
    const h = harness(), target = h.entity('victim', 20, 10, 12);
    h.heal(target, 4.26);
    assert.equal(h.particles.length, 1);
    assert.equal(h.particles[0].text, '2.0');
    assert.equal(h.particles[0].textColor, 0x55FF55);
    assert.equal(h.particles[0].textOutlineColor, 0x003300);
    assert.deepEqual([h.particles[0].x, h.particles[0].y, h.particles[0].z], [20, 65.6, 30]);
});

test('治疗数字保留一位小数并使用普通文本粒子', () => {
    const h = harness(), target = h.entity('victim', 20, 0, 20);
    h.heal(target, 7.04);
    assert.equal(h.particles[0].text, '7.0');
    assert.equal(h.particles[0].id, 'rainbow:damage_indicator_text');
});

test('满血、零值、负值、小于 1.0 和客户端治疗不生成治疗粒子', () => {
    const h = harness();
    h.heal(h.entity('full', 20, 20, 20), 4);
    h.heal(h.entity('zero', 20, 10, 20), 0);
    h.heal(h.entity('negative', 20, 10, 20), -3);
    h.heal(h.entity('tiny', 20, 10, 20), 0.99);
    h.heal(h.entity('tiny-half', 20, 10, 20), 0.5);
    h.heal(h.entity('tiny-float', 20, 10, 20), 0.05);
    const clientTarget = h.entity('client', 20, 10, 20);
    h.level.isClientSide = () => true;
    h.heal(clientTarget, 4);
    assert.equal(h.particles.length, 0);
});

test('恰好 1.0 的恢复仍生成不带加号的绿色治疗粒子', () => {
    const h = harness(), target = h.entity('exact', 20, 10, 20);
    h.heal(target, 1.0);
    assert.equal(h.particles.length, 1);
    assert.equal(h.particles[0].text, '1.0');
    assert.equal(h.particles[0].textColor, 0x55FF55);
    assert.equal(h.particles[0].text.startsWith('+'), false);
});

test('溢出后的实际恢复量小于 1.0 时不生成治疗粒子', () => {
    const h = harness(), target = h.entity('near-full', 20, 19.5, 20);
    h.heal(target, 4);
    assert.equal(h.particles.length, 0);
});
