# FrameBlending v0.9.0 — Vencord Plugin Integration

Experimental pre-release for Windows Vesktop.

### What's new

- Moves capture, blending and preferences into the `FrameBlendingVesktop` Vencord userplugin.
- Adds a renderer bridge to the approved Vesktop screen-sharing path.
- Direct MediaStream output with original audio tracks; no projector, OBS or virtual camera.
- WebGL2/Canvas2D/Auto, Even/Soft, capture targets up to 480 FPS and optional performance overlay.
- Windows x64 local-build installer with guarded v0.8 migration, source backups, build logs and launcher.

### Downloads

- `FrameBlending-Vesktop-v09-Setup.exe`: unsigned Windows local-build installer. **Requires working v0.8 plus existing Vencord/Vesktop development checkouts and dependencies.** Not a standalone client installer.
- `FrameBlending-Vesktop-v09-Source.zip`: complete modification/installer source and bilingual guides (upstream repositories not bundled).
- `SHA256SUMS.txt`: SHA-256 checksums of the two release assets.

Read the repository README before installation. New users without v0.8 need the manual source integration guide.

### Known limitations / verification

Entire-screen capture only; individual windows fall back to normal sharing. Not compatible with unmodified stock Vesktop or official Discord Desktop. Requested capture FPS is not guaranteed. The v0.7c prototype was observed at about 179 FPS input / 59 FPS render / 3.04 frames per blend with viewer-confirmed motion blur and audio. These are earlier prototype results, not verified v0.9.0 benchmarks. The installer Go unit tests pass and the Windows PE build exists; full upstream builds and Windows runtime for v0.9.0 are not yet independently verified. Please report FPS, receiver quality and cleanup issues.

License: GPL-3.0-or-later. Unofficial community modification.

### Acknowledgments

Inspired by [HasteClip Frame Blending for OBS](https://hasteclip.com/obs) and its high-FPS temporal blending concept. Thanks to the [HasteClip developers and contributors](https://github.com/HasteClip/hasteclip). This is an independent Vesktop implementation, not an official HasteClip release.
