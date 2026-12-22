// 验证副手打火石 + 主手 TNT 类物品右键时点燃并丢出，且不破坏原版交互取消流程。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILE = path.join(__dirname, '..', 'server_scripts', 'tnt_throw', 'main.js');

function makeStack(id, count = 1) {
    const stack = {
        id,
        count,
        isEmpty: () => stack.count <= 0,
        shrink: amount => { stack.count -= amount; }
    };
    return stack;
}

function harness(options = {}) {
    const spawned = [];
    const sounds = [];
    const errors = [];
    const handlers = {};

    class PrimedTnt {
        constructor(level, x, y, z, owner) {
            this.kind = 'minecraft:tnt';
            this.level = level;
            this.x = x;
            this.y = y;
            this.z = z;
            this.owner = owner;
            this.motion = [0, 0, 0];
        }
        setDeltaMovement(x, y, z) {
            this.motion = [x, y, z];
        }
    }
    class ShrapnelBomb extends PrimedTnt {
        constructor(level, x, y, z, owner) {
            super(level, x, y, z, owner);
            this.kind = 'oreganized:shrapnel_bomb';
        }
    }
    class SporeBomb extends PrimedTnt {
        constructor(level, x, y, z, owner) {
            super(level, x, y, z, owner);
            this.kind = 'savage_and_ravage:spore_bomb';
        }
    }

    const level = {
        isClientSide: () => options.clientSide === true,
        addFreshEntity: entity => {
            if (options.spawnThrows) throw new Error('spawn failed');
            spawned.push(entity);
        },
        playSound: (...args) => sounds.push(args)
    };

    function makePlayer(overrides = {}) {
        const offhand = overrides.offhand === undefined ? makeStack('minecraft:flint_and_steel', 1) : overrides.offhand;
        const look = overrides.look || { x: 0, y: 0, z: 1 };
        const creative = options.creative === true;
        const sneaking = options.sneaking === true;
        return {
            level,
            offhand,
            creative,
            sneaking,
            getOffhandItem: () => offhand,
            getLookAngle: () => ({
                x: () => look.x,
                y: () => look.y,
                z: () => look.z
            }),
            getX: () => 10,
            getEyeY: () => 65.62,
            getZ: () => 20,
            getY: () => 64,
            isCreative: () => creative,
            isShiftKeyDown: () => sneaking
        };
    }

    const context = vm.createContext({
        console: { log: value => errors.push(String(value)) },
        global: {},
        ItemEvents: { rightClicked: callback => { handlers.item = callback; } },
        BlockEvents: { rightClicked: callback => { handlers.block = callback; } },
        PrimedTnt,
        ShrapnelBomb: options.shrapnelClass === undefined ? ShrapnelBomb : options.shrapnelClass,
        SporeBomb: options.sporeClass === undefined ? SporeBomb : options.sporeClass
    });
    vm.runInContext(fs.readFileSync(FILE, 'utf8'), context, { filename: FILE });

    function makeEvent(player, item, hand = 'MAIN_HAND') {
        return {
            level,
            player,
            item,
            hand,
            canceled: false,
            cancel() {
                this.canceled = true;
                const error = new Error('event exit');
                error.eventExit = true;
                throw error;
            }
        };
    }

    function click(kind, event) {
        const handler = kind === 'item' ? handlers.item : handlers.block;
        assert.ok(handler, '未注册 ' + kind + ' 右键处理器');
        try {
            handler(event);
        } catch (error) {
            // 真实 KubeJS 的 event.cancel() 通过 EventExit 中断当前处理器；
            // 若脚本误把它放进 try/catch，会在 errors 中留下错误日志。
            if (!error || error.eventExit !== true) throw error;
        }
    }

    return { spawned, sounds, errors, makePlayer, makeEvent, click };
}

test('副手打火石主手 TNT 右键空气：生成带 owner 的引信 TNT 并丢出，消耗一个物品并取消事件', () => {
    const h = harness();
    const player = h.makePlayer();
    const item = makeStack('minecraft:tnt', 3);
    const event = h.makeEvent(player, item);
    h.click('item', event);

    assert.equal(h.spawned.length, 1);
    const bomb = h.spawned[0];
    assert.equal(bomb.kind, 'minecraft:tnt');
    assert.equal(bomb.owner, player);
    assert.deepEqual([bomb.x, bomb.y, bomb.z], [10, 65.47, 20.5]);
    assert.deepEqual(bomb.motion, [0, 0.15, 1.15]);
    assert.equal(item.count, 2);
    assert.equal(event.canceled, true);
    assert.equal(h.sounds.length, 1);
    assert.equal(h.sounds[0][4], 'minecraft:item.flintandsteel.use');
    assert.deepEqual(h.errors, []);
});

