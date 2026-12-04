# FrameBlendingForDiscord — v0.1.0

**An unofficial Vencord plugin designed specifically for Vesktop on Windows. Official Discord Desktop and browser Discord are not supported.**

**First standalone release baseline · Windows Vesktop · GPL-3.0-or-later**

[Tiếng Việt](README.vi.md) · [Release notes](RELEASE_NOTES.md) · [Development history](standalone/README.md)

High-FPS temporal frame blending for Discord Go Live. Multiple captured frames are accumulated with WebGL2 or Canvas2D and delivered directly to the existing screen share, with the original audio tracks retained. This is an unofficial Vencord userplugin distributed as a prebuilt Vencord bundle, not a separate Discord client.

## Installation

1. Download the v0.1.0 Vencord ZIP from [GitHub Releases](https://github.com/Ichizero2310/FrameBlending/releases) if published, or the successful [Standalone build](https://github.com/Ichizero2310/FrameBlending/actions/workflows/standalone.yml) artifact named `FrameBlending-v0.1.0-Vencord` (GitHub login/access required).
2. Extract the ZIP to a permanent folder. Close any active share. Use stock Vesktop, without the old FrameBlending bridge.
3. Open Vesktop Settings → Open Developer Settings → Vencord Location → Change. Select the extracted `dist` directory containing the Vencord desktop bundles. Fully restart Vesktop.
4. Enable `FrameBlendingVesktop` under Vencord Plugins. Select a screen in the Screen Share Picker, then configure FrameBlending below Stream Settings and click Go Live yourself.
5. Right-click your own stream → FrameBlending Control Center to view measured FPS, frame drops and a 60-second graph.

No Node.js, Git, pnpm, v0.8, separate Vesktop bridge, OBS or virtual camera needed by the end user. This is not a drop-in JS plugin for official Discord Desktop. To uninstall, disable the plugin, restore the default Vencord Location and restart Vesktop.

## Features

- Direct approved-track capture with approved clone fallback; ordinary sharing if measured FPS is insufficient.
- Requested capture rates 120–480 FPS, Even/Soft blending, strength 0–100%, WebGL2/Auto/Canvas2D.
- Processor buffers 4/8/16, optional texture reuse and optional adaptive 30 FPS output.
- Screen Share Picker settings, Discord-themed controls, presets, optional overlay and stream Control Center.
- Local diagnostics and copyable 60-second history; no automatic uploads.

## Recommended starting point

720p60, Prefer Smoothness, Balanced preset (240 FPS target, buffer 8, Even, 100%, WebGL2, texture reuse on, Adaptive 30 off). Enable overlay only for testing. Settings are persisted immediately and apply to the next share; restart sharing to apply changes. The popup and overlay may appear to viewers when sharing the entire screen.

## Test evidence and limitations

A v0.9.5 development screenshot showed 179.2 input FPS, 59 render FPS, 3.04 frames/blend, 2.5% processor drops and 3 skipped buckets. v0.9.5d CI passed and the tester reported the UI was acceptable. These are development results, not a guarantee on another PC. This version freezes that baseline with version/documentation updates. Capture FPS depends on hardware, source and activity; individual-window high-FPS capture is not guaranteed. The 60 FPS output path requires at least 81 measured input FPS. Engine render FPS measures output requests, not encoded or received frames. No shutter angle, synthetic frames or live strength changes yet.

If the picker section is missing after a Vesktop UI change, use Vencord Plugin Settings or the own-stream Control Center. If capture is limited, copy diagnostics. Use an active moving scene without recursive stream preview when benchmarking.

## Source and credits

Standalone plugin source: `standalone/`. CI builds upstream Vencord and includes its corresponding source archive and commit revision in the artifact. [Legacy v0.9.0 installer](https://github.com/Ichizero2310/FrameBlending/tree/main) uses an older bridge architecture and is not needed for v0.1.0.

GPL-3.0-or-later; see [LICENSE](LICENSE). Inspired by [HasteClip Frame Blending for OBS](https://hasteclip.com/obs). Thanks to HasteClip and upstream [Vencord](https://github.com/Vendicated/Vencord) / [Vesktop](https://github.com/Vencord/Vesktop) contributors. Not affiliated with these projects or Discord. Preserve licenses and corresponding source when redistributing.
