# FrameBlendingForDiscord v0.1.0 — Plugin for Vesktop

**An unofficial Vencord plugin designed specifically for Vesktop on Windows. Official Discord Desktop and browser Discord are not supported.**

The v0.9.5d development baseline is now named v0.1.0. The capture and blending algorithms, plugin name and existing settings keys are unchanged.

## Highlights

- Stock Windows Vesktop support through a prebuilt Vencord dist; no bridge, v0.8 or developer tools required on the user PC.
- High-FPS approved track / clone capture, WebGL2 frame blending, original audio tracks, normal-share fallback.
- Processor buffer selection, texture reuse, frame pacing diagnostics.
- Settings in Screen Share Picker, native stream Control Center, real 60-second performance history, presets and themed controls.

## Download

Use the ZIP from the successful v0.1.0 standalone workflow artifact `FrameBlending-v0.1.0-Vencord`. See [README](README.md) for installation. This is a prebuilt Vencord bundle, not the legacy installer. Source archive and upstream commit are included.

## Verification and known limitations

Development test: 179.2 input FPS / 59 render FPS / 3.04 samples per blend, 2.5% processor drops, 3 skipped buckets. v0.9.5d CI passed; user reported UI acceptable. v0.1.0 re-labels that baseline, not a new performance claim. Windows testing across GPUs and individual-window capture remains limited. No shutter angle or live strength changes. Treat as an early release.

Inspired by [HasteClip Frame Blending for OBS](https://hasteclip.com/obs). GPL-3.0-or-later.
