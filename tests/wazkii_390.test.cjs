// 彩蛋回归测试：验证普通物品注册、精确名称、击杀目标筛选与死亡地点掉落。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const STARTUP_SCRIPT = path.join(ROOT, 'startup_scripts/wazkii_390/main.js');
const SERVER_SCRIPT = path.join(ROOT, 'server_scripts/wazkii_390/main.js');
const TEXTURE_FILE = path.join(ROOT, 'assets/rainbow/textures/item/wazkii_390.png');

function makeLevel(clientSide = false) {
    return {
        isClientSide: () => clientSide
    };
}

function makePlayer(username, level, options = {}) {
    const drops = [];
    return {
        username,
        level,
        drops,
        isPlayer: () => options.isPlayer !== false,
        spawnAtLocation(stack) {
            drops.push(stack);
            if (options.throwOnDrop) throw new Error('drop failed');
            return { stack };
        }
    };
}

function loadStartup() {
    const records = [];
    const context = vm.createContext({
        StartupEvents: {
            registry(registryType, callback) {
                callback({
                    create(id, itemType) {
                        const record = {
                            registryType,
                            id,
                            itemType,
                            displayName: null,
                            texture: null
                        };
                        records.push(record);
                        const builder = {
                            displayName(value) {
                                record.displayName = value;
                                return builder;
                            },
                            texture(value) {
                                record.texture = value;
                                return builder;
                            }
                        };
                        return builder;
                    }
                });
            }
        }
    });
    vm.runInContext(fs.readFileSync(STARTUP_SCRIPT, 'utf8'), context, { filename: STARTUP_SCRIPT });
    return records;
}

function loadServer() {
    let deathHandler = null;
    const logs = [];
    const context = vm.createContext({
        console: {
            log(message) {
                logs.push(String(message));
            }
        },
        EntityEvents: {
            death(handler) {
                deathHandler = handler;
            }
        },
        Item: {
            of(id, count) {
                return { id, count };
            }
        }
    });
    vm.runInContext(fs.readFileSync(SERVER_SCRIPT, 'utf8'), context, { filename: SERVER_SCRIPT });
    return { deathHandler, logs };
}

test('注册带自定义材质的普通物品并使用带引号的精确名称', () => {
    const records = loadStartup();
    assert.equal(records.length, 1);
    assert.equal(records[0].registryType, 'item');
    assert.equal(records[0].id, 'rainbow:wazkii_390');
    assert.equal(records[0].itemType, 'basic');
    assert.equal(records[0].displayName, '“凋零合金碎片”');
    assert.equal(records[0].texture, 'rainbow:item/wazkii_390');
});

test('凋零合金碎片贴图存在且为 16x16 PNG', () => {
    const texture = fs.readFileSync(TEXTURE_FILE);
    assert.deepEqual(
        Array.from(texture.subarray(0, 8)),
        [137, 80, 78, 71, 13, 10, 26, 10]
    );
    assert.equal(texture.toString('ascii', 12, 16), 'IHDR');
    assert.equal(texture.readUInt32BE(16), 16);
    assert.equal(texture.readUInt32BE(20), 16);
});

test('玩家击杀 wazkii_390 时在受害者位置生成一个物品', () => {
    const { deathHandler } = loadServer();
    const level = makeLevel();
    const victim = makePlayer('wazkii_390', level);
    const killer = makePlayer('other_player', level);
    deathHandler({
        getEntity: () => victim,
        getSource: () => ({ getPlayer: () => killer })
    });
    assert.deepEqual(victim.drops, [{ id: 'rainbow:wazkii_390', count: 1 }]);
});

test('其他玩家死亡或击杀者不是玩家时不生成物品', () => {
    const { deathHandler } = loadServer();
    const level = makeLevel();
    const otherVictim = makePlayer('another_player', level);
    deathHandler({
        getEntity: () => otherVictim,
        getSource: () => ({ getPlayer: () => makePlayer('killer', level) })
    });
    assert.equal(otherVictim.drops.length, 0);

    const targetVictim = makePlayer('wazkii_390', level);
    deathHandler({
        getEntity: () => targetVictim,
        getSource: () => ({ getPlayer: () => null })
    });
    assert.equal(targetVictim.drops.length, 0);
});

test('客户端死亡事件不生成物品，掉落异常只记录日志', () => {
    const { deathHandler, logs } = loadServer();
    const clientLevel = makeLevel(true);
    const clientVictim = makePlayer('wazkii_390', clientLevel);
    deathHandler({
        getEntity: () => clientVictim,
        getSource: () => ({ getPlayer: () => makePlayer('killer', clientLevel) })
    });
    assert.equal(clientVictim.drops.length, 0);

    const serverLevel = makeLevel();
    const victim = makePlayer('wazkii_390', serverLevel, { throwOnDrop: true });
    deathHandler({
        getEntity: () => victim,
        getSource: () => ({ getPlayer: () => makePlayer('killer', serverLevel) })
    });
    assert.equal(victim.drops.length, 1);
    assert.match(logs[0], /生成凋零合金碎片失败/);
});
