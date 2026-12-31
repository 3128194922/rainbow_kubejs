// Dyeing 动态噪声场实机探针的仅开发测试用服务端命令。
// 由 client_scripts/agent_test/backroom_mental_probe.js 在隔离测试中调用；
// 在服务端原生线程执行 Dyeing.screen / updateScreen / removeScreen，避免跨线程调用服务端 API。
(function () {
    const PROBE_OVERLAY_ID = 'backroom_mental_pollution'
    const PROBE_LEGACY_ID = 'probe_legacy_noise'

    const DEFAULT_VISUAL = {
        enabled: true,
        mode: 'mixed',
        quality: 'medium',
        space: 'view',
        intensity: 0.75,
        density: 0.3,
        max_regions: 48,
        fill_color: '#B63C3C',
        edge_color: '#FF5454',
        glow_color: '#FF2E2E',
        spark_color: '#FF4949',
        preview_color: '#7F2323',
        fill_opacity: 0.667,
        edge_opacity: 0.8,
        glow_intensity: 0.8,
        glow_radius: 4,
        edge_width: 1,
        spark_density: 0.6,
        spark_strength: 1.0,
        displacement_strength: 0.15,
        displacement_speed: 1.5,
        displacement_scale_u: 0.8,
        displacement_scale_v: 0.3,
        pixel_scale: 6,
        glitch_strength: 0.12,
        glitch_frequency: 8,
        glitch_probability: 0.35
    }

    const PROFILES = {
        default: DEFAULT_VISUAL,
        low: {
            enabled: true,
            mode: 'mixed', quality: 'low', intensity: 0.35, density: 0.16,
            edge_opacity: 0.5, glow_intensity: 0.35, fill_opacity: 0.5
        },
        high: {
            enabled: true,
            mode: 'mixed', quality: 'high', intensity: 1.0, density: 0.62,
            max_regions: 48, edge_opacity: 0.9, glow_intensity: 1.0, fill_opacity: 0.75,
            fill_color: '#B63C3C', edge_color: '#FF5454', glow_color: '#FF2E2E', spark_color: '#FF4949', preview_color: '#7F2323'
        },
        hide: { enabled: false },
        glitch: {
            enabled: true,
            mode: 'glitch', glitch_strength: 0.35, glitch_frequency: 12, glitch_probability: 1.0,
            displacement_strength: 0.22, density: 0.45, quality: 'medium',
            fill_color: '#3A6EA5', edge_color: '#7FD4FF', glow_color: '#38B6FF', spark_color: '#B8F0FF', preview_color: '#23364D'
        },
        color: {
            enabled: true,
            mode: 'mixed', fill_color: '#1E5AA8', edge_color: '#7FD4FF', glow_color: '#38B6FF',
            spark_color: '#B8F0FF', preview_color: '#23364D', displacement_strength: 0.18,
            density: 0.4, intensity: 0.9
        },
        mono: {
            preset: 'monochrome', intensity: 0.9, density: 0.45
        },
        probe_custom_rect: {
            mode: 'mixed', space: 'custom', intensity: 1.0, duration_ticks: 1200,
            fill_color: '#B63C3C', edge_color: '#FF5454', glow_color: '#FF2E2E', spark_color: '#FF4949', preview_color: '#7F2323',
            edge_width: 2, glow_radius: 4, pixel_scale: 6,
            regions: [
                { x: 0.12, y: 0.2, width: 0.28, height: 0.18, rotation: 8, intensity: 0.9, kind: 'field' },
                { x: 0.58, y: 0.48, width: 0.3, height: 0.24, rotation: -12, intensity: 1.0, kind: 'glitch' }
            ]
        },
        probe_multi_blue: {
            mode: 'field', space: 'screen', intensity: 0.85, density: 0.35, max_regions: 32, duration_ticks: 1200,
            fill_color: '#1E5AA8', edge_color: '#BFE3FF', glow_color: '#38B6FF', spark_color: '#E0F7FF', preview_color: '#23364D',
            pixel_scale: 8, glitch_strength: 0.1
        },
        probe_multi_glitch: {
            mode: 'glitch', space: 'screen', intensity: 0.9, density: 0.3, max_regions: 32, duration_ticks: 1200,
            fill_color: '#3A6EA5', edge_color: '#7FD4FF', glow_color: '#38B6FF', spark_color: '#B8F0FF', preview_color: '#23364D',
            glitch_strength: 0.28, glitch_frequency: 10, glitch_probability: 1.0
        }
    }

    function copyProfile(name) {
        let source = PROFILES[name]
        if (source == null) throw new Error('未知噪声场探针配置: ' + name)
        let out = {}
        for (let key in source) out[key] = source[key]
        return out
    }

    function playerUuid(ctx) {
        return String(ctx.source.playerOrException.uuid)
    }

    ServerEvents.commandRegistry(event => {
        const { commands: Commands, arguments: Arguments } = event
        event.register(Commands.literal('dyeing_noise_probe')
            .requires(source => source.hasPermission(0))
            .then(Commands.literal('update')
                .then(Commands.argument('id', Arguments.STRING.create(event))
                    .then(Commands.argument('profile', Arguments.STRING.create(event)).executes(ctx => {
                        try {
                            let player = ctx.source.playerOrException
                            let level = ctx.source.level
                            let id = String(Arguments.STRING.getResult(ctx, 'id'))
                            let profile = String(Arguments.STRING.getResult(ctx, 'profile'))
                            let ok = Dyeing.updateScreen(level, String(player.uuid), id, copyProfile(profile))
                            player.tell('[dyeing_noise_probe] update ' + id + ' ' + profile + ' -> ' + ok)
                            return ok ? 1 : 0
                        } catch (error) {
                            console.log('[dyeing_noise_probe] update failed: ' + error)
                            throw error
                        }
                    }))))
            .then(Commands.literal('add')
                .then(Commands.argument('id', Arguments.STRING.create(event))
                    .then(Commands.argument('profile', Arguments.STRING.create(event)).executes(ctx => {
                        try {
                            let player = ctx.source.playerOrException
                            let level = ctx.source.level
                            let id = String(Arguments.STRING.getResult(ctx, 'id'))
                            let profile = String(Arguments.STRING.getResult(ctx, 'profile'))
                            let args = copyProfile(profile)
                            args.id = id
                            args.type = 'noise_field'
                            if (args.duration_ticks == null) args.duration_ticks = 1200
                            Dyeing.screen(level, String(player.uuid), args)
                            player.tell('[dyeing_noise_probe] add ' + id + ' ' + profile)
                            return 1
                        } catch (error) {
                            console.log('[dyeing_noise_probe] add failed: ' + error)
                            throw error
                        }
                    }))))
            .then(Commands.literal('remove')
                .then(Commands.argument('id', Arguments.STRING.create(event)).executes(ctx => {
                    try {
                        let player = ctx.source.playerOrException
                        let level = ctx.source.level
                        let id = String(Arguments.STRING.getResult(ctx, 'id'))
                        let ok = Dyeing.removeScreen(level, String(player.uuid), id)
                        player.tell('[dyeing_noise_probe] remove ' + id + ' -> ' + ok)
                        return ok ? 1 : 0
                    } catch (error) {
                        console.log('[dyeing_noise_probe] remove failed: ' + error)
                        throw error
                    }
                })))
            .then(Commands.literal('has')
                .then(Commands.argument('id', Arguments.STRING.create(event)).executes(ctx => {
                    try {
                        let player = ctx.source.playerOrException
                        let level = ctx.source.level
                        let id = String(Arguments.STRING.getResult(ctx, 'id'))
                        let exists = Dyeing.hasScreen(level, String(player.uuid), id)
                        player.tell('[dyeing_noise_probe] has ' + id + ' -> ' + exists)
                        return exists ? 1 : 0
                    } catch (error) {
                        console.log('[dyeing_noise_probe] has failed: ' + error)
                        throw error
                    }
                })))
            .then(Commands.literal('legacy')
                .then(Commands.argument('action', Arguments.STRING.create(event)).executes(ctx => {
                    try {
                        let player = ctx.source.playerOrException
                        let level = ctx.source.level
                        let action = String(Arguments.STRING.getResult(ctx, 'action'))
                        if (action === 'on') {
                            Dyeing.screen(level, String(player.uuid), {
                                id: PROBE_LEGACY_ID,
                                texture: 'rainbow:textures/uv/noise.png',
                                type: 'noise',
                                alpha: 0.9,
                                jitter_u: 1.0,
                                jitter_v: 1.0,
                                alpha_min: 0.75,
                                alpha_max: 1.0,
                                period_frames: 12,
                                uv_scale_u: 12,
                                uv_scale_v: 8,
                                duration_ticks: 400
                            })
                        } else {
                            Dyeing.removeScreen(level, String(player.uuid), PROBE_LEGACY_ID)
                        }
                        player.tell('[dyeing_noise_probe] legacy ' + action)
                        return 1
                    } catch (error) {
                        console.log('[dyeing_noise_probe] legacy failed: ' + error)
                        throw error
                    }
                })))
            .then(Commands.literal('status').executes(ctx => {
                try {
                    let player = ctx.source.playerOrException
                    let level = ctx.source.level
                    let hasMental = Dyeing.hasScreen(level, String(player.uuid), PROBE_OVERLAY_ID)
                    player.tell('[dyeing_noise_probe] status mental=' + hasMental)
                    return 1
                } catch (error) {
                    console.log('[dyeing_noise_probe] status failed: ' + error)
                    throw error
                }
            }))
        )
    })
})()
