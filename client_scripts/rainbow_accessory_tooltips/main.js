// priority: 950
// 统一饰品提示：自制饰品常显核心效果、代价和当前状态，按住 SHIFT 展开长说明。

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
        'rainbow:bloodletting_fang', 'rainbow:lyre', 'rainbow:fast_quiver', 'rainbow:slime_rod', 'rainbow:ice_tea',
        'rainbow:frozen_heart', 'rainbow:gritty_heart', 'rainbow:gunk_heart',
        'rainbow:blood_collection_bag', 'rainbow:blood_demon_heart', 'rainbow:borrowed_wind', 'rainbow:breach_core', 'rainbow:ccb',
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
        'rainbow:last_light_charm', 'rainbow:legendary_hunter_charm', 'rainbow:libra', 'rainbow:lilith_hug', 'rainbow:living_gauntlet',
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
        'rainbow:watchers_eye', 'rainbow:whistle', 'rainbow:wicked_package', 'rainbow:wine_gourd', 'rainbow:wind_erosion_charm',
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
    const DANGER_PATTERN = /(代价|射速降低|伤害降低|装填速度降低|移动速度降低|攻击速度降低)/
    const RULE_PATTERN = /^(冷却|触发后|内置冷却|持续|效果持续|仅|只能|需要|最多|至少|若|限制)/
    const TRIGGER_PATTERN = /(攻击.{0,6}时|受击时|命中时|击杀时|成功后|切到|切换到|低于|高于|进入|着火|受到.+时|命中|击杀生物|钓到.+时|使用后)/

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
            if (bucket.modern) {
                text = text.replace(/^佩戴于\s*(?:护符栏|背部)[，：]?/, '')
                    .replace(/(\d)\s*(秒|格|点|层|次|级|分钟|颗心|个游戏日)/g, '$1 $2')
                    .replace(/(\d)s\b/g, '$1 秒').replace(/:\s*/g, '：')
            }
            if (text.length === 0 || shouldSkipLine(text)) continue
            record.text = text
            record.role = classifyRole(record)
            if (bucket.modern && /^(下次音调|耐久|灵魂|能量|已暂存经验|已记录鱼种|任务进度|目标食物|状态|距下次换食|基因)：|^(即将换食|还未开启进食任务)$/.test(text)) record.role = 'state'
            result.push(record)
        }
        if (!bucket.modern) result = mergeBrokenLines(result)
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

    function buildCard(lines) {
        let descriptions = []
        let states = []
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role === 'state') states.push(lines[i])
            else descriptions.push(lines[i])
        }
        if (descriptions.length === 0 && states.length === 0) return null
        return {
            kind: inferKind(lines),
            descriptions: descriptions,
            states: states,
            collapsed: descriptions.length > 3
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
            // 数值和紧随的单位一同移到下一行。
            let unit = remaining.substring(0, split).match(/[+×-]?\d+(?:\.\d+)?\s*$/)
            if (unit != null && unit.index > 0 && /^[%秒格点次层级发个件]/.test(remaining.substring(split))) split = unit.index
            result.push(remaining.substring(0, split).trim())
            remaining = remaining.substring(split).trim()
        }
        if (remaining.length > 0) result.push(remaining)
        return result
    }

    function textForTone(tone, value) {
        if (tone === 'label' || tone === 'control') return Text.gold(value)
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

    function descriptionText(line) {
        let text = line.text
        if (line.role === 'rule' && text.indexOf('[限制]') !== 0) text = '[限制] ' + text
        if (line.role === 'danger' && text.indexOf('[代价]') !== 0) text = '[代价] ' + text
        return text
    }

    function appendFullCard(output, card) {
        output.push({ tone: 'label', text: '[' + card.kind + ']' })
        for (let i = 0; i < card.descriptions.length; i++) {
            let line = card.descriptions[i]
            appendWrapped(output, line.role, descriptionText(line))
        }
        if (card.states.length > 0) {
            output.push({ tone: 'blank', text: '' })
            for (let i = 0; i < card.states.length; i++) {
                let state = card.states[i].text.replace(/^当前状态\s*[:：]\s*/, '')
                appendWrapped(output, 'state', '[当前状态] ' + state)
            }
        }
    }

    function buildDefaultOutput(card) {
        let output = []
        if (card.collapsed) {
            output.push({ tone: 'rule', text: '按[SHIFT]查看详细' })
            return output
        }
        appendFullCard(output, card)
        return output
    }

    function buildExpandedOutput(card) {
        let output = []
        appendFullCard(output, card)
        return output
    }

    // Rainbow 自制饰品按文字标记排版。旧配色只用作兼容，灰色并不一定代表限制。
    function rainbowKind(lines) {
        // 旧文案回退只看效果，动态读数、背景和数值阈值不决定类型。
        let text = ''
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].role !== 'state' && lines[i].role !== 'flavor') text += lines[i].text + ' '
        }
        if (/主动|技能轮盘|右键|潜行使用/.test(text)) return '主动'
        if (/攻击.{0,6}时|命中|击杀|闪避成功|盾反|受击|暴击时|翻滚后|受到.+时|切换|切到|切槽|着火|钓到/.test(text)) return '触发'
        return '被动'
    }

    function rainbowCard(lines, expanded) {
        let normal = []
        let costs = []
        let states = []
        let flavor = []
        let kind = null
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i]
            let value = line.text
            let first = value.match(/^\[(主动|被动|触发)\]\s*/)
            if (first != null) {
                kind = first[1]
                value = value.substring(first[0].length)
                if (!value) continue
                normal.push({ tone: 'effect', text: value })
            } else if (/^\[当前状态\]/.test(value) || line.role === 'state') {
                states.push({ tone: 'state', text: value.replace(/^\[当前状态\]\s*|^当前状态：/, '') })
            } else if (/^\[代价\]/.test(value) || line.role === 'danger' || /无法正常卸下/.test(value)) {
                costs.push({ tone: 'danger', text: value.replace(/^\[代价\]\s*/, '') })
            } else if (/^\[冷却\]|^(?:触发后|内置)?冷却\s*\d/.test(value)) {
                normal.push({ tone: 'cooldown', text: value.replace(/^(?:\[冷却\]|(?:触发后|内置)?冷却)\s*/, '') })
            } else if (/^\[限制\]|互斥$|^仅对|^只能/.test(value)) {
                normal.push({ tone: 'limit', text: value.replace(/^\[限制\]\s*/, '') })
            } else if (/^\[背景\]|^美术资源：/.test(value) || line.role === 'flavor') {
                flavor.push({ tone: 'flavor', text: value.replace(/^\[背景\]\s*/, '') })
            } else {
                normal.push({ tone: 'effect', text: value.replace(/^主动(?:技能)?[：]?\s*/, '') })
            }
        }
        // 折叠只隐藏补充说明。第一条完整效果、全部风险和实时读数始终可见。
        let rows = normal.slice(0, 1).concat(costs)
        let fold = !expanded && normal.length + costs.length + flavor.length > 3
            && (normal.length > 1 || flavor.length > 0)
        if (!fold) rows = rows.concat(normal.slice(1))
        let output = []
        let labels = { danger: '[代价] ', limit: '[限制] ', cooldown: '[冷却] ' }
        for (let i = 0; i < rows.length; i++) {
            let row = rows[i]
            let label = labels[row.tone] || '• '
            if (i === 0 && row.tone === 'effect') label = '[' + (kind || rainbowKind(lines)) + '] '
            let parts = wrapText(row.text, 58 - displayWidth(label))
            for (let j = 0; j < parts.length; j++) {
                output.push({ tone: row.tone, prefix: j === 0 ? label : '  ', text: parts[j] })
            }
        }
        if (states.length > 0) {
            if (output.length > 0) output.push({ tone: 'blank', text: '' })
            for (let i = 0; i < states.length; i++) {
                appendWrapped(output, 'state', (i === 0 ? '[当前状态] ' : '• ') + states[i].text)
            }
        }
        if (fold) output.push({ tone: 'rule', text: '按[SHIFT]查看详细' })
        else for (let i = 0; i < flavor.length; i++) appendWrapped(output, 'flavor', flavor[i].text)
        return output
    }

    // 白色主句内只强调带符号的加成、倍率和有单位的数值。代价整行保留红色。
    function rainbowComponent(line) {
        if (line.tone === 'danger') return Text.red(line.prefix + line.text)
        if (line.tone === 'limit' || line.tone === 'cooldown') return Text.gray(line.prefix + line.text)
        let result = line.prefix.charAt(0) === '[' ? Text.gold(line.prefix) : Text.gray(line.prefix)
        let parts = line.text.split(/([+×-]\d+(?:\.\d+)?%?|\d+(?:\.\d+)?(?:%|°| (?:秒|分钟|格|点|层|级|次|发|倍|个|只|件)))/g)
        for (let i = 0; i < parts.length; i++) {
            if (parts[i]) result.append(i % 2 === 1 ? Text.aqua(parts[i]) : Text.of(parts[i]).white())
        }
        return result
    }

    function toComponent(line) {
        if (line.prefix != null) return rainbowComponent(line)
        if (line.tone === 'blank') return Text.of('')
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

        let output
        if (bucket.modern) {
            output = rainbowCard(merged, rawEvent.shift)
        } else {
            // 第三方附加说明沿用原有布局。
            let card = buildCard(merged)
            if (card == null) return
            output = rawEvent.shift ? buildExpandedOutput(card) : buildDefaultOutput(card)
        }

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
                        // 旧名单也包含兼容用道具，只有自制饰品采用新排版。
                        modern: resolved.key.indexOf('rainbow:') === 0 &&
                            !contains(['rainbow:amber_bee', 'rainbow:purified_cloth', 'rainbow:soul_diamond_ctroller_detention'], resolved.key),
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
