// 验证非武器近战无敌帧：空手/无标签补足 20 tick，带标签或非直接近战不改动。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'startup_scripts/ForgeEvents/handleWeaponIFrame.js');

function harness() {
  const ctx = vm.createContext({
    console,
    global: {},
    DamageTypeTags: { IS_PROJECTILE: 'projectile' },
    ProjectileWeaponItem: class ProjectileWeaponItem { }
  });
  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), ctx, { filename: 'handleWeaponIFrame.js' });
  return ctx;
}

function stack(hasWeaponTag, tags = []) {
  return {
    getId: () => 'test:item',
    item: null,
    isEmpty: () => false,
    hasTag: tag => (tag === 'rainbow:weapons' && hasWeaponTag) || tags.indexOf(tag) >= 0
  };
}

function makeContext(options = {}) {
  const attacker = {
    getId: () => 1,
    getMainHandItem: () => options.mainHand === undefined ? stack(false) : options.mainHand
  };
  const source = {
    immediate: options.directPlayer === false ? null : { getId: () => 1 },
    is: tag => options.projectile === true && tag === 'projectile'
  };
  return {
    attacker,
    source,
    victim: { invulnerableTime: options.invulnerableTime || 12 },
    attackerIsPlayer: options.attackerIsPlayer !== false,
    damageType: options.damageType === undefined ? 'player_attack' : options.damageType,
    isRangeDamage: false,
    isThrownDamage: false,
    isMagicDamage: false,
    isExplosionDamage: false
  };
}

test('空手近战把目标无敌帧补到 20 tick', () => {
  const ctx = harness();
  const event = {};
  const context = makeContext({ mainHand: { isEmpty: () => true } });
  ctx.handleNonWeaponMeleeIFrame(event, context);
  assert.equal(context.victim.invulnerableTime, 20);
});

test('无武器标签的杂物近战把目标无敌帧补到 20 tick', () => {
  const ctx = harness();
  const context = makeContext({ mainHand: stack(false), invulnerableTime: 12 });
  ctx.handleNonWeaponMeleeIFrame({}, context);
  assert.equal(context.victim.invulnerableTime, 20);
});

test('带 rainbow:weapons 标签的主手不改动无敌帧', () => {
  const ctx = harness();
  const context = makeContext({ mainHand: stack(true), invulnerableTime: 12 });
  ctx.handleNonWeaponMeleeIFrame({}, context);
  assert.equal(context.victim.invulnerableTime, 12);
});

test('已有更长无敌帧不被缩短', () => {
  const ctx = harness();
  const context = makeContext({ mainHand: stack(false), invulnerableTime: 30 });
  ctx.handleNonWeaponMeleeIFrame({}, context);
  assert.equal(context.victim.invulnerableTime, 30);
});

test('弹射物和非玩家攻击不触发', () => {
  const ctx = harness();
  const projectile = makeContext({ mainHand: stack(false), projectile: true });
  ctx.handleNonWeaponMeleeIFrame({}, projectile);
  assert.equal(projectile.victim.invulnerableTime, 12);

  const nonPlayer = makeContext({ mainHand: stack(false), attackerIsPlayer: false });
  ctx.handleNonWeaponMeleeIFrame({}, nonPlayer);
  assert.equal(nonPlayer.victim.invulnerableTime, 12);

  const noDirect = makeContext({ mainHand: stack(false), directPlayer: false });
  ctx.handleNonWeaponMeleeIFrame({}, noDirect);
  assert.equal(noDirect.victim.invulnerableTime, 12);
});

test('远程伤害类型不触发，即使直接实体是玩家', () => {
  const ctx = harness();
  const arrow = makeContext({ mainHand: stack(false), damageType: 'arrow' });
  ctx.handleNonWeaponMeleeIFrame({}, arrow);
  assert.equal(arrow.victim.invulnerableTime, 12);

  const gun = makeContext({ mainHand: stack(false), damageType: 'tkgun:bolt' });
  ctx.handleNonWeaponMeleeIFrame({}, gun);
  assert.equal(gun.victim.invulnerableTime, 12);
});

test('手持枪械等远程武器不触发近战惩罚', () => {
  const ctx = harness();
  const context = makeContext({
    mainHand: stack(false, ['irons_artifice:guns']),
    damageType: 'player_attack'
  });
  ctx.handleNonWeaponMeleeIFrame({}, context);
  assert.equal(context.victim.invulnerableTime, 12);
});
