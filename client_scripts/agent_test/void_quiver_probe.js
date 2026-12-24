/*
 * Isolated-desktop multiplayer probe for MysticArtifacts void quiver.
 * Runs only for Playwright run ids starting with pw-voidquiver-.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const probeRunId = String(PlaywrightTest.runId())
    if (probeRunId.indexOf('pw-voidquiver-') !== 0) {
        return
    }

    let page = null
    let stage = 'startup'
    let bowSlot = -1
    let lastArrowMessage = ''
    let baselineMotion = null
    let aimYaw = 0

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + probeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-VOID-QUIVER] ' + name + ' PASS ' + String(detail || ''))
    }

    function screenshot(name) {
        return page.waitForTimeout(150).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function fail(error) {
        const detail = stage + ': ' + String(error)
        console.error('[PW-VOID-QUIVER] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('playwright-void-quiver-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function fillTextbox(translationKey, value) {
        return page.locator('translation=' + translationKey).snapshot().then(function (result) {
            const matches = result.get('matches')
            let textbox = null
            for (let index = 0; index < matches.size(); index++) {
                const node = matches.get(index)
                if (String(node.get('role')) === 'textbox') {
                    if (textbox !== null) {
                        throw new Error('Multiple textboxes matched ' + translationKey)
                    }
                    textbox = node
                }
            }
            if (textbox === null) {
                throw new Error('No textbox matched ' + translationKey)
            }
            return page.locator('widget=' + String(textbox.get('id'))).fill(value)
        })
    }

    function command(text, waitMs) {
        return page.chat().command(text).then(function () {
            return page.waitForTimeout(waitMs || 250)
        })
    }

    function readHistoryFor(needle, attempts) {
        return page.waitForTimeout(350).then(function () {
            return page.chat().history(8)
        }).then(function (history) {
            const messages = history.get('messages')
            let combined = ''
            for (let index = 0; index < messages.size(); index++) {
                combined += String(messages.get(index)) + '\n'
            }
            if (combined.indexOf(needle) >= 0 || attempts <= 1) {
                return combined
            }
            return readHistoryFor(needle, attempts - 1)
        })
    }

    function queryArrow(selector) {
        return page.chat().clear().then(function () {
            return page.chat().command('data get entity ' + selector)
        }).then(function () {
            return readHistoryFor('Motion:', 6)
        })
    }

    function parseMotion(message) {
        const match = /Motion:\s*\[\s*([-+0-9.eEdD]+),\s*([-+0-9.eEdD]+),\s*([-+0-9.eEdD]+)\s*\]/.exec(message)
        if (!match) {
            return null
        }
        const x = parseFloat(match[1])
        const y = parseFloat(match[2])
        const z = parseFloat(match[3])
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) {
            return null
        }
        return {
            x: x,
            y: y,
            z: z,
            speed: Math.sqrt(x * x + y * y + z * z),
            horizontal: Math.sqrt(x * x + z * z)
        }
    }

    function hasBoostTag(message) {
        return /VoidQuiverBoosted:\s*1b/.test(message)
    }

    function refreshBowSlot() {
        return page.inventory().snapshot().then(function (snapshot) {
            const items = snapshot.get('items')
            let arrowCount = 0
            bowSlot = -1
            for (let index = 0; index < items.size(); index++) {
                const entry = items.get(index)
                const itemId = String(entry.get('item'))
                const slot = Number(entry.get('slot'))
                const count = Number(entry.get('count'))
                if (itemId === 'minecraft:bow' && slot >= 0 && slot < 9) {
                    bowSlot = slot
                }
                if (itemId === 'minecraft:arrow') {
                    arrowCount += count
                }
            }
            return String(bowSlot) + ':' + String(arrowCount)
        })
    }

    function shootAndRead(label) {
        return page.chat().clear().then(function () {
            return command('kill @e[type=minecraft:arrow]', 250)
        }).then(function () {
            return page.inventory().selectHotbar(bowSlot)
        }).then(function () {
            return page.look().set(aimYaw, 0)
        }).then(function () {
            return page.waitForTimeout(200)
        }).then(function () {
            return page.input().hold('use', 1400)
        }).then(function () {
            return page.waitForTimeout(300)
        }).then(function () {
            return queryArrow('@e[type=minecraft:arrow,limit=1,sort=nearest]')
        }).then(function (arrowMessage) {
            lastArrowMessage = arrowMessage
            const motion = parseMotion(lastArrowMessage)
            if (motion === null) {
                throw new Error(label + ' arrow Motion missing: ' + lastArrowMessage)
            }
            record('void-quiver-' + label + '-arrow', lastArrowMessage)
        })
    }

    function verifyUnownedArrow() {
        return page.chat().clear().then(function () {
            return command('kill @e[type=minecraft:arrow]', 250)
        }).then(function () {
            return page.chat().clear()
        }).then(function () {
            return command(
                'summon minecraft:arrow 0.5 160.35 0.5 ' +
                '{Motion:[0.0d,0.0d,3.0d],Tags:["vq_unowned"],damage:2.0d}',
                250
            )
        }).then(function () {
            return queryArrow('@e[type=minecraft:arrow,tag=vq_unowned,limit=1]')
        }).then(function (message) {
            record('void-quiver-unowned-arrow', message)
            const motion = parseMotion(message)
            if (motion === null) {
                throw new Error('unowned arrow Motion missing: ' + message)
            }
            if (hasBoostTag(message)) {
                throw new Error('unowned arrow was boosted: ' + message)
            }
            if (motion.horizontal < 1.8 || motion.horizontal > 3.6) {
                throw new Error('unowned arrow speed unexpected: ' + String(motion.horizontal))
            }
        })
    }

    function verifyClientWearing() {
        let wearing = false
        try {
            var vqMinecraftClass = Java.loadClass('net.minecraft.client.Minecraft')
            var vqItemClass = Java.loadClass('com.uniye.mysticartifacts.item.impl.VoidQuiverItem')
            var vqClientPlayer = vqMinecraftClass.getInstance().player
            wearing = Boolean(vqItemClass.isWearing(vqClientPlayer))
            record('void-quiver-client-wearing', String(wearing))
        } catch (error) {
            record('void-quiver-client-wearing-error', String(error))
        }
        if (!wearing) {
            throw new Error('client Curios state does not report the equipped Void Quiver')
        }
    }

    function setCameraMode(mode) {
        try {
            var vqMcClass = Java.loadClass('net.minecraft.client.Minecraft')
            var vqCameraTypeClass = Java.loadClass('net.minecraft.client.CameraType')
            vqMcClass.getInstance().options.setCameraType(vqCameraTypeClass[mode])
        } catch (error) {
            record('void-quiver-camera-error', String(error))
        }
    }

    function aimAtRotatingField() {
        try {
            var vqMcClass = Java.loadClass('net.minecraft.client.Minecraft')
            var vqItemClass = Java.loadClass('com.uniye.mysticartifacts.item.impl.VoidQuiverItem')
            var vqMinecraft = vqMcClass.getInstance()
            aimYaw = Number(vqItemClass.fieldAimYawDegrees(vqMinecraft.player, 40.0))
            if (!isFinite(aimYaw)) {
                throw new Error('non-finite aim yaw')
            }
            record('void-quiver-aim-yaw', aimYaw.toFixed(2))
        } catch (error) {
            record('void-quiver-aim-error', String(error))
            aimYaw = 0
        }
    }

    function runScenario() {
        return command('gamerule sendCommandFeedback true', 200)
            .then(function () {
                return command('gamerule doMobSpawning false', 200)
            }).then(function () {
                return command('gamerule doDaylightCycle false', 200)
            }).then(function () {
                return command('time set day', 200)
            }).then(function () {
                return command('weather clear', 200)
            }).then(function () {
                return command('gamemode survival @s', 200)
            }).then(function () {
                return command('clear @s', 250)
            }).then(function () {
                return command('effect clear @s', 200)
            }).then(function () {
                return command('kill @e[type=minecraft:arrow]', 200)
            }).then(function () {
                return command('fill -4 158 -4 4 158 4 minecraft:glass', 300)
            }).then(function () {
                return command('tp @s 0.5 159 0.5 0 0', 400)
            }).then(function () {
                return command('curios set charm @s 1', 250)
            }).then(function () {
                return command('curios replace charm 0 @s with minecraft:air', 250)
            }).then(function () {
                return command('give @s minecraft:bow 1', 250)
            }).then(function () {
                return command('give @s minecraft:arrow 64', 700)
            }).then(function () {
                return page.inventory().waitFor('minecraft:bow', 5000)
            }).then(function () {
                return page.inventory().waitFor('minecraft:arrow', 5000)
            }).then(function () {
                return refreshBowSlot()
            }).then(function (inventorySummary) {
                if (bowSlot < 0) {
                    throw new Error('bow missing from hotbar: ' + inventorySummary)
                }
                record('void-quiver-setup', inventorySummary)
                return shootAndRead('baseline')
            }).then(function () {
                baselineMotion = parseMotion(lastArrowMessage)
                if (hasBoostTag(lastArrowMessage)) {
                    throw new Error('baseline arrow was boosted: ' + lastArrowMessage)
                }
                if (baselineMotion === null
                    || baselineMotion.horizontal < 1.8
                    || baselineMotion.horizontal > 3.4) {
                    throw new Error('baseline arrow speed unexpected: ' + lastArrowMessage)
                }
                return command(
                    'curios replace charm 0 @s with mysticartifacts:void_quiver',
                    800
                )
            }).then(function () {
                return page.waitForTimeout(1000)
            }).then(function () {
                verifyClientWearing()
                setCameraMode('THIRD_PERSON_BACK')
                return page.waitForTimeout(400)
            }).then(function () {
                return screenshot('void-quiver-fields')
            }).then(function () {
                setCameraMode('FIRST_PERSON')
                return page.waitForTimeout(300)
            }).then(function () {
                aimAtRotatingField()
                return shootAndRead('boosted')
            }).then(function () {
                const boostedMotion = parseMotion(lastArrowMessage)
                if (!hasBoostTag(lastArrowMessage)) {
                    throw new Error('boosted arrow missing VoidQuiverBoosted: ' + lastArrowMessage)
                }
                if (baselineMotion === null || boostedMotion === null) {
                    throw new Error('speed comparison Motion missing: ' + lastArrowMessage)
                }
                const ratio = boostedMotion.horizontal / baselineMotion.horizontal
                record(
                    'void-quiver-speed-ratio',
                    'baseline=' + baselineMotion.horizontal.toFixed(4) +
                    ' boosted=' + boostedMotion.horizontal.toFixed(4) +
                    ' ratio=' + ratio.toFixed(4)
                )
                if (ratio < 1.6 || ratio > 1.9) {
                    throw new Error('speed ratio outside expected 1.75x range: ' + String(ratio))
                }
                return verifyUnownedArrow()
            }).then(function () {
                return screenshot('void-quiver-complete')
            })
    }

    function enterAgentServer() {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            record('title-ready', 'TitleScreen is interactive')
            return screenshot('playwright-agent-title')
        }).then(function () {
            stage = 'open-multiplayer'
            return page.locator('translation=menu.multiplayer').click()
        }).then(function () {
            return page.waitForTimeout(800)
        }).then(function () {
            return page.gui().snapshot()
        }).then(function (gui) {
            if (String(gui.get('type')) === 'SafetyScreen') {
                stage = 'accept-multiplayer-warning'
                return page.locator('translation=gui.proceed').click()
            }
        }).then(function () {
            return page.gui().waitFor('JoinMultiplayerScreen', 30000)
        }).then(function () {
            return page.waitForTimeout(1000)
        }).then(function () {
            record('multiplayer-list-ready', 'JoinMultiplayerScreen opened through the title button')
            return screenshot('playwright-agent-server-list')
        }).then(function () {
            stage = 'open-direct-connect'
            return page.locator('translation=selectServer.direct').click()
        }).then(function () {
            record('direct-connect-ready', 'DirectJoinServerScreen opened')
        }).then(function () {
            stage = 'fill-direct-address'
            return fillTextbox('addServer.enterIp', '127.0.0.1:25565')
        }).then(function () {
            record('direct-address-filled', '127.0.0.1:25565')
        }).then(function () {
            stage = 'join-agent-server'
            return page.locator('translation=selectServer.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2000)
        }).then(function () {
            return page.status().all()
        }).then(function (status) {
            const world = status.get('world')
            record('joined-agent-server', 'dimension=' + String(world.get('dimension')) +
                ', integratedServer=' + String(world.get('integratedServer')))
            return page.screenshot().capture(screenshotPath('playwright-agent-joined'))
        }).then(function () {
            record('screenshot:playwright-agent-joined', screenshotPath('playwright-agent-joined'))
            return page.waitForTimeout(800)
        }).then(function () {
            return runScenario()
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Connected to Minecraft Server through Playwright GUI actions')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('void-quiver-probe-started', 'PASS', 'isolated void quiver probe')
            enterAgentServer().catchError(fail)
        }).catchError(fail)
    } catch (error) {
        fail(error)
    }
})()