test('对方块右键同样触发起火投掷并取消原版方块交互', () => {
    const h = harness();
    const player = h.makePlayer();
    const item = makeStack('minecraft:tnt', 1);
    const event = h.makeEvent(player, item);
    h.click('block', event);

    assert.equal(h.spawned.length, 1);
    assert.equal(item.count, 0);
    assert.equal(event.canceled, true);
    assert.deepEqual(h.errors, []);
});

test('破片炸弹与孢子炸弹保留各自原生引信实体类型', () => {
    for (const [id, kind] of [
        ['oreganized:shrapnel_bomb', 'oreganized:shrapnel_bomb'],
        ['savage_and_ravage:spore_bomb', 'savage_and_ravage:spore_bomb']
    ]) {
        const h = harness();
        const player = h.makePlayer();
        const item = makeStack(id, 1);
        h.click('item', h.makeEvent(player, item));
        assert.equal(h.spawned.length, 1);
        assert.equal(h.spawned[0].kind, kind);
        assert.equal(h.spawned[0].owner, player);
        assert.equal(item.count, 0);
        assert.deepEqual(h.errors, []);
    }
});

test('模组炸弹实体类缺失时回退为原版引信 TNT', () => {
    for (const id of ['oreganized:shrapnel_bomb', 'savage_and_ravage:spore_bomb']) {
        const h = harness({ shrapnelClass: null, sporeClass: null });
        const player = h.makePlayer();
        h.click('item', h.makeEvent(player, makeStack(id, 1)));
        assert.equal(h.spawned.length, 1);
        assert.equal(h.spawned[0].kind, 'minecraft:tnt');
        assert.deepEqual(h.errors, []);
    }
});

test('副手不是打火石时不触发、不消耗', () => {
    const h = harness();
    const player = h.makePlayer({ offhand: makeStack('minecraft:stone', 1) });
    const item = makeStack('minecraft:tnt', 2);
    const event = h.makeEvent(player, item);
    h.click('item', event);
    assert.equal(h.spawned.length, 0);
    assert.equal(item.count, 2);
    assert.equal(event.canceled, false);
    assert.equal(h.sounds.length, 0);
});

test('主手非 TNT 类物品不触发', () => {
    const h = harness();
    const player = h.makePlayer();
    const item = makeStack('minecraft:stone', 1);
    const event = h.makeEvent(player, item);
    h.click('item', event);
    assert.equal(h.spawned.length, 0);
    assert.equal(item.count, 1);
    assert.equal(event.canceled, false);
});

test('仅主手触发：副手手的右键不触发，且兼容 main_hand 小写形式', () => {
    const h = harness();
    const player = h.makePlayer();
    const offhandEvent = h.makeEvent(player, makeStack('minecraft:tnt', 1), 'OFF_HAND');
    h.click('item', offhandEvent);
    assert.equal(h.spawned.length, 0);
    assert.equal(offhandEvent.canceled, false);

    const lowerHandEvent = h.makeEvent(player, makeStack('minecraft:tnt', 1), 'main_hand');
    h.click('item', lowerHandEvent);
    assert.equal(h.spawned.length, 1);
    assert.equal(lowerHandEvent.canceled, true);
});

test('创造模式不消耗主手 TNT，但仍会点火丢出', () => {
    const h = harness({ creative: true });
    const player = h.makePlayer();
    const item = makeStack('minecraft:tnt', 2);
    h.click('item', h.makeEvent(player, item));
    assert.equal(h.spawned.length, 1);
    assert.equal(item.count, 2);
});

test('潜行右键保持原版/矿车安装逻辑，不触发点火投掷', () => {
    const h = harness({ sneaking: true });
    const player = h.makePlayer();
    const item = makeStack('minecraft:tnt', 1);
    const event = h.makeEvent(player, item);
    h.click('item', event);
    assert.equal(h.spawned.length, 0);
    assert.equal(item.count, 1);
    assert.equal(event.canceled, false);
});

test('客户端侧不生成实体', () => {
    const h = harness({ clientSide: true });
    const player = h.makePlayer();
    const item = makeStack('minecraft:tnt', 1);
    h.click('item', h.makeEvent(player, item));
    assert.equal(h.spawned.length, 0);
    assert.equal(item.count, 1);
});

test('主手为空或生成实体失败时不消耗物品、不取消事件并记录日志', () => {
    const empty = harness();
    const emptyPlayer = empty.makePlayer();
    empty.click('item', empty.makeEvent(emptyPlayer, makeStack('minecraft:tnt', 0)));
    assert.equal(empty.spawned.length, 0);

    const failing = harness({ spawnThrows: true });
    const player = failing.makePlayer();
    const item = makeStack('minecraft:tnt', 1);
    const event = failing.makeEvent(player, item);
    failing.click('item', event);
    assert.equal(failing.spawned.length, 0);
    assert.equal(item.count, 1);
    assert.equal(event.canceled, false);
    assert.equal(failing.errors.length, 1);
    assert.match(failing.errors[0], /\[TNT点火投掷\]/);
});
