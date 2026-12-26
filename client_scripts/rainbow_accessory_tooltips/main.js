// priority: 950
// 统一饰品提示：默认显示核心效果、使用方式、冷却和当前状态；按住 SHIFT 显示完整规则。

(function () {
    const SLOT_LABELS = {
        charm: '护符栏',
        head: '头部栏',
        back: '背部栏',
        belt: '腰带栏',
        rings: '戒指栏',
        feet: '足部栏',
        hands: '手部栏',
        body: '身体栏',
        necklace: '项链栏'
    }

    const DEFAULT_CHARM_IDS = [
        'rainbow:abyss_compass', 'rainbow:amber_bee', 'rainbow:ancient_skull', 'rainbow:ancientaegis',
        'rainbow:angler_medal', 'rainbow:arcane_codex', 'rainbow:arcane_prism', 'rainbow:armor_piercing_spike',
        'rainbow:assassination_dagger', 'rainbow:automatic_bullet_box', 'rainbow:bait_pouch', 'rainbow:beast_mask',
        'rainbow:beastmaster_collar', 'rainbow:berserk_emblem', 'rainbow:big_stomach', 'rainbow:blade_swap_pendant',
        'rainbow:bloodletting_fang',
        'rainbow:blood_collection_bag', 'rainbow:borrowed_wind', 'rainbow:breach_core', 'rainbow:ccb',
        'rainbow:chaos_core', 'rainbow:chainsaw_tooth_pendant', 'rainbow:chest_magnet_charm', 'rainbow:chronos',
        'rainbow:clawofhorus', 'rainbow:cloud_boots', 'rainbow:combo_charm', 'rainbow:consumable_rotation_vial_pendant',
        'rainbow:copper_golem_key', 'rainbow:cork_charm', 'rainbow:cruncher_charm', 'rainbow:cursed_bones',
        'rainbow:curse_crown', 'rainbow:dark_sun_ring', 'rainbow:dawn_ring', 'rainbow:dead_river',
        'rainbow:deep_burn_ember', 'rainbow:demon_parchment', 'rainbow:despair_insignia', 'rainbow:dice',
        'rainbow:dismas_scarf', 'rainbow:drowned_heart', 'rainbow:dusk_ring', 'rainbow:ember_echo',
        'rainbow:ember_heart', 'rainbow:empty_hand_dice', 'rainbow:ender_air', 'rainbow:ender_glove',
        'rainbow:extraterrestrial_steel_charm', 'rainbow:eye_of_satori', 'rainbow:field_guide_animal',
        'rainbow:field_guide_boss', 'rainbow:field_guide_monster', 'rainbow:field_guide_plant',
        'rainbow:fist_of_seven_wounds', 'rainbow:flesh_hunter_medal', 'rainbow:flesh_lure',
        'rainbow:forehead_guard', 'rainbow:frostbite_ring', 'rainbow:frostheart_amulet',
        'rainbow:full_auto_trigger', 'rainbow:fury_mask', 'rainbow:giants_ring', 'rainbow:glacial_lantern',
        'rainbow:gluttony_charm', 'rainbow:gold_glove', 'rainbow:golden_hook_charm', 'rainbow:gravity_core',
        'rainbow:guardian_echo', 'rainbow:gun_blade_link_badge', 'rainbow:hand_of_scratches',
        'rainbow:haste_hourglass', 'rainbow:heavy_bullet', 'rainbow:hero_charm', 'rainbow:homeward_compass',
        'rainbow:horn_of_plenty', 'rainbow:hunter_charm', 'rainbow:inertia_core', 'rainbow:infernotooth_necklace',
        'rainbow:journal_scholar', 'rainbow:kuchiyosenojutsu', 'rainbow:lava_walker_emblem',
        'rainbow:legendary_hunter_charm', 'rainbow:libra', 'rainbow:lilith_hug', 'rainbow:living_gauntlet',
        'rainbow:lpecac', 'rainbow:lucky_charm', 'rainbow:lunar_pendant', 'rainbow:mag_rail_coil',
        'rainbow:magma_pendant', 'rainbow:mini_moon', 'rainbow:mining_charm', 'rainbow:moai_charm',
        'rainbow:molten_ward', 'rainbow:necklace_of_heart', 'rainbow:ninja_tools', 'rainbow:oceantooth_necklace',
        'rainbow:odd_even_beat_hourglass', 'rainbow:overload_core', 'rainbow:pack_hunter', 'rainbow:pack_sigil',
        'rainbow:patience_charm', 'rainbow:pauldron', 'rainbow:permafrost_crown', 'rainbow:player_doll',
        'rainbow:precision_charm', 'rainbow:purified_cloth', 'rainbow:rat_king_whistle', 'rainbow:reflux_ring',
        'rainbow:release_charm', 'rainbow:relic', 'rainbow:relic_flower', 'rainbow:reload_core',
        'rainbow:retort_pendant', 'rainbow:rewind_talisman', 'rainbow:rhythm_switch_watch',
        'rainbow:ricochet_charm', 'rainbow:rift_prism', 'rainbow:rotten_heart', 'rainbow:satan_hymn',
        'rainbow:scavenger_magnet', 'rainbow:schrodinger', 'rainbow:shade_tread', 'rainbow:sharingan',
        'rainbow:sharpshooter_charm', 'rainbow:shiny_stone', 'rainbow:short_core', 'rainbow:sisyphus_stone',
        'rainbow:snowstrider_charm', 'rainbow:sonar_charm', 'rainbow:soul_diamond',
        'rainbow:soul_diamond_ctroller_detention', 'rainbow:spleen_spike', 'rainbow:spread_ring',
        'rainbow:sprite', 'rainbow:stasis_hourglass', 'rainbow:still_air_pendant', 'rainbow:stone_feather',
        'rainbow:storm_bell', 'rainbow:super_hormone', 'rainbow:swap_reload_trigger_latch',
        'rainbow:terrain_weaver', 'rainbow:the_3000_ways_to_kill', 'rainbow:the_bible',
        'rainbow:the_field_guide', 'rainbow:the_heart_sutra', 'rainbow:the_wafer', 'rainbow:thermal_ward',
        'rainbow:tidal_gills', 'rainbow:tide_heart', 'rainbow:tidewalker', 'rainbow:tool_rotation_artisan_button',
        'rainbow:trap_charm', 'rainbow:treasure_charm', 'rainbow:treasure_necklace', 'rainbow:two_handed_oath',
        'rainbow:unholy_cross', 'rainbow:viper_fang', 'rainbow:void_anchor', 'rainbow:wandering_gummy_pack',
        'rainbow:watchers_eye', 'rainbow:whistle', 'rainbow:wicked_package', 'rainbow:wind_erosion_charm',
        'rainbow:wind_eye_compass', 'rainbow:wind_pressure_charm', 'rainbow:wooden_dummy',
        'rainbow:holy_blood', 'rainbow:holy_cross',
        'windswept:dream_catcher', 'windswept:ice_lantern', 'tide:fishing_journal',
        'tide:pocket_watch', 'tide:lunar_calendar', 'tide:depth_meter', 'tide:climate_gauge',
        'tide:weather_radio', 'tide:fish_finder', 'mysticartifacts:ancestors_letter',
        'mysticartifacts:death_eye', 'mysticartifacts:survival_jade', 'mysticartifacts:sword_swarm_charm',
        'mysticartifacts:witch_pot', 'species:kinetic_core', 'oreganized:gargoyle'
    ]

    const SLOT_OVERRIDES = {
        'rainbow:witch_hunters_lens': 'head',
        'rainbow:vengeance_crown': 'head',
        'rainbow:storm_barometer': 'head',
        'rainbow:hunters_mark': 'head',
        'rainbow:ballistic_calibration_scope': 'head',
        'rainbow:sanctuary_ward': 'back',
        'rainbow:frostweave_cloak': 'back',
        'rainbow:headwind_shield': 'back',
        'rainbow:windwhisper_cloak': 'back',
        'rainbow:wind_wing': 'back',
        'rainbow:high_low_step_music_box': 'back',
        'rainbow:weapon_collector_display_case': 'back',
        'rainbow:steady_stock': 'back',
        'rainbow:ammo_recovery_box': 'back',
        'rainbow:quick_reload_belt': 'belt',
        'cataclysm:essence_of_the_storm': 'head'
    }

    const STATE_PATTERN = /^(已储存|当前|下一次触发|下次触发)|(?:^|，)(?:宝箱进度|返饵进度|潮汐值|连击|收集进度)[:：]|已就绪$|未触发$/
    const CONTROL_PATTERN = /^(主动|使用方式[:：]|使用[:：]|技能轮盘|按住.+使用)/
    const DANGER_PATTERN = /(代价|无法|不能|不会|禁止|射速降低|伤害降低|装填速度降低|移动速度降低|攻击速度降低)/
    const RULE_PATTERN = /^(冷却|触发后|内置冷却|持续|效果持续|仅|只能|需要|最多|至少|若|限制)/
    const KEY_RULE_PATTERN = /(冷却|触发后|最多|持续|无法|不能|需要|仅)/
    const TRIGGER_PATTERN = /(攻击时|受击时|命中时|击杀时|成功后|切到|切换到|低于|高于|进入|着火|受到.+时|命中|击杀生物|钓到.+时|使用后)/

    const buckets = {}

    function contains(list, value) {
        return list.indexOf(value) !== -1
    }

    function resolveSlot(itemId) {
        if (SLOT_OVERRIDES[itemId] != null) return SLOT_OVERRIDES[itemId]
        if (contains(DEFAULT_CHARM_IDS, itemId)) return 'charm'
        return null
    }

    function resolveFilter(filter) {
        if (typeof filter === 'string') {
            let slot = resolveSlot(filter)
            if (slot == null) return null
            return { key: filter, slot: slot }
        }
        if (!Array.isArray(filter) || filter.length === 0) return null
        let firstSlot = null
        let ids = []
        for (let i = 0; i < filter.length; i++) {
            let id = String(filter[i])
            let slot = resolveSlot(id)
            if (slot == null) return null
            if (firstSlot == null) firstSlot = slot
            ids.push(id)
        }
        return { key: ids.join('|'), slot: firstSlot }
    }

    function CaptureList(itemName) {
        // 原版列表第 0 行始终是物品名称；旧回调普遍从索引 1 开始插入。
        this.lines = [itemName == null ? '' : itemName]
    }

    CaptureList.prototype.add = function (first, second) {
        let index
        let value
        if (arguments.length === 1) {
            index = this.lines.length
            value = first
        } else {
            index = Number(first)
            value = second
            if (index < 0) index = 0
            if (index > this.lines.length) index = this.lines.length
        }
        this.lines.splice(index, 0, value)
    }

    CaptureList.prototype.remove = function (first) {
        if (typeof first === 'number') {
            let removed = this.lines.splice(first, 1)
            return removed.length > 0 ? removed[0] : null
        }
        let index = this.lines.indexOf(first)
        if (index !== -1) this.lines.splice(index, 1)
        return first
    }

    CaptureList.prototype.size = function () {
        return this.lines.length
    }

    CaptureList.prototype.get = function (index) {
        return this.lines[index]
    }

    CaptureList.prototype.clear = function () {
        this.lines.length = 0
    }

    function legacyColorRole(code) {
        if (code === '8') return 'flavor'
        if (code === '7') return 'rule'
        if (code === '6' || code === 'e') return 'control'
        if (code === 'c' || code === '4') return 'danger'
        return 'effect'
    }

    function colorValueRole(color) {
        let value = color & 0xFFFFFF
        if (value === 0x555555) return 'flavor'
        if (value === 0xAAAAAA) return 'rule'
        if (value === 0xFF5555 || value === 0xAA0000) return 'danger'
        if (value === 0xFFAA00) return 'control'
        return 'effect'
    }

    function readComponent(component) {
        if (component == null) return null
        let raw
        try {
            if (typeof component.getString === 'function') raw = String(component.getString())
            else raw = String(component)
        } catch (error) {
            raw = String(component)
        }

        let role = null
        let legacyMatch = raw.match(/§([0-9a-fk-or])/i)
        if (legacyMatch != null) role = legacyColorRole(legacyMatch[1].toLowerCase())

        if (role == null) {
            try {
                let style = component.getStyle()
                if (style != null) {
                    let color = style.getColor()
                    if (color != null) role = colorValueRole(color.getValue())
                }
            } catch (error) {}
        }

        let text = raw.replace(/§[0-9a-fk-or]/gi, '').replace(/\s+/g, ' ').trim()
        if (text.length === 0) return null
        return { text: text, tone: role == null ? 'effect' : role }
    }

    function normalizeText(text) {
        let result = text
            .replace(/^[▸•◆◇→]\s*/, '')
            .replace(/^[-*]\s+/, '')
            .replace(/^饰品[。：]\s*/, '')
            .replace(/charm\s*饰品栏|charm\s*栏位/g, '护符栏')
            .replace(/Stardew\s*小游戏/g, '钓鱼小游戏')
            .replace(/Stardew\s*/g, '钓鱼')
            .replace(/buff/gi, '效果')
            .replace(/暴击率\s*=\s*幸运值\s*\/\s*25（幸运25=100%暴击）/g,
                '每 1 点幸运使暴击率提高 4%，最高 100%')
            .replace(/概率\s*=\s*幸运值\s*\/\s*25（幸运值需≥0，25幸运=100%）/g,
                '每 1 点幸运使概率提高 4%；25 点幸运达到 100%')
            .replace(/暴击使减少的百分比×2/g, '暴击时，缩短比例翻倍')
            .replace(/骰子的嘲弄：即使摇出 0%，依旧会暴击/g,
                '特殊情况：即使随机到 0%，仍会按暴击结算')
        result = result.replace(/(\d+(?:\.\d+)?)\s*tick/gi, function (match, value) {
            let seconds = Number(value) / 20
            let formatted = seconds % 1 === 0 ? String(seconds) : String(Number(seconds.toFixed(2)))
            return formatted + ' 秒'
        })
        result = result.replace(/\s*([：；，。])\s*/g, '$1')
        result = result.replace(/\s{2,}/g, ' ').trim()
        return result
    }

    function shouldSkipLine(text) {
        return /^按\s*\[?(?:SHIFT|ALT)\]?.*(查看|详细)/i.test(text)
            || /^装备时生效$/.test(text)
            || /^饰品\s*[·・]\s*/.test(text)
            || /^类型[:：]/.test(text)
            || /^装备位置[:：]/.test(text)
            || /必须装备在.*栏后生效/.test(text)
    }

    function classifyRole(record) {
        let text = record.text
        if (STATE_PATTERN.test(text)) return 'state'
        if (record.tone === 'flavor') return 'flavor'
        if (CONTROL_PATTERN.test(text) || text.indexOf('技能轮盘') !== -1) return 'control'
        if (DANGER_PATTERN.test(text)) return 'danger'
        if (record.tone === 'rule') return 'rule'
        if (RULE_PATTERN.test(text)) return 'rule'
        return 'effect'
    }

    function mergeBrokenLines(lines) {
        let merged = []
        for (let i = 0; i < lines.length; i++) {
            let current = lines[i]
            if (i + 1 < lines.length) {
                let next = lines[i + 1]
                let currentText = current.text
                let canMergeCondition = /[时后]$/.test(currentText)
                    && next.role !== 'flavor'
                    && next.role !== 'state'
                let canMergeAfterWear = /^佩戴后/.test(currentText)
                    && !/[。；！？]$/.test(currentText)
                    && next.role !== 'flavor'
                    && next.role !== 'state'
                let canMergeContinuation = /^(处于|并|且|或|然后|再|同时|其中|使其|对其)/.test(next.text)
                if (canMergeCondition) {
                    current.text = currentText + '，' + next.text
                    i++
                } else if (canMergeAfterWear) {
                    current.text = currentText + next.text
                    i++
                } else if (canMergeContinuation) {
                    current.text = currentText + next.text
                    i++
                }
            }
            merged.push(current)
        }
        return merged
    }

    function captureLines(bucket, item, advanced, shift, alt) {
        let list = new CaptureList('')
        let failed = false
        for (let i = 0; i < bucket.entries.length; i++) {
            let entry = bucket.entries[i]
            entry.wrapper.shift = shift
            entry.wrapper.alt = alt
            try {
                entry.callback(item, advanced, list)
            } catch (error) {
                failed = true
                console.log('[饰品提示] 读取旧格式失败: ' + error)
            }
        }
        let result = []
        for (let i = 1; i < list.lines.length; i++) {
            let record = readComponent(list.lines[i])
            if (record == null) continue
            let text = normalizeText(record.text)
            if (text.length === 0 || shouldSkipLine(text)) continue
            record.text = text
            record.role = classifyRole(record)
            result.push(record)
        }
        result = mergeBrokenLines(result)
        return { lines: result, failed: failed }
    }

    function appendUnique(target, seen, lines) {
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i]
            if (seen[line.text] === true) continue
            seen[line.text] = true
            line.order = target.length
            target.push(line)
        }
    }

    function inferKind(lines) {
        for (let i = 0; i < lines.length; i++) {
            let text = lines[i].text
            if (CONTROL_PATTERN.test(text) || text.indexOf('技能轮盘') !== -1) return '主动'
        }
        for (let i = 0; i < lines.length; i++) {
            if (TRIGGER_PATTERN.test(lines[i].text)) return '触发'
        }
        return '被动'
    }

    function cleanSummary(text, kind) {
        let result = text
        if (kind === '主动') result = result.replace(/^主动(?:技能)?\s*[:：]?\s*/, '')
        return result
    }

    function findSummary(lines, preferred) {
        let pool = preferred.length > 0 ? preferred : lines
        let roles = ['effect', 'control', 'rule', 'danger', 'state']
        for (let r = 0; r < roles.length; r++) {
            for (let i = 0; i < pool.length; i++) {
                if (pool[i].role === roles[r]) return pool[i]
            }
        }
        return lines.length > 0 ? lines[0] : null
    }

    function buildCard(lines, preferred) {
        let kind = inferKind(lines)
        let summary = findSummary(lines, preferred)
        if (summary == null) return null
        summary.summaryText = cleanSummary(summary.text, kind)

        let selected = [summary]
        let selectedIndexes = {}
        selectedIndexes[summary.text] = true

        function addLine(line, limit) {
            if (line == null || selectedIndexes[line.text] === true) return
            if (selected.length >= limit) return
            selectedIndexes[line.text] = true
            selected.push(line)
        }

        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'control') addLine(lines[i], 3)
        }
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'rule' && KEY_RULE_PATTERN.test(lines[i].text)) addLine(lines[i], 3)
        }
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'effect') addLine(lines[i], 3)
        }
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'rule' || lines[i].role === 'danger') addLine(lines[i], 3)
        }
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'state') addLine(lines[i], 4)
        }

        let hidden = false
        for (let i = 0; i < lines.length; i++) {
            if (selectedIndexes[lines[i].text] !== true) {
                if (lines[i].role !== 'flavor') {
                    hidden = true
                    break
                }
            }
        }

        let ordered = [summary]
        let remaining = []
        for (let i = 1; i < selected.length; i++) remaining.push(selected[i])
        remaining.sort(function (left, right) {
            return left.order - right.order
        })
        for (let i = 0; i < remaining.length; i++) ordered.push(remaining[i])

        return {
            kind: kind,
            summary: summary,
            lines: lines,
            selected: ordered,
            hidden: hidden
        }
    }

    function displayWidth(value) {
        let width = 0
        for (let i = 0; i < value.length; i++) width += value.charCodeAt(i) > 255 ? 2 : 1
        return width
    }

    function wrapText(text, maxWidth) {
        if (displayWidth(text) <= maxWidth) return [text]
        let result = []
        let remaining = text
        let punctuation = ['，', '。', '；', '：', '、', ' ', '）', ')']
        while (displayWidth(remaining) > maxWidth) {
            let width = 0
            let split = -1
            let lastBreak = -1
            for (let i = 0; i < remaining.length; i++) {
                width += remaining.charCodeAt(i) > 255 ? 2 : 1
                if (width > maxWidth) break
                split = i + 1
                if (contains(punctuation, remaining.charAt(i))) lastBreak = i + 1
            }
            if (split <= 0) split = 1
            if (lastBreak >= Math.floor(split * 0.6)) split = lastBreak
            result.push(remaining.substring(0, split).trim())
            remaining = remaining.substring(split).trim()
        }
        if (remaining.length > 0) result.push(remaining)
        return result
    }

    function textForTone(tone, value) {
        if (tone === 'control') return Text.gold(value)
        if (tone === 'danger') return Text.red(value)
        if (tone === 'rule') return Text.gray(value)
        if (tone === 'state') return Text.aqua(value)
        if (tone === 'flavor') return Text.darkGray(value)
        return Text.of(value)
    }

    function appendWrapped(output, tone, value) {
        if (tone === 'control') value = value.replace(/^主动(?:技能)?\s*[:：]\s*/, '')
        let wrapped = wrapText(value, 58)
        for (let i = 0; i < wrapped.length; i++) output.push({ tone: tone, text: wrapped[i] })
    }

    function buildDefaultOutput(card) {
        let output = []
        output.push({
            tone: 'summary',
            kind: card.kind,
            text: card.summary.summaryText
        })
        for (let i = 1; i < card.selected.length; i++) {
            let line = card.selected[i]
            appendWrapped(output, line.role, line.text)
        }
        if (card.hidden) output.push({ tone: 'rule', text: '[SHIFT] 查看完整效果与限制' })
        return output
    }

    function buildExpandedOutput(card) {
        let output = []
        output.push({ tone: 'summary', kind: card.kind, text: card.summary.summaryText })

        let effects = []
        let controls = []
        let rules = []
        let states = []
        let flavors = []
        for (let i = 0; i < card.lines.length; i++) {
            let line = card.lines[i]
            if (line.text === card.summary.text) continue
            if (line.role === 'effect') effects.push(line)
            else if (line.role === 'control') controls.push(line)
            else if (line.role === 'rule' || line.role === 'danger') rules.push(line)
            else if (line.role === 'state') states.push(line)
            else if (line.role === 'flavor') flavors.push(line)
        }

        function addSection(title, lines) {
            if (lines.length === 0) return
            output.push({ tone: 'header', text: title })
            for (let i = 0; i < lines.length; i++) appendWrapped(output, lines[i].role, lines[i].text)
        }

        addSection('【效果】', effects)
        addSection('【使用】', controls)
        addSection('【限制】', rules)
        addSection('【当前状态】', states)
        addSection('【说明】', flavors)
        return output
    }

    function toComponent(line) {
        if (line.tone === 'summary') {
            return Text.gold('[' + line.kind + '] ').append(Text.of(line.text).white())
        }
        if (line.tone === 'header') return Text.gold(line.text)
        return textForTone(line.tone, line.text)
    }

    function render(bucket, rawEvent, item, advanced, target) {
        let baseCapture = captureLines(bucket, item, advanced, false)
        let fullCapture = captureLines(bucket, item, advanced, true, false)
        let altCapture = captureLines(bucket, item, advanced, true, true)
        let merged = []
        let seen = {}
        appendUnique(merged, seen, baseCapture.lines)
        appendUnique(merged, seen, fullCapture.lines)
        appendUnique(merged, seen, altCapture.lines)

        if (merged.length === 0) {
            if (baseCapture.failed || fullCapture.failed) {
                for (let i = 0; i < bucket.entries.length; i++) {
                    let entry = bucket.entries[i]
                    entry.wrapper.shift = rawEvent.shift
                    entry.wrapper.alt = rawEvent.alt
                    try {
                        entry.callback(item, advanced, target)
                    } catch (error) {
                        console.log('[饰品提示] 回退旧格式失败: ' + error)
                    }
                }
            }
            return
        }

        let card = buildCard(merged, baseCapture.lines)
        if (card == null) return
        let output = rawEvent.shift
            ? buildExpandedOutput(card)
            : buildDefaultOutput(card)

        for (let i = 0; i < output.length; i++) {
            target.add(1 + i, toComponent(output[i]))
        }
    }

    function wrapLegacyEvent(rawEvent) {
        let wrapper = {
            shift: rawEvent.shift,
            alt: rawEvent.alt,
            addAdvanced: function (filter, callback) {
                let resolved = resolveFilter(filter)
                if (resolved == null) {
                    rawEvent.addAdvanced(filter, callback)
                    return
                }

                let bucket = buckets[resolved.key]
                if (bucket == null) {
                    bucket = {
                        key: resolved.key,
                        slot: resolved.slot,
                        entries: [],
                        registered: false
                    }
                    buckets[resolved.key] = bucket
                }
                bucket.entries.push({ callback: callback, wrapper: wrapper })

                if (bucket.registered) return
                bucket.registered = true
                rawEvent.addAdvanced(filter, function (item, advanced, text) {
                    try {
                        render(bucket, rawEvent, item, advanced, text)
                    } catch (error) {
                        console.log('[饰品提示] 渲染失败: ' + error)
                    }
                })
            },
            add: function (filter, callback) {
                rawEvent.add(filter, callback)
            }
        }
        return wrapper
    }

    global.RainbowAccessoryTooltip = {
        wrapLegacyEvent: wrapLegacyEvent,
        resolveSlot: resolveSlot,
        slotLabel: function (slot) {
            return SLOT_LABELS[slot] == null ? slot : SLOT_LABELS[slot]
        }
    }
})()
