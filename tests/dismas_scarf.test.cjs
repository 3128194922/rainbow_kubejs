// 执行强盗围巾脚本，验证被动闪避（ApothicDodgeEvent）反击 6 点自定义伤害及边界情况。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'startup_scripts', 'rainbow', 'dismas_scarf', 'main.js');

function loadScript() {
  const listeners = {};
  const commands = [];
  const context = {
    console,
    ForgeEvents: {
      onEvent(name, callback) {
        listeners[name] = callback;
      },
    },
    buildCurioIndex(player) {
      return player.curioIndex || {};
    },
    Registries: { DAMAGE_TYPE: 'damage_type' },
    ResourceKey: {
      create(registry, location) {
        return { registry, location: String(location) };
      },
    },
    ResourceLocation: class ResourceLocation {
      constructor(namespace, location) {
        this.namespace = namespace;
        this.location = location;
      }
      toString() {
        return this.namespace + ':' + this.location;
      }
    },
    DamageSource: class DamageSource {
      constructor(holder, directEntity, causingEntity) {
        this.holder = holder;
        this.directEntity = directEntity;
        this.causingEntity = causingEntity;
      }
    },
  };
  context.global = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context, { filename: scriptPath });
  return { listeners, commands, context };
}

function makePlayer(options = {}) {
  const commands = options.commands || [];
  return {
    id: options.id === undefined ? 1 : options.id,
    curioIndex: options.curioIndex || {},
    level: {
      isClientSide: () => false,
      getTime: () => options.now || 0,
    },
    isPlayer: () => true,
    isLiving: () => true,
    isAlive: () => true,
    getId() { return this.id; },
    getLevel() {
      return {
        registryAccess() {
          return {
            registryOrThrow() {
              return {
                getHolderOrThrow(key) {
                  return key;
                },
              };
            },
          };
        },
      };
    },
    server: {
      runCommandSilent(command) {
        commands.push(command);
      },
    },
  };
}

function makeAttacker(options = {}) {
  return {
    id: options.id === undefined ? 2 : options.id,
    living: options.living === undefined ? true : options.living,
    alive: options.alive === undefined ? true : options.alive,
    owner: options.owner || null,
    attacks: [],
    isLiving() { return this.living; },
    isAlive() { return this.alive; },
    getId() { return this.id; },
    getOwner() { return this.owner; },
    getX: () => 1,
    getY: () => 64,
    getZ: () => 0,
    getBbHeight: () => 1.8,
    attack(source, amount) {
      this.attacks.push({ source, amount });
    },
  };
}

test('被动闪避：佩戴强盗围巾时以 6 点 rainbow:dismas_scarf 伤害反击攻击者', () => {
  const { listeners, commands } = loadScript();
  const player = makePlayer({ commands, curioIndex: { 'rainbow:dismas_scarf': {} } });
  const attacker = makeAttacker();
  listeners['com.morecallback.event.ApothicDodgeEvent']({
    getTarget: () => player,
    getDamageSource: () => ({ getActual: () => attacker }),
    getAttackEntity: () => attacker,
  });
  assert.equal(attacker.attacks.length, 1);
  assert.equal(attacker.attacks[0].amount, 6);
  assert.equal(attacker.attacks[0].source.holder.location, 'rainbow:dismas_scarf');
  assert.equal(attacker.attacks[0].source.causingEntity.getId(), player.getId());
  assert.equal(commands.some(cmd => cmd.includes('/particle minecraft:sweep_attack')), true);
  assert.equal(commands.some(cmd => cmd.includes('/playsound minecraft:entity.player.attack.sweep')), true);
});

test('被动闪避：未佩戴强盗围巾时不反击', () => {
  const { listeners } = loadScript();
  const player = makePlayer({ curioIndex: {} });
  const attacker = makeAttacker();
  listeners['com.morecallback.event.ApothicDodgeEvent']({
    getTarget: () => player,
    getDamageSource: () => ({ getActual: () => attacker }),
    getAttackEntity: () => attacker,
  });
  assert.equal(attacker.attacks.length, 0);
});

test('被动闪避：投射物攻击时反击其所有者（射手）', () => {
  const { listeners } = loadScript();
  const player = makePlayer({ curioIndex: { 'rainbow:dismas_scarf': {} } });
  const shooter = makeAttacker({ id: 3 });
  const projectile = makeAttacker({ id: 4, living: false, owner: shooter });
  listeners['com.morecallback.event.ApothicDodgeEvent']({
    getTarget: () => player,
    getDamageSource: () => null,
    getAttackEntity: () => projectile,
  });
  assert.equal(projectile.attacks.length, 0);
  assert.equal(shooter.attacks.length, 1);
  assert.equal(shooter.attacks[0].amount, 6);
});

test('被动闪避：无所有者投射物与自身来源不反击', () => {
  const { listeners } = loadScript();
  const player = makePlayer({ curioIndex: { 'rainbow:dismas_scarf': {} } });
  const orphanProjectile = makeAttacker({ id: 4, living: false });
  listeners['com.morecallback.event.ApothicDodgeEvent']({
    getTarget: () => player,
    getDamageSource: () => null,
    getAttackEntity: () => orphanProjectile,
  });
  assert.equal(orphanProjectile.attacks.length, 0);

  listeners['com.morecallback.event.ApothicDodgeEvent']({
    getTarget: () => player,
    getDamageSource: () => ({ getActual: () => player }),
    getAttackEntity: () => player,
  });
  assert.equal(player.attacks === undefined, true);
});
