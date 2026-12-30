// Isolated TestClient acceptance for the Curios skill packet and lethal damage.
;(function () {
    if (typeof PlaywrightTest === 'undefined') return
    const runId = String(PlaywrightTest.runId())
    if (runId.indexOf('pwsp-last-light-') !== 0) return

    const itemId = 'rainbow:last_light_charm'
    const guardEffectId = 'effect.rainbow.last_light_guard'
    const damage = 'damage @s 10000 minecraft:generic'
    const page = Playwright.client().page()
    let stage = 'join'
    let protectedHit = null

    function check(condition, message) {
        if (!condition) throw new Error(message)
    }

    function record(name, data) {
        PlaywrightTest.record(name, 'PASS', JSON.stringify(data))
    }

    function screenshot(name) {
        return page.screenshot().capture('test-results/last-light-' + name + '-' + runId + '.png')
    }

    function command(text, delay) {
        return page.chat().command(text).then(() => page.waitForTimeout(delay == null ? 250 : delay))
    }

    function activate() {
        // Match SkillWheel's SelectableItem packet for charm slot 0.
        Client.player.sendData('skillwheel', { item: { id: itemId, Count: 1 }, sourceType: 'curios', slotName: 'charm', slotIndex: 0 })
        return page.waitForTimeout(250)
    }

    function serverPlayer() {
        return Minecraft.getInstance().getSingleplayerServer().getPlayerList().getPlayer(Client.player.getUuid())
    }

    function state(player) {
        if (player == null) player = serverPlayer()
        let effects = {}
        for (let effect of player.getActiveEffects()) {
            effects[String(effect.getEffect().getDescriptionId())] = [Number(effect.getAmplifier()), Number(effect.getDuration())]
        }
        return {
            health: Number(player.getHealth()), alive: player.isAlive(),
            cooldown: player.getCooldowns().isOnCooldown(Item.of(itemId).getItem()), effects: effects
        }
    }

    // 保命窗口由自定义药水效果计时，返回剩余持续时间（tick），未激活时为 0。
    function guardDuration(snapshot) {
        let effect = snapshot.effects[guardEffectId]
        return effect == null ? 0 : effect[1]
    }

    function resetCooldown() {
        let server = Minecraft.getInstance().getSingleplayerServer()
        let player = serverPlayer()
        server.execute(() => player.getCooldowns().removeCooldown(Item.of(itemId).getItem()))
        return page.waitForTimeout(350)
    }

    function settleWorld(attempts) {
        return page.waitForTimeout(500).then(() => page.gui().snapshot()).then(gui => {
            check(attempts > 0, 'test player did not finish joining or respawning')
            if (String(gui.get('type')) === 'DeathScreen') {
                return page.waitForTimeout(1300).then(() => page.locator('translation=deathScreen.respawn').click())
                    .then(() => settleWorld(attempts - 1))
            }
            // LocalPlayer can exist before the death screen opens on a previously saved death.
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
            let recipes = Minecraft.getInstance().getSingleplayerServer().getRecipeManager()
            check(recipes.byKey(new ResourceLocation(itemId)).isPresent(), 'survival recipe missing')
            record('survival-recipe-loaded', itemId)
            return command('gamemode creative @s')
        })
        .then(() => command('execute in minecraft:overworld run tp @s 12 -59 12'))
        .then(() => command('setblock 12 -60 12 minecraft:stone'))
        .then(() => command('time set noon'))
        .then(() => command('gamerule keepInventory true'))
        .then(() => command('clear @s minecraft:totem_of_undying'))
        .then(() => command('curios replace charm 0 @s with minecraft:air'))
        .then(activate)
        .then(() => {
            stage = 'equip'
            let inactive = state()
            check(guardDuration(inactive) === 0 && !inactive.cooldown, 'unequipped activation must be rejected: ' + JSON.stringify(inactive))
            record('unequipped-packet-rejected', inactive)
            return command('curios replace charm 0 @s with ' + itemId)
        })
        .then(() => command('gamemode survival @s'))
        .then(() => command('effect clear @s'))
        .then(() => command('effect give @s minecraft:weakness 30 0'))
        .then(() => {
            let stack = Item.of(itemId)
            check(stack.hasTag('skillwheel:skills') && stack.hasTag('skillwheel:skills_ui') && stack.hasTag('curios:charm'), 'wheel or Curios tag missing')
            check(String(stack.getHoverName().getString()) === '余命图腾', 'themed item name missing')
            stage = 'activate'
            return activate()
        })
        .then(() => {
            let armed = state()
            let remaining = guardDuration(armed)
            check(remaining > 0 && remaining <= 60 && armed.cooldown, 'skill did not arm: ' + JSON.stringify(armed))
            record('armed-through-skill-packet', armed)
            return activate().then(() => {
                // 药水效果时长逐 tick 递减，重复激活不得把它重置回 60 tick。
                let after = guardDuration(state())
                check(after > 0 && after <= remaining, 'cooldown allowed the window to extend')
                record('cooldown-blocked-repeat', state())
            })
        })
        .then(() => {
            stage = 'protected-hit'
            let server = Minecraft.getInstance().getSingleplayerServer()
            let player = serverPlayer()
            // Read 1 HP immediately after damage; a later tick may already heal the player.
            server.execute(() => {
                server.getCommands().performPrefixedCommand(player.createCommandSourceStack(), damage)
                protectedHit = state(player)
            })
            return page.waitForTimeout(400)
        })
        .then(() => screenshot('totem-animation'))
        .then(() => {
            let saved = protectedHit
            check(saved != null && saved.alive && saved.health === 1 && guardDuration(saved) === 0, 'lethal hit was not handled: ' + JSON.stringify(saved))
            check(saved.effects['effect.minecraft.weakness'] == null, 'weakness was not removed')
            for (let [name, amplifier, duration] of [['regeneration', 1, 900], ['absorption', 1, 100], ['fire_resistance', 0, 800]]) {
                let effect = saved.effects['effect.minecraft.' + name]
                check(effect != null && effect[0] === amplifier && effect[1] === duration, 'unexpected ' + name + ': ' + JSON.stringify(saved))
            }
            record('totem-effects-and-single-use', saved)
            stage = 'expiry'
            return resetCooldown()
        })
        .then(() => command('effect clear @s'))
        .then(activate)
        .then(() => {
            let armed = state()
            check(guardDuration(armed) > 0 && armed.cooldown, 'second activation failed: ' + JSON.stringify(armed))
            return page.waitForTimeout(4200)
        })
        .then(() => {
            let expired = state()
            check(guardDuration(expired) === 0, 'server ticks did not pass expiry: ' + JSON.stringify(expired))
            return command(damage, 550).then(() => {
                let dead = state()
                check(!dead.alive && dead.health === 0 && guardDuration(dead) === 0, 'expired protection saved player: ' + JSON.stringify(dead))
                record('expiry-allows-death', { expired: expired, dead: dead })
            })
        })
        .then(() => screenshot('expired'))
        .then(() => page.waitForTimeout(1500))
        .then(() => page.locator('translation=deathScreen.respawn').click())
        .then(() => page.waitForTimeout(600))
        .then(() => {
            stage = 'bypass-invulnerability'
            return command('curios replace charm 0 @s with ' + itemId)
        })
        .then(resetCooldown)
        .then(activate)
        .then(() => {
            check(guardDuration(state()) > 0, 'bypass trial could not arm')
            return command('damage @s 10000 minecraft:out_of_world', 550)
        })
        .then(() => {
            let dead = state()
            check(!dead.alive && guardDuration(dead) === 0, 'void damage was protected: ' + JSON.stringify(dead))
            record('void-bypasses-active-protection', dead)
            return settleWorld(16)
        })
        .then(() => PlaywrightTest.finish('PASS', 'Curios activation, totem effects, cooldown, expiry and void bypass passed'))
        .catchError(error => {
            let detail = stage + ': ' + String(error)
            screenshot('failure').then(() => PlaywrightTest.finish('FAIL', detail))
                .catchError(() => PlaywrightTest.finish('FAIL', detail))
        })
})()
