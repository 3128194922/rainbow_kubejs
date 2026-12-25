const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manager = fs.readFileSync(
  path.join(root, '..', '..', '..', 'MyMods', 'BackroomRoguelike', 'src', 'main', 'java',
    'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRunManager.java'),
  'utf8'
);
const recovery = fs.readFileSync(
  path.join(root, '..', '..', '..', 'MyMods', 'BackroomRoguelike', 'src', 'main', 'java',
    'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRecoveryData.java'),
  'utf8'
);
const photo = fs.readFileSync(
  path.join(root, '..', '..', '..', 'MyMods', 'BackroomRoguelike', 'src', 'main', 'java',
    'com', 'servermod', 'backroomroguelike', 'item', 'MemoryPhotoItem.java'),
  'utf8'
);

test('回忆照片快照在后室死亡与非撤离离开时生成，先快照再清空且显式处理 keepInventory', () => {
  assert.match(manager, /GameRules\.RULE_KEEPINVENTORY/);
  assert.match(manager, /return reason == FailureReason\.DEATH \|\| reason == FailureReason\.UNAUTHORIZED_EXIT;/);
  assert.doesNotMatch(manager, /reason == FailureReason\.TIMEOUT/);
  const captureCall = manager.indexOf('if (shouldCaptureRecovery(reason, keepInventory)) captureRecovery(player);');
  const clearCall = manager.indexOf('clearCarriedItems(player);', captureCall);
  assert.ok(captureCall >= 0);
  assert.ok(clearCall > captureCall);
});

test('空快照也覆盖旧记录，回忆照片自身不会进入快照', () => {
  assert.doesNotMatch(recovery, /if \(items\.isEmpty\(\)\) return;/);
  assert.doesNotMatch(recovery, /if \(copies\.isEmpty\(\)\) return;/);
  assert.match(recovery, /snapshots\.put\(player, copies\);/);
  assert.match(recovery, /data\.snapshots\.put\(player, items\);/);
  assert.match(manager, /item != ModItems\.MEMORY_PHOTO\.get\(\)/);
});

test('回忆照片文案说明死亡或非撤离离开都可找回', () => {
  assert.match(photo, /非撤离离开/);
});
