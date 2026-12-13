const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function harness(options) {
  const cfg = options || {};
  const calls = { marked: 0, healed: 0, healedAmount: 0 };
  const dagger = cfg.dagger !== false;
  const sandbox = {
    console: { log() {} },
    BackstabbingEnchantment: {
      isLookingBehindTarget: () => cfg.behind !== false
    },
    global: {
      getStealthState: () => cfg.stealth !== false,
      markBackstabDamageIndicator: () => { calls.marked++; }
    },
    hasContextCurio: (context, role, player, id) => {
      if (id === 'rainbow:assassination_dagger') return dagger;
      if (id === 'rainbow:blood_collection_bag') return cfg.bloodBag === true;
      return false;
    }
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'startup_scripts/ForgeEvents/handleBackstabDamage.js'), 'utf8')
      + '\nglobalThis.__handleBackstabDamage = handleBackstabDamage;',
    sandbox
  );
  return { handle: sandbox.__handleBackstabDamage, calls };
}

function damageEvent(amount) {
  let current = amount;
  return {
    getAmount: () => current,
    setAmount: value => { current = value; },
    getSource: () => ({ getType: () => 'player' })
  };
}

function player(calls) {
  return {
    isPlayer: () => true,
    position: () => ({ x: 0, y: 0, z: 0 }),
    heal: amount => {
      calls.healed++;
      calls.healedAmount = amount;
    }
  };
}

test('黑名单伤害类型不增伤、不飘字、不回血', () => {
  const { handle, calls } = harness({ bloodBag: true });
  const attacker = player(calls);
  const victim = {};

  for (const damageType of ['arrow', 'magic', 'explosion.player', 'irons_artifice.bullet']) {
    const event = damageEvent(10);
    handle(event, attacker, victim, { damageType, source: event.getSource() });
    assert.equal(event.getAmount(), 10, damageType);
  }
  assert.equal(calls.marked, 0);
  assert.equal(calls.healed, 0);
});

test('带命名空间的注册表 ID 也能命中黑名单', () => {
  const { handle, calls } = harness();
  const attacker = player(calls);

  for (const damageType of ['minecraft:arrow', 'cataclysm:lightning', 'irons_artifice:bullet']) {
    const event = damageEvent(10);
    handle(event, attacker, {}, { damageType, source: event.getSource() });
    assert.equal(event.getAmount(), 10, damageType);
  }

  assert.equal(calls.marked, 0);
});

test('白名单外的近战伤害仍按原逻辑触发背刺与泣血之刃', () => {
  const { handle, calls } = harness({ bloodBag: true });
  const attacker = player(calls);
  const victim = {};
  const event = damageEvent(10);

  handle(event, attacker, victim, { damageType: 'player', source: event.getSource() });

  assert.equal(event.getAmount(), 12);
  assert.equal(calls.marked, 1);
  assert.equal(calls.healed, 1);
  assert.equal(calls.healedAmount, 6);
});

test('未知伤害类型和缺失伤害类型保持可触发，避免误伤模组近战', () => {
  const { handle, calls } = harness();
  const attacker = player(calls);

  const unknown = damageEvent(10);
  handle(unknown, attacker, {}, { damageType: 'some_mod.melee_slash', source: unknown.getSource() });
  assert.equal(unknown.getAmount(), 12);

  const missing = damageEvent(10);
  handle(missing, attacker, {}, { damageType: null, source: missing.getSource() });
  assert.equal(missing.getAmount(), 12);
});

test('未佩戴暗杀短刀时不触发背刺，也不触发抽血袋回血', () => {
  const { handle, calls } = harness({ dagger: false, bloodBag: true });
  const attacker = player(calls);
  const event = damageEvent(10);

  handle(event, attacker, {}, { damageType: 'player', source: event.getSource() });

  assert.equal(event.getAmount(), 10);
  assert.equal(calls.marked, 0);
  assert.equal(calls.healed, 0);
});

test('佩戴暗杀短刀后正常触发背刺', () => {
  const { handle, calls } = harness({ dagger: true });
  const attacker = player(calls);
  const event = damageEvent(10);

  handle(event, attacker, {}, { damageType: 'player', source: event.getSource() });

  assert.equal(event.getAmount(), 12);
  assert.equal(calls.marked, 1);
});
