// 验证 /home 的个人重生点、世界出生点回退与后室封锁。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const scriptPath = path.resolve(__dirname, '../server_scripts/home/main.js')

function createHarness() {
    let root
    const calls = {
        teleport: [],
        messages: [],
        standPositions: []
    }
    const vectors = new Map()
    const overworld = {
        dimension: 'minecraft:overworld',
        getSharedSpawnPos: () => ({ getX: () => 100, getY: () => 64, getZ: () => -20 }),
        getSharedSpawnAngle: () => 90
    }
    const backroom = { dimension: 'backroomroguelike:backroom' }
    const levels = new Map([
        ['minecraft:overworld', overworld],
        ['backroomroguelike:backroom', backroom]
    ])
    const server = {
        overworld: () => overworld,
        getLevel: key => {
            if (typeof key !== 'string') throw new Error('getLevel 需要 ResourceLocation')
            return levels.get(key) || null
        }
    }

    const sandbox = {
        console: { log() {} },
        HomePlayerClass: {
            findRespawnPositionAndUseSpawnBlock(level, pos, angle, forced, keepCharge) {
                calls.standPositions.push({ level, pos, angle, forced, keepCharge })
                const vector = vectors.get(String(level.dimension))
                if (vector == null) return { isPresent: () => false }
                return { isPresent: () => true, get: () => vector }
            }
        },
        ServerEvents: {
            commandRegistry(callback) {
                callback({
                    commands: {
                        literal(name) {
                            const node = {
                                name,
                                requires() { return node },
                                executes(fn) { node.run = fn; return node }
                            }
                            return node
                        }
                    },
                    register(node) { root = node }
                })
            }
        }
    }
    vm.runInNewContext(fs.readFileSync(scriptPath, 'utf8'), sandbox)

    function player(dimension) {
        const state = {
            dimension,
            respawnPosition: null,
            respawnDimension: 'minecraft:overworld',
            respawnAngle: 0,
            respawnForced: false
        }
        return {
            getLevel: () => ({ dimension: state.dimension }),
            getServer: () => server,
            getRespawnPosition: () => state.respawnPosition,
            getRespawnDimension: () => ({ location: () => state.respawnDimension }),
            getRespawnAngle: () => state.respawnAngle,
            isRespawnForced: () => state.respawnForced,
            teleportTo(...args) { calls.teleport.push(args) },
            tell(message) { calls.messages.push(message) },
            state
        }
    }

    return {
        calls,
        vectors,
        root,
        player,
        run(player) {
            return root.run({ source: { player } })
        }
    }
}

test('/home 返回有效的个人重生点并保留重生锚充能', () => {
    const harness = createHarness()
    const p = harness.player('minecraft:overworld')
    p.state.respawnPosition = { block: 'bed' }
    p.state.respawnAngle = 135
    p.state.respawnForced = true
    harness.vectors.set('minecraft:overworld', { x: () => 10.5, y: () => 70.1, z: () => 20.5 })

    assert.equal(harness.run(p), 1)
    assert.deepEqual(harness.calls.teleport, [['minecraft:overworld', 10.5, 70.1, 20.5, 135, 0]])
    assert.equal(harness.calls.standPositions[0].forced, true)
    assert.equal(harness.calls.standPositions[0].keepCharge, true)
    assert.deepEqual(harness.calls.messages, ['§a已返回你的出生点'])
})

test('/home 未设置个人重生点时回主世界世界出生点', () => {
    const harness = createHarness()
    const p = harness.player('minecraft:overworld')
    harness.vectors.set('minecraft:overworld', { x: () => 100.5, y: () => 64.1, z: () => -19.5 })

    assert.equal(harness.run(p), 1)
    assert.deepEqual(harness.calls.teleport, [['minecraft:overworld', 100.5, 64.1, -19.5, 90, 0]])
    assert.equal(harness.calls.standPositions[0].forced, true)
    assert.equal(harness.calls.standPositions[0].pos.getX(), 100)
})

test('/home 在后室维度内被阻止', () => {
    const harness = createHarness()
    const p = harness.player('backroomroguelike:backroom')

    assert.equal(harness.run(p), 0)
    assert.deepEqual(harness.calls.teleport, [])
    assert.deepEqual(harness.calls.messages, ['§c神秘力量阻止了你的传送'])
})

test('/home 不会把玩家传送进后室重生点', () => {
    const harness = createHarness()
    const p = harness.player('minecraft:overworld')
    p.state.respawnPosition = { block: 'bed' }
    p.state.respawnDimension = 'backroomroguelike:backroom'
    harness.vectors.set('backroomroguelike:backroom', { x: () => 1, y: () => 2, z: () => 3 })

    assert.equal(harness.run(p), 0)
    assert.deepEqual(harness.calls.teleport, [])
    assert.deepEqual(harness.calls.messages, ['§c神秘力量阻止了你的传送'])
})

test('/home 控制台调用不执行传送', () => {
    const harness = createHarness()

    assert.equal(harness.root.run({ source: { player: null } }), 0)
    assert.deepEqual(harness.calls.teleport, [])
})
