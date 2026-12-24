/*
 * Backroom patrol / extraction / GatewaysJS live probe.
 * Runs only in the isolated Playwright TestClient with run id pwsp-backroom-*.
 */
(function () {
    if (typeof PlaywrightTest === 'undefined') {
        return
    }

    const backroomProbeRunId = String(PlaywrightTest.runId())
    if (backroomProbeRunId.indexOf('pwsp-backroom-') !== 0) {
        return
    }
    const backroomStateOnly = backroomProbeRunId.indexOf('-state-') >= 0
    const backroomExtractionOnly = backroomProbeRunId.indexOf('-extract-') >= 0
    const backroomLeashOnly = backroomProbeRunId.indexOf('-leash-') >= 0
    const backroomEngagedOnly = backroomProbeRunId.indexOf('-engaged-') >= 0

    let page = null
    let stage = 'startup'
    let probeError = null

    function screenshotPath(name) {
        return 'test-results/' + name + '-' + backroomProbeRunId + '.png'
    }

    function record(name, detail) {
        stage = name
        PlaywrightTest.record(name, 'PASS', String(detail || ''))
        console.info('[PW-BACKROOM] ' + name + ' PASS ' + String(detail || ''))
    }

    function assertProbe(condition, message) {
        if (!condition) throw new Error(message)
    }

    function screenshot(name) {
        return page.waitForTimeout(120).then(function () {
            return page.screenshot().capture(screenshotPath(name))
        }).then(function () {
            record('screenshot:' + name, screenshotPath(name))
        })
    }

    function ensureTestUnpaused(context) {
        let details = []
        try {
            let mc = Minecraft.getInstance()
            mc.options.pauseOnLostFocus = false
            details.push('set=' + String(mc.options.pauseOnLostFocus))
            details.push('paused=' + String(mc.isPaused()))
            if (mc.screen != null && String(mc.screen.getClass().getName()).indexOf('PauseScreen') >= 0) {
                mc.setScreen(null)
                details.push('closedPauseScreen')
            }
        } catch (error) {
            details.push('error=' + String(error))
        }
        record('test-unpaused-' + context, details.join(','))
    }

    function fail(error) {
        let detail = stage + ': ' + String(error)
        console.error('[PW-BACKROOM] FAILED ' + detail)
        if (page === null) {
            PlaywrightTest.finish('FAIL', detail)
            return
        }
        page.screenshot().capture(screenshotPath('backroom-probe-failure')).then(function () {
            PlaywrightTest.finish('FAIL', detail)
        }).catchError(function (captureError) {
            PlaywrightTest.finish('FAIL', detail + '; screenshot=' + String(captureError))
        })
    }

    function clientPlayer() {
        let player = Minecraft.getInstance().player
        if (player == null) throw new Error('client player is null')
        return player
    }

    function integratedServer() {
        let server = Minecraft.getInstance().getSingleplayerServer()
        if (server == null) throw new Error('integrated server is null')
        return server
    }

    function serverPlayer() {
        let player = integratedServer().getPlayerList().getPlayer(clientPlayer().uuid)
        if (player == null) throw new Error('server player is null')
        return player
    }

    function backroomLevel() {
        let levels = integratedServer().getAllLevels()
        for (let level of levels) {
            if (String(level.dimension) === 'backroomroguelike:backroom') return level
        }
        return null
    }

    function baseEntityRecord(entity) {
        let data = entity.persistentData
        return {
            uuid: String(entity.uuid),
            type: String(entity.getType()),
            x: Number(entity.x),
            y: Number(entity.y),
            z: Number(entity.z),
            patrolKind: data.getString('backroomPatrolKind'),
            patrolOwner: data.getString('backroomPatrolOwner'),
            hunterOwner: data.getString('rainbow_backroom_hunter_owner'),
            portalOwner: data.getString('backroomPortalOwner'),
            portalMobOwner: data.getString('backroomPortalMobOwner')
        }
    }

    function mobRecord(entity) {
        let record = baseEntityRecord(entity)
        record.target = entity.getTarget() == null ? '' : String(entity.getTarget().uuid)
        record.mainhand = String(entity.getMainHandItem().id)
        record.team = String(BackroomMineTeamApiClient.getTeamId(entity))
        record.miniboss = !!BackroomMiniBossApiClient.isMiniBoss(entity)
        record.powers = String(BackroomMiniBossApiClient.getPowers(entity))
        record.baby = !!entity.persistentData.getBoolean('backroomPatrolBaby')
        return record
    }

    function portalRecord(entity) {
        let record = baseEntityRecord(entity)
        record.gatewayWave = Number(entity.getWave())
        record.gatewayActive = !!entity.isWaveActive()
        record.gatewayEnemies = Number(entity.getActiveEnemies())
        record.gatewayTicks = Number(entity.getTicksActive())
        return record
    }

    function snapshotBackroom() {
        let level = backroomLevel()
        let owner = String(clientPlayer().uuid)
        let result = {
            owner: owner,
            normalPatrols: [],
            extractionPatrols: [],
            hunters: [],
            portals: [],
            portalMobs: [],
            looseMobs: [],
            serverState: {}
        }
        if (level == null) return result
        let run = BackroomRunDataClient.get(level).get(clientPlayer().uuid)
        let patrolState = level.persistentData.getCompound('rainbow_backroom_patrols').getCompound(owner)
        result.serverState = {
            runPresent: run != null,
            runEnteredAt: run == null ? 0 : Number(run.enteredAt()),
            runDeadlineAt: run == null ? 0 : Number(run.deadlineAt()),
            runState: run == null ? '' : String(run.state()),
            patrolRun: patrolState.getString('Run'),
            nextNormal: Number(patrolState.getLong('NextNormal')),
            attempt: Number(patrolState.getLong('Attempt')),
            creative: !!serverPlayer().isCreative(),
            spectator: !!serverPlayer().isSpectator()
        }
        for (let entity of level.entities) {
            let base = baseEntityRecord(entity)
            if (base.portalOwner === owner) {
                result.portals.push(portalRecord(entity))
                continue
            }
            if ((base.patrolOwner === owner && base.patrolKind === 'normal') ||
                (base.patrolOwner === owner && base.patrolKind === 'extraction') ||
                base.hunterOwner === owner ||
                base.portalMobOwner === owner) {
                let record = mobRecord(entity)
                if (record.patrolOwner === owner && record.patrolKind === 'normal') result.normalPatrols.push(record)
                if (record.patrolOwner === owner && record.patrolKind === 'extraction') result.extractionPatrols.push(record)
                if (record.hunterOwner === owner) result.hunters.push(record)
                if (record.portalMobOwner === owner) result.portalMobs.push(record)
            } else if ((base.type === 'minecraft:skeleton' || base.type === 'minecraft:zombie') &&
                base.patrolOwner === '' && base.hunterOwner === '' && base.portalOwner === '' &&
                base.portalMobOwner === '') {
                result.looseMobs.push(mobRecord(entity))
            }
        }
        return result
    }

    function extractionStatus() {
        let player = serverPlayer()
        return {
            extracting: !!BackroomRunManagerClient.isExtracting(player),
            attempt: Number(BackroomRunManagerClient.getExtractionAttemptId(player)),
            remainingTicks: Number(BackroomRunManagerClient.getExtractionRemainingTicks(player)),
            health: Number(player.getHealth())
        }
    }

    function assertPortalMobsInOuterChunks(snapshot, station, label) {
        let centerChunkX = Math.floor(station.getX() / 16)
        let centerChunkZ = Math.floor(station.getZ() / 16)
        assertProbe(snapshot.portalMobs.length >= 2,
            label + ' portal mob count=' + snapshot.portalMobs.length)
        for (let entity of snapshot.portalMobs) {
            let chunkX = Math.floor(entity.x / 16)
            let chunkZ = Math.floor(entity.z / 16)
            assertProbe(Math.abs(chunkX - centerChunkX) <= 1 && Math.abs(chunkZ - centerChunkZ) <= 1,
                label + ' portal mob outside 3x3 range: ' + chunkX + ',' + chunkZ +
                ' center=' + centerChunkX + ',' + centerChunkZ)
            assertProbe(chunkX !== centerChunkX || chunkZ !== centerChunkZ,
                label + ' portal mob spawned in center chunk: ' + chunkX + ',' + chunkZ)
        }
    }

    function startExtractionNearPlayer() {
        let server = integratedServer()
        let player = serverPlayer()
        let station = new BackroomBlockPosClient(
            Math.floor(Number(player.x)),
            Math.floor(Number(player.y)),
            Math.floor(Number(player.z))
        )
        let started = BackroomRunManagerClient.startExtraction(player, station)
        record('extraction-start-api', 'started=' + String(started) +
            ', station=' + station.getX() + ',' + station.getY() + ',' + station.getZ())
        assertProbe(started, 'startExtraction returned false')
        return station
    }

    function waitForDimension(expected, attempts) {
        return page.status().world().then(function (world) {
            let dimension = String(world.get('dimension'))
            if (dimension === expected) return world
            if (attempts <= 0) throw new Error('dimension=' + dimension + ', expected=' + expected)
            return page.waitForTimeout(500).then(function () {
                return waitForDimension(expected, attempts - 1)
            })
        })
    }

    function enterWorld(worldName) {
        return page.gui().waitFor('TitleScreen', 180000).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            stage = 'open-singleplayer'
            return page.locator('translation=menu.singleplayer').click()
        }).then(function () {
            return page.gui().waitFor('SelectWorldScreen', 30000)
        }).then(function () {
            stage = 'select-agent-world'
            return page.locator('world=' + worldName).waitForVisible(30000)
        }).then(function () {
            return page.locator('world=' + worldName).click()
        }).then(function () {
            return page.locator('translation=selectWorld.select').click()
        }).then(function () {
            return page.status().ready(300000)
        }).then(function () {
            return page.waitForTimeout(2500)
        })
    }

    function useEntryUntilBackroom(attempts) {
        return page.inventory().selectHotbar(0).then(function () {
            return page.inventory().use()
        }).then(function () {
            return page.waitForTimeout(2500)
        }).then(function () {
            return page.status().world()
        }).then(function (world) {
            if (String(world.get('dimension')) === 'backroomroguelike:backroom') return world
            if (attempts <= 0) return waitForDimension('backroomroguelike:backroom', 120)
            return useEntryUntilBackroom(attempts - 1)
        })
    }

    function holdAtStationUntilOverworld(station, attempts) {
        return page.status().world().then(function (world) {
            if (String(world.get('dimension')) === 'minecraft:overworld') return world
            if (attempts <= 0) throw new Error('extraction did not finish within timeout')
            return page.chat().command('tp @s ' + (station.getX() + 0.5) + ' ' + station.getY() + ' ' + (station.getZ() + 0.5))
                .then(function () {
                    return page.waitForTimeout(1500)
                }).then(function () {
                    return holdAtStationUntilOverworld(station, attempts - 1)
                })
        })
    }

    function waitForNormalPatrol(attempts) {
        return page.waitForTimeout(2000).then(function () {
            let snapshot = snapshotBackroom()
            if (snapshot.normalPatrols.length >= 3) return snapshot
            if (attempts <= 0) return snapshot
            return waitForNormalPatrol(attempts - 1)
        })
    }

    function waitForPortalWave(attempts) {
        return page.waitForTimeout(1500).then(function () {
            let snapshot = snapshotBackroom()
            if (snapshot.portalMobs.length >= 2) return snapshot
            if (attempts <= 0) return snapshot
            return waitForPortalWave(attempts - 1)
        })
    }

    function waitForExtractionPatrol(attempts) {
        return page.waitForTimeout(750).then(function () {
            let snapshot = snapshotBackroom()
            if (snapshot.extractionPatrols.length >= 3) return snapshot
            if (attempts <= 0) return snapshot
            return waitForExtractionPatrol(attempts - 1)
        })
    }

    function runLeashScenario() {
        let station = null
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            stage = 'prepare-entry'
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            stage = 'enter-backroom'
            return useEntryUntilBackroom(2)
        }).then(function (world) {
            ensureTestUnpaused('after-backroom')
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(1000)
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:resistance 300 4')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:regeneration 300 2')
        }).then(function () {
            stage = 'start-extraction'
            station = startExtractionNearPlayer()
            return page.waitForTimeout(21000)
        }).then(function () {
            return waitForPortalWave(14)
        }).then(function (snapshot) {
            record('leash-initial', JSON.stringify({
                portals: snapshot.portals.length,
                portalMobs: snapshot.portalMobs.length
            }))
            assertProbe(snapshot.portals.length === 1, 'portal count=' + snapshot.portals.length)
            assertProbe(snapshot.portalMobs.length >= 2, 'portal mob count=' + snapshot.portalMobs.length)
            assertPortalMobsInOuterChunks(snapshot, station, 'leash')
            let mob = snapshot.portalMobs[0]
            let portal = snapshot.portals[0]
            let targetX = portal.x + 80.5
            let targetY = portal.y
            let targetZ = portal.z + 0.5
            record('leash-teleport-mob', 'from=' + mob.x + ',' + mob.y + ',' + mob.z +
                ',to=' + targetX + ',' + targetY + ',' + targetZ)
            let selector = '@e[type=minecraft:skeleton,x=' + mob.x + ',y=' + mob.y + ',z=' + mob.z +
                ',distance=..3,limit=1]'
            return page.chat().command('tp ' + selector + ' ' + targetX + ' ' + targetY + ' ' + targetZ)
        }).then(function () {
            return page.waitForTimeout(3500)
        }).then(function () {
            let after = snapshotBackroom()
            record('leash-after-pull', JSON.stringify({
                portals: after.portals,
                portalMobs: after.portalMobs.length
            }))
            assertProbe(after.portals.length === 1, 'portal closed after pulling mob 80 blocks')
            assertProbe(after.portals[0].gatewayActive, 'portal wave became inactive after pulling mob 80 blocks')
            return screenshot('backroom-leash-guard')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Live extraction gate leash guard verified: mob pulled 80 blocks, portal remained active')
        })
    }

    function waitForEngagedExtractionPatrol(attempts) {
        return page.waitForTimeout(500).then(function () {
            let snapshot = snapshotBackroom()
            let engaged = snapshot.extractionPatrols.filter(function (entity) {
                return entity.target !== ''
            })
            if (engaged.length > 0) return { snapshot: snapshot, engaged: engaged }
            if (attempts <= 0) return { snapshot: snapshot, engaged: engaged }
            return waitForEngagedExtractionPatrol(attempts - 1)
        })
    }

    function runEngagedScenario() {
        let station = null
        let engagedUuid = ''
        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            stage = 'prepare-entry'
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            stage = 'enter-backroom'
            return useEntryUntilBackroom(2)
        }).then(function (world) {
            ensureTestUnpaused('after-backroom')
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(1000)
        }).then(function () {
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('attribute @s minecraft:generic.knockback_resistance base set 1')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:resistance 300 4')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:regeneration 300 2')
        }).then(function () {
            stage = 'start-extraction'
            station = startExtractionNearPlayer()
            return page.waitForTimeout(21000)
        }).then(function () {
            return waitForEngagedExtractionPatrol(20)
        }).then(function (result) {
            assertProbe(result.engaged.length > 0, 'no extraction patrol acquired a target')
            engagedUuid = String(result.engaged[0].uuid)
            record('engaged-patrol-found', JSON.stringify({
                uuid: engagedUuid,
                target: result.engaged[0].target,
                extractionPatrols: result.snapshot.extractionPatrols.length
            }))
            return page.waitForTimeout(12000)
        }).then(function () {
            let after = snapshotBackroom()
            let stillAlive = after.extractionPatrols.some(function (entity) {
                return String(entity.uuid) === engagedUuid
            })
            record('engaged-patrol-after-lifetime', JSON.stringify({
                uuid: engagedUuid,
                stillAlive: stillAlive,
                extractionPatrols: after.extractionPatrols.length
            }))
            assertProbe(stillAlive, 'engaged extraction patrol disappeared after lifetime')
            return screenshot('backroom-engaged-patrol-persisted')
        }).then(function () {
            PlaywrightTest.finish('PASS', 'Live extraction patrol engaged in combat persisted beyond 10s lifetime')
        })
    }

    function runScenario() {
        if (backroomEngagedOnly) return runEngagedScenario()
        if (backroomLeashOnly) return runLeashScenario()
        let station = null
        let initialAttempt = 0
        let resetAttempt = 0
        let beforeReturn = null
        let firstResetSquad = []
        let normalSnapshot = null
        let extractionSnapshot = null

        return enterWorld(String(PlaywrightTest.worldName())).then(function () {
            ensureTestUnpaused('after-world')
            // login_system 会把未登录的生存玩家锁成观察者，测试先切创造再进后室，进入后再恢复生存。
            stage = 'prepare-test-game-mode'
            return page.chat().command('gamemode creative @s')
        }).then(function () {
            stage = 'prepare-entry'
            return page.chat().command('clear @s')
        }).then(function () {
            return page.chat().command('give @s backroomroguelike:backroom_entry 1')
        }).then(function () {
            return page.waitForTimeout(400)
        }).then(function () {
            stage = 'enter-backroom'
            return useEntryUntilBackroom(2)
        }).then(function (world) {
            ensureTestUnpaused('after-backroom')
            record('entered-backroom', String(world.get('dimension')))
            return page.waitForTimeout(1000)
        }).then(function () {
            // 复用测试存档时角色可能从生存/创造状态直接载入后室；本功能只服务冒险/生存玩家。
            return page.chat().command('gamemode survival @s')
        }).then(function () {
            return page.chat().command('attribute @s minecraft:generic.knockback_resistance base set 1')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:resistance 300 4')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:regeneration 300 2')
        }).then(function () {
            stage = 'wait-normal-patrol'
            let initialWait = (backroomStateOnly || backroomExtractionOnly) ? 5000 : 58000
            return page.waitForTimeout(initialWait)
        }).then(function () {
            if (backroomStateOnly || backroomExtractionOnly) return snapshotBackroom()
            return waitForNormalPatrol(20)
        }).then(function (snapshot) {
            normalSnapshot = snapshot
            record('normal-patrol-snapshot', JSON.stringify(normalSnapshot))
            if (!backroomExtractionOnly) {
                assertProbe(normalSnapshot.normalPatrols.length === 3,
                    'normal patrol count=' + normalSnapshot.normalPatrols.length)
                assertProbe(normalSnapshot.normalPatrols.filter(entity => entity.type === 'minecraft:skeleton').length === 1,
                    'normal patrol skeleton mix mismatch')
                assertProbe(normalSnapshot.normalPatrols.filter(entity => entity.type === 'minecraft:zombie' && !entity.baby).length === 1,
                    'normal patrol adult zombie mix mismatch')
                assertProbe(normalSnapshot.normalPatrols.filter(entity => entity.type === 'minecraft:zombie' && entity.baby).length === 1,
                    'normal patrol baby zombie mix mismatch')
                for (let entity of normalSnapshot.normalPatrols) {
                    assertProbe(entity.miniboss, 'normal patrol is not MiniBoss')
                    assertProbe(entity.team === 'backroom_mobs', 'normal patrol team=' + entity.team)
                    assertProbe(entity.mainhand !== '', 'normal patrol has no mainhand')
                }
                if (normalSnapshot.hunters.length > 0) {
                    assertProbe(normalSnapshot.hunters[0].team === 'backroom_mobs',
                        'hunter team=' + normalSnapshot.hunters[0].team)
                }
                return screenshot('backroom-normal-patrol')
            }
            return null
        }).then(function () {
            stage = 'start-extraction'
            station = startExtractionNearPlayer()
            return page.waitForTimeout(3000)
        }).then(function () {
            let delayed = snapshotBackroom()
            record('extraction-delay-check', JSON.stringify({
                portals: delayed.portals.length,
                extractionPatrols: delayed.extractionPatrols.length
            }))
            assertProbe(delayed.portals.length === 0, 'portal spawned before 20s delay')
            assertProbe(delayed.extractionPatrols.length === 0, 'extraction patrol spawned before 20s delay')
            return page.waitForTimeout(19000)
        }).then(function () {
            return waitForExtractionPatrol(12)
        }).then(function () {
            return waitForPortalWave(14)
        }).then(function () {
            return snapshotBackroom()
        }).then(function (snapshot) {
            extractionSnapshot = snapshot
            let status = extractionStatus()
            initialAttempt = status.attempt
            record('extraction-initial', JSON.stringify({
                status: status,
                snapshot: extractionSnapshot
            }))
            assertProbe(status.extracting, 'extraction is not active')
            assertProbe(extractionSnapshot.portals.length === 1,
                'portal count=' + extractionSnapshot.portals.length)
            assertProbe(extractionSnapshot.extractionPatrols.length === 3,
                'extraction patrol count=' + extractionSnapshot.extractionPatrols.length)
            for (let entity of extractionSnapshot.extractionPatrols) {
                assertProbe(entity.miniboss, 'extraction patrol is not MiniBoss')
                assertProbe(entity.team === 'backroom_mobs', 'extraction patrol team=' + entity.team)
            }
            assertProbe(extractionSnapshot.extractionPatrols.some(entity => entity.type === 'minecraft:skeleton'), 'extraction patrol missing skeleton')
            assertProbe(extractionSnapshot.extractionPatrols.some(entity => entity.type === 'minecraft:zombie' && !entity.baby), 'extraction patrol missing adult zombie')
            assertProbe(extractionSnapshot.extractionPatrols.some(entity => entity.type === 'minecraft:zombie' && entity.baby), 'extraction patrol missing baby zombie')
            assertProbe(extractionSnapshot.portalMobs.length >= 2,
                'portal wave mob count=' + extractionSnapshot.portalMobs.length)
            for (let entity of extractionSnapshot.portalMobs) {
                assertProbe(entity.team === 'backroom_mobs', 'portal mob team=' + entity.team)
            }
            assertPortalMobsInOuterChunks(extractionSnapshot, station, 'initial')
            return screenshot('backroom-extraction-started')
        }).then(function () {
            return page.waitForTimeout(1100)
        }).then(function () {
            return screenshot('backroom-extraction-range')
        }).then(function () {
            stage = 'clear-mobs-for-damage-test'
            return page.chat().command('kill @e[type=minecraft:zombie]')
                .then(function () { return page.chat().command('kill @e[type=minecraft:skeleton]') })
                .then(function () { return page.chat().command('kill @e[type=mutantmore:mutant_wither_skeleton]') })
                .then(function () { return page.waitForTimeout(800) })
        }).then(function () {
            stage = 'test-damage-no-interrupt'
            return page.chat().command('effect clear @s minecraft:resistance')
        }).then(function () {
            return page.chat().command('effect give @s minecraft:instant_health 1 4')
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            let before = extractionStatus()
            return page.chat().command('damage @s 4 minecraft:generic').then(function () {
                return page.waitForTimeout(500)
            }).then(function () {
                let after = extractionStatus()
                record('damage-without-interrupt', JSON.stringify({ before: before, after: after }))
                assertProbe(after.health < before.health, 'damage command did not reduce health')
                assertProbe(after.extracting, 'damage interrupted extraction')
                assertProbe(after.attempt === before.attempt, 'damage changed extraction attempt')
                return page.chat().command('effect give @s minecraft:resistance 300 4')
            })
        }).then(function () {
            stage = 'capture-portal'
            let portal = extractionSnapshot.portals[0]
            return page.chat().command('tp @s ' + (portal.x + 2.0) + ' ' + portal.y + ' ' + (portal.z + 2.0) +
                ' facing ' + portal.x + ' ' + (portal.y + 1.0) + ' ' + portal.z)
        }).then(function () {
            return page.waitForTimeout(350)
        }).then(function () {
            return screenshot('backroom-challenge-gate')
        }).then(function () {
            return page.chat().command('tp @s ' + (station.getX() + 0.5) + ' ' + station.getY() + ' ' + (station.getZ() + 0.5))
        }).then(function () {
            return page.waitForTimeout(500)
        }).then(function () {
            let status = extractionStatus()
            assertProbe(status.attempt === initialAttempt, 'short portal trip reset extraction')
        }).then(function () {
            stage = 'test-short-away-and-return'
            return page.chat().command('tp @s ' + (station.getX() + 64.5) + ' ' + station.getY() + ' ' + (station.getZ() + 0.5))
        }).then(function () {
            return page.waitForTimeout(3000)
        }).then(function () {
            beforeReturn = extractionStatus()
            record('short-away-status', JSON.stringify(beforeReturn))
            assertProbe(beforeReturn.extracting, 'extraction cancelled inside 10s grace')
            assertProbe(beforeReturn.attempt === initialAttempt, 'short away changed extraction attempt')
            return page.chat().command('tp @s ' + (station.getX() + 0.5) + ' ' + station.getY() + ' ' + (station.getZ() + 0.5))
        }).then(function () {
            return page.waitForTimeout(600)
        }).then(function () {
            let returned = extractionStatus()
            record('short-away-returned', JSON.stringify(returned))
            assertProbe(returned.extracting, 'extraction did not continue after returning inside 10s')
            assertProbe(returned.attempt === initialAttempt, 'return inside 10s reset extraction attempt')
            assertProbe(returned.remainingTicks < beforeReturn.remainingTicks,
                'extraction countdown did not continue while briefly outside')
            stage = 'test-away-cancel'
            return page.chat().command('tp @s ' + (station.getX() + 64.5) + ' ' + station.getY() + ' ' + (station.getZ() + 0.5))
        }).then(function () {
            return page.waitForTimeout(11000)
        }).then(function () {
            let status = extractionStatus()
            record('away-ten-seconds-cancel', JSON.stringify(status))
            assertProbe(!status.extracting, 'extraction remained active after away timeout')
            assertProbe(status.attempt === 0, 'attempt id was not cleared after away cancel')
            assertProbe(status.remainingTicks < 0, 'remaining ticks were not cleared after away cancel')
            return page.waitForTimeout(1200)
        }).then(function () {
            let cancelled = snapshotBackroom()
            assertProbe(cancelled.portals.length === 0, 'portal was not removed after away cancel')
            assertProbe(cancelled.extractionPatrols.length === 0, 'extraction patrol was not removed after away cancel')
            return null
        }).then(function () {
            stage = 'restart-extraction'
            station = startExtractionNearPlayer()
            return page.waitForTimeout(21000)
        }).then(function () {
            return waitForExtractionPatrol(10)
        }).then(function () {
            return waitForPortalWave(14)
        }).then(function (snapshot) {
            extractionSnapshot = snapshot
            let restarted = extractionStatus()
            resetAttempt = restarted.attempt
            firstResetSquad = extractionSnapshot.extractionPatrols.map(function (entry) { return entry.uuid })
            record('extraction-restarted', JSON.stringify({
                status: restarted,
                portals: extractionSnapshot.portals.length,
                squad: firstResetSquad,
                portalMobs: extractionSnapshot.portalMobs.length
            }))
            assertProbe(restarted.extracting, 'extraction did not restart')
            assertProbe(restarted.attempt !== initialAttempt, 'restart reused the cancelled attempt id')
            assertProbe(extractionSnapshot.portals.length === 1, 'restarted portal count=' + extractionSnapshot.portals.length)
            assertProbe(firstResetSquad.length === 3, 'restarted squad count=' + firstResetSquad.length)
            assertProbe(extractionSnapshot.portalMobs.length >= 2,
                'restarted portal wave mob count=' + extractionSnapshot.portalMobs.length)
            assertPortalMobsInOuterChunks(extractionSnapshot, station, 'restarted')
            stage = 'wait-extraction-patrol-refresh'
            return page.waitForTimeout(10500)
        }).then(function () {
            let snapshot = snapshotBackroom()
            let secondSquad = snapshot.extractionPatrols.map(function (entry) { return entry.uuid })
            record('extraction-patrol-refreshed', JSON.stringify({
                first: firstResetSquad,
                second: secondSquad,
                portals: snapshot.portals.length
            }))
            assertProbe(secondSquad.length === 3, 'refreshed squad count=' + secondSquad.length)
            assertProbe(secondSquad.some(function (uuid) { return firstResetSquad.indexOf(uuid) < 0 }),
                'extraction patrol was not refreshed after cooldown')
            stage = 'hold-until-complete'
            return holdAtStationUntilOverworld(station, 100)
        }).then(function (world) {
            record('extraction-completed', String(world.get('dimension')))
            let status = extractionStatus()
            assertProbe(!status.extracting, 'extraction flag remained after completion')
            return page.waitForTimeout(1200)
        }).then(function () {
            return screenshot('backroom-after-extraction')
        }).then(function () {
            PlaywrightTest.finish('PASS',
                'Live Backroom patrol, elite/team, outer-chunk gate spawns, 3x3 range, 10s grace/restart and full extraction verified')
        })
    }

    try {
        Playwright.client().page().waitForTimeout(50).then(function () {
            page = Playwright.client().page()
            PlaywrightTest.record('backroom-probe-started', 'PASS', 'isolated Playwright TestClient')
            runScenario().catchError(function (error) {
                probeError = error
                fail(error)
            })
        }).catchError(function (error) {
            probeError = error
            fail(error)
        })
    } catch (error) {
        probeError = error
        fail(error)
    }
})()
