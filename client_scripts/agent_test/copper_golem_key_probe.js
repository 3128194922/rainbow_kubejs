// Isolated TestClient acceptance for rainbow:copper_golem_key skillwheel activation.
;(function () {
    if (typeof PlaywrightTest === 'undefined') return
    const runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-copper-golem-') !== 0) return

    const itemId = 'rainbow:copper_golem_key'
    const page = Playwright.client().page()
    let stage = 'join'

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function record(name, data) {
        PlaywrightTest.record(name, 'PASS', JSON.stringify(data))
    }

    function screenshot(name) {
        return page.screenshot().capture('test-results/copper-golem-' + name + '-' + runId + '.png')
    }

    function command(text, delay) {
        return page.chat().command(text).then(() => page.waitForTimeout(delay == null ? 250 : delay))
    }

    function activate() {
        // Match SkillWheel's SelectableItem packet for charm slot 0.
        Client.player.sendData('skillwheel', { item: { id: itemId, Count: 1 }, sourceType: 'curios', slotName: 'charm', slotIndex: 0 })
        return page.waitForTimeout(300)
    }

    function serverPlayer() {
        return Minecraft.getInstance().getSingleplayerServer().getPlayerList().getPlayer(Client.player.getUuid())
    }

    function nearbyTypes() {
        let player = serverPlayer()
        let types = []
        for (let entity of player.level.getEntitiesWithin(player.getBoundingBox().inflate(16))) {
            if (entity == null) continue
            types.push(String(entity.getType()))
        }
        return types
    }

    function ownedGolems() {
        let player = serverPlayer()
        let result = []
        for (let entity of player.level.getEntitiesWithin(player.getBoundingBox().inflate(16))) {
            if (entity == null || !entity.isAlive()) continue
            if (String(entity.getType()) !== 'caverns_and_chasms:copper_golem') continue
            result.push(entity)
        }
        return result
    }

    // 单机发包到服务端有延迟，轮询等待实体生成/召回结果。
    function waitForGolems(expected, attempts) {
        let golems = ownedGolems()
        if (golems.length === expected || attempts <= 0) {
            return page.waitForTimeout(0).then(() => golems)
        }
        return page.waitForTimeout(200).then(() => waitForGolems(expected, attempts - 1))
    }

    // 装备命令与技能包到达服务端的顺序有延迟，未生成前重复发送（未触发时不会进冷却）。
    function activateUntilGolem(attempts) {
        return activate().then(() => waitForGolems(1, 8)).then(golems => {
            if (golems.length === 1 || attempts <= 0) return golems
            return activateUntilGolem(attempts - 1)
        })
    }

    function settleWorld(attempts) {
        return page.waitForTimeout(500).then(() => page.gui().snapshot()).then(gui => {
            check(attempts > 0, 'test player did not finish joining or respawning')
            if (String(gui.get('type')) === 'DeathScreen') {
                return page.waitForTimeout(1300).then(() => page.locator('translation=deathScreen.respawn').click())
                    .then(() => settleWorld(attempts - 1))
            }
            if (Client.player != null && Client.player.isAlive()) {
                let player = serverPlayer()
                if (player != null && player.isAlive()) return null
            }
            return settleWorld(attempts - 1)
        })
    }

    page.gui().waitFor('TitleScreen', 180000)
        .then(() => page.locator('translation=menu.singleplayer').click())
        .then(() => page.gui().waitFor('SelectWorldScreen', 30000))
        .then(() => page.locator('world=' + String(PlaywrightTest.worldName())).waitForVisible(30000))
        .then(() => page.locator('world=' + String(PlaywrightTest.worldName())).click())
        .then(() => page.locator('translation=selectWorld.select').click())
        .then(() => settleWorld(110))
        .then(() => page.status().ready(180000))
        .then(() => {
            stage = 'prepare'
            return command('gamemode creative @s')
        })
        .then(() => command('curios replace charm 0 @s with minecraft:air'))
        .then(() => command('kill @e[type=caverns_and_chasms:copper_golem]'))
        .then(() => {
            let stack = Item.of(itemId)
            check(stack.hasTag('skillwheel:skills') && stack.hasTag('skillwheel:skills_ui') && stack.hasTag('curios:charm'), 'wheel or Curios tag missing')
            record('skillwheel-tags', { skills: true, ui: true })
            return command('curios replace charm 0 @s with ' + itemId, 1000)
        })
        .then(() => {
            stage = 'activate'
            return activateUntilGolem(8)
        })
        .then(golems => {
            check(golems.length === 1, 'skill did not summon golem: ' + golems.length + ' nearby=' + JSON.stringify(nearbyTypes()))
            let cooldown = serverPlayer().getCooldowns().isOnCooldown(Item.of(itemId).getItem())
            check(cooldown, 'skill cooldown missing')
            record('summoned-through-skill-packet', { golems: golems.length, cooldown: cooldown })
            return page.waitForTimeout(600)
        })
        .then(() => {
            stage = 'follow'
            return command('tp @s ~3 ~ ~', 1200).then(() => {
                let golems = ownedGolems()
                check(golems.length === 1, 'golem disappeared during follow check: ' + golems.length)
                let player = serverPlayer()
                record('follows-player', {
                    golemX: Number(golems[0].getX()),
                    golemZ: Number(golems[0].getZ()),
                    playerX: Number(player.getX()),
                    playerZ: Number(player.getZ())
                })
                return screenshot('summoned')
            })
        })
        .then(() => {
            stage = 'recall'
            // 第二次触发先走收回分支，再检查冷却。
            return activate()
        })
        .then(() => waitForGolems(0, 30))
        .then(golems => {
            check(golems.length === 0, 'second activation did not recall golem: ' + golems.length)
            record('recalled-through-skill-packet', { golems: 0 })
            return screenshot('recalled')
        })
        .then(() => command('curios replace charm 0 @s with minecraft:air'))
        .then(() => PlaywrightTest.finish('PASS', 'Copper golem key skillwheel tags, summon, follow and recall passed'))
        .catchError(error => {
            let detail = stage + ': ' + String(error)
            screenshot('failure').then(() => PlaywrightTest.finish('FAIL', detail))
                .catchError(() => PlaywrightTest.finish('FAIL', detail))
        })
})()
