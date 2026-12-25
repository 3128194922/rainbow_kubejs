const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const modRoot = path.join(root, '..', '..', '..', 'MyMods', 'BackroomRoguelike');
const readMod = (...parts) => fs.readFileSync(path.join(modRoot, ...parts), 'utf8');

function readVorbisDuration(filePath) {
  const buffer = fs.readFileSync(filePath);
  let position = 0;
  let sampleRate = 0;
  let streamSerial = -1;
  let lastGranule = 0;
  let pages = 0;
  while (position + 27 <= buffer.length && buffer.toString('ascii', position, position + 4) === 'OggS') {
    const granule = Number(buffer.readBigInt64LE(position + 6));
    const serial = buffer.readUInt32LE(position + 14);
    const segmentCount = buffer[position + 26];
    let bodySize = 0;
    for (let index = 0; index < segmentCount; index++) bodySize += buffer[position + 27 + index];
    const body = position + 27 + segmentCount;
    const payload = buffer.subarray(body, body + bodySize);
    if (sampleRate === 0 && payload.length >= 16 && payload[1] === 0x76 && payload[2] === 0x6f &&
        payload[3] === 0x72 && payload[4] === 0x62 && payload[5] === 0x69 && payload[6] === 0x73) {
      sampleRate = payload.readUInt32LE(12);
      streamSerial = serial;
    }
    if (serial === streamSerial && granule > 0) lastGranule = Math.max(lastGranule, granule);
    pages++;
    position = body + bodySize;
  }
  assert.ok(sampleRate > 0 && pages > 0, 'Ogg 文件不含有效 Vorbis 音轨');
  return { sampleRate, lastGranule, pages, seconds: lastGranule / sampleRate };
}

test('撤离音乐为纯 Vorbis backroom_extraction.ogg，时长与撤离读条对齐', () => {
  const rules = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRules.java');
  const ticksMatch = rules.match(/EXTRACTION_TICKS\s*=\s*(\d+)L/);
  assert.ok(ticksMatch, '缺少 EXTRACTION_TICKS');
  const audioPath = path.join(modRoot, 'src', 'main', 'resources', 'assets', 'backroomroguelike',
    'sounds', 'music', 'backroom_extraction.ogg');
  const audio = readVorbisDuration(audioPath);
  assert.ok(audio.seconds > 127.4 && audio.seconds < 127.5, '音乐时长=' + audio.seconds);
  const extractionTicks = Number(ticksMatch[1]);
  const requiredTicks = Math.ceil(audio.seconds * 20);
  assert.equal(extractionTicks, requiredTicks, '撤离读条未向上对齐音频时长');
  assert.equal(extractionTicks, 2549);
});

test('电台方块注册并播放/停止撤离音乐，取消后重新开启会从头播放', () => {
  const sounds = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'registry', 'ModSounds.java');
  const manager = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRunManager.java');
  const soundsJson = JSON.parse(readMod('src', 'main', 'resources', 'assets', 'backroomroguelike', 'sounds.json'));
  assert.match(sounds, /music\.backroom_extraction/);
  assert.match(manager, /playExtractionMusic\(player, pos\)/);
  assert.match(manager, /ModSounds\.EXTRACTION_MUSIC\.get\(\), SoundSource\.RECORDS/);
  assert.match(manager, /ClientboundStopSoundPacket/);
  assert.match(manager, /stopExtractionMusic\(player\)/);
  assert.equal(soundsJson['music.backroom_extraction'].sounds[0].stream, true);
  assert.equal(soundsJson['music.backroom_extraction'].sounds[0].name, 'backroomroguelike:music/backroom_extraction');
});

test('撤离倒计时改为百分比显示并暴露精确经过 tick 供高潮阶段调度', () => {
  const manager = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRunManager.java');
  assert.match(manager, /getExtractionElapsedTicks/);
  assert.match(manager, /撤离倒计时：100%/);
  assert.match(manager, /撤离倒计时：\" \+ remainingPercent \+ \"%/);
  assert.doesNotMatch(manager, /remainingSeconds/);
});

test('撤离范围改为电台中心 3×3 区块、离区 10 秒宽限并显示边界粒子', () => {
  const rules = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRules.java');
  const manager = readMod('src', 'main', 'java', 'com', 'servermod', 'backroomroguelike', 'session', 'BackroomRunManager.java');
  assert.match(rules, /EXTRACTION_CHUNK_RADIUS = 1/);
  assert.match(rules, /EXTRACTION_OUTSIDE_GRACE_TICKS = 200L/);
  assert.doesNotMatch(rules, /EXTRACTION_RADIUS_SQ/);
  assert.match(manager, /isInExtractionZone/);
  assert.match(manager, /isInExtractionOuterZone/);
  assert.match(manager, /3×3 区块/);
  assert.match(manager, /离开范围：/);
  assert.match(manager, /ParticleTypes\.END_ROD/);
  assert.match(manager, /showExtractionRange/);
});

test('撤离电台加入 MutantMore unbreakable 标签，防止追猎者破坏方块路径移除', () => {
  const tagPath = path.join(root, 'data', 'mutantmore', 'tags', 'blocks', 'unbreakable.json');
  const tag = JSON.parse(fs.readFileSync(tagPath, 'utf8'));
  assert.equal(tag.replace, false);
  assert.ok(tag.values.includes('backroomroguelike:extraction_point'));
});

test('撤离配置包含新音频时间轴上的副歌与终章高潮阶段', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'config', 'backroom', 'patrols.json'), 'utf8'));
  assert.equal(config.extractionPatrol.startDelayTicks, 360);
  const phases = config.extractionPatrol.phases;
  assert.ok(Array.isArray(phases) && phases.length >= 2);
  const chorus = phases.find(phase => phase.id === 'chorus_1');
  const climax = phases.find(phase => phase.id === 'final_climax');
  assert.ok(chorus && climax);
  assert.equal(chorus.climax, true);
  assert.equal(climax.climax, true);
  assert.ok(chorus.startTicks >= 790 && chorus.endTicks <= 1110);
  assert.ok(climax.startTicks >= 1970 && climax.endTicks <= 2510);
  assert.ok(climax.endTicks <= 2549);
  assert.ok(climax.squadSize > config.extractionPatrol.squadSize);
  assert.ok(climax.cooldownTicks < config.extractionPatrol.cooldownTicks);
});

test('撤离音乐通过 MutantMore 覆盖标签压制追猎者战斗音乐', () => {
  const tagPath = path.join(root, 'data', 'mutantmore', 'tags', 'sound_event', 'overrides_battle_music.json');
  const tag = JSON.parse(fs.readFileSync(tagPath, 'utf8'));
  assert.equal(tag.replace, false);
  assert.ok(tag.values.includes('backroomroguelike:music.backroom_extraction'));
  const soundsJson = JSON.parse(readMod('src', 'main', 'resources', 'assets', 'backroomroguelike', 'sounds.json'));
  assert.ok(Object.prototype.hasOwnProperty.call(soundsJson, 'music.backroom_extraction'));
});
