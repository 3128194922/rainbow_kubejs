// 执行真实自爆背包脚本，验证炸弹实体绑定 owner、槽位清理与构造失败兜底。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILE = path.join(__dirname, '..', 'server_scripts', 'EntityEvents.js');
const EMPTY = { isEmpty: () => true };

function stack(id) {
    return { getId: () => id, isEmpty: () => false };
}

function harness(options = {}) {
    const captured = { spawned: [], explosions: [], errors: [], cleared: [] };
    const handlers = {};
    const backSlots = options.backSlots || [];
    const level = {
        isClientSide: () => false,
        addFreshEntity: entity => captured.spawned.push(entity),
        createExplosion: (x, y, z) => {
            const explosion = {
                x, y, z,
                strength: null, fire: null, owner: null, mode: null,
                strength(value) { this.strength = value; return this; },
                causesFire(value) { this.fire = value; return this; },
                exploder(value) { this.owner = value; return this; },
                explosionMode(value) { this.mode = value; return this; },
                explode() {
                    if (options.explosionThrows) throw new Error('explode failed');
                    captured.explosions.push(this);
                }
            };
            return explosion;
        }
    };
    const entity = {
        x: 10, y: 64, z: -5,
        level,
        isPlayer: () => true,
        getType: () => 'minecraft:player',
        getCuriosStacksHandler: () => null
    };
    const backHandler = {
        getStacks: () => ({
            getSlots: () => backSlots.length,
            getStackInSlot: index => backSlots[index] || EMPTY,
            setStackInSlot: (index, value) => captured.cleared.push({ index, value })
        })
    };

    class PrimedTnt {
        constructor(ownerLevel, x, y, z, owner) {
            if (options.spawnThrows) throw new Error('spawn failed');
            this.kind = 'minecraft:tnt';
            this.level = ownerLevel;
            this.x = x;
            this.y = y;
            this.z = z;
            this.owner = owner;
        }
    }
    class ShrapnelBomb extends PrimedTnt {
        constructor(ownerLevel, x, y, z, owner) {
            super(ownerLevel, x, y, z, owner);
            this.kind = 'oreganized:shrapnel_bomb';
        }
    }
    class SporeBomb extends PrimedTnt {
        constructor(ownerLevel, x, y, z, owner) {
            super(ownerLevel, x, y, z, owner);
            this.kind = 'savage_and_ravage:spore_bomb';
        }
    }

    const context = vm.createContext({
        console: { log: value => captured.errors.push(String(value)) },
        Math,
        global: {},
        EntityEvents: { hurt() {}, death: callback => { handlers.death = callback; } },
        hasCurios: (target, id) => backSlots.some(item => item && item.getId() === id),
        getCuriosHandler: (target, slot) => (slot === 'back' ? backHandler : null),
        ItemStack: { EMPTY },
        PrimedTnt,
        ShrapnelBomb,
        SporeBomb
    });
    vm.runInContext(fs.readFileSync(FILE, 'utf8'), context, { filename: FILE });
    return {
        captured,
        entity,
        die(attacker = null) {
            assert.ok(handlers.death, '未注册 EntityEvents.death');
            handlers.death({
                getServer: () => ({ runCommandSilent: command => captured.errors.push('command:' + command) }),
                getEntity: () => entity,
                getSource: () => ({ getPlayer: () => attacker })
            });
        }
    };
}

test('TNT 背包死亡时用实体 API 生成绑定佩戴者的炸弹', () => {
    const h = harness({ backSlots: [stack('minecraft:tnt')] });
    h.die();
    assert.equal(h.captured.spawned.length, 1);
    const bomb = h.captured.spawned[0];
    assert.equal(bomb.kind, 'minecraft:tnt');
    assert.equal(bomb.owner, h.entity);
    assert.deepEqual([bomb.x, bomb.y, bomb.z], [10, 64, -5]);
    assert.deepEqual(h.captured.cleared, [{ index: 0, value: EMPTY }]);
    assert.deepEqual(h.captured.errors, []);
});

test('破片炸弹与孢子炸弹保留各自原生实体类型并绑定佩戴者', () => {
    for (const [id, kind] of [
        ['oreganized:shrapnel_bomb', 'oreganized:shrapnel_bomb'],
        ['savage_and_ravage:spore_bomb', 'savage_and_ravage:spore_bomb']
    ]) {
        const h = harness({ backSlots: [stack(id)] });
        h.die();
        assert.equal(h.captured.spawned.length, 1);
        assert.equal(h.captured.spawned[0].kind, kind);
        assert.equal(h.captured.spawned[0].owner, h.entity);
        assert.deepEqual(h.captured.errors, []);
    }
});

test('清空炸弹实际所在槽位，不误删 0 号槽的其它饰品', () => {
    const other = stack('rainbow:wind_wing');
    const bomb = stack('minecraft:tnt');
    const h = harness({ backSlots: [other, bomb] });
    h.die();
    assert.deepEqual(h.captured.cleared, [{ index: 1, value: EMPTY }]);
});

test('没有炸弹时不生成实体、不清槽位、不发指令', () => {
    const h = harness({ backSlots: [stack('rainbow:wind_wing')] });
    h.die();
    assert.deepEqual(h.captured.spawned, []);
    assert.deepEqual(h.captured.cleared, []);
    assert.deepEqual(h.captured.explosions, []);
    assert.deepEqual(h.captured.errors, []);
});

test('实体构造失败时回退为 exploder(佩戴者) 的 API 爆炸', () => {
    const h = harness({ backSlots: [stack('minecraft:tnt')], spawnThrows: true });
    h.die();
    assert.deepEqual(h.captured.spawned, []);
    assert.equal(h.captured.explosions.length, 1);
    assert.equal(h.captured.explosions[0].owner, h.entity);
    assert.equal(h.captured.explosions[0].strength, 4);
    assert.equal(h.captured.explosions[0].mode, 'tnt');
    assert.deepEqual(h.captured.cleared, [{ index: 0, value: EMPTY }]);
    assert.equal(h.captured.errors.length, 1);
});

test('兜底爆炸也失败时保留炸弹，交给正常死亡掉落', () => {
    const h = harness({ backSlots: [stack('minecraft:tnt')], spawnThrows: true, explosionThrows: true });
    h.die();
    assert.deepEqual(h.captured.spawned, []);
    assert.deepEqual(h.captured.cleared, []);
    assert.equal(h.captured.errors.length, 2);
});
