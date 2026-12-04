# FrameBlendingForDiscord

> **FrameBlendingForDiscord — an unofficial Vencord plugin specifically for Vesktop on Windows.** The current [v0.1.0 release](https://github.com/Ichizero2310/FrameBlending/releases/tag/v0.1.0) requires no bridge. See the [current installation guide](https://github.com/Ichizero2310/FrameBlending/tree/feature/standalone-plugin). Official Discord Desktop and browser Discord are not supported. The documentation below describes the legacy v0.9.0 prototype.

**v0.9.0 · Experimental pre-release · Windows x64 · GPL-3.0-or-later**

High-FPS temporal frame blending for Discord Go Live on Vesktop. Capture multiple frames, blend them using WebGL2, and deliver a lower-rate video track directly to the existing screen-sharing pipeline while preserving the original audio tracks. No projector, OBS or virtual camera is required.

[Hướng dẫn tiếng Việt](README.vi.md) · [Manual source installation](docs/manual-install.md) · [Release notes](RELEASE_NOTES.md)

> **Important:** This is a third-party Vencord userplugin plus a small Vesktop source bridge, not an official Vencord plugin or a standalone Vesktop distribution. The supplied Windows setup builds existing local repositories; it is not a one-click installation on a fresh PC. Stock Vesktop and the native Discord Desktop client are not supported without the required bridge. This release is v0.9.0, not the later experimental window-capture release v0.9.1.

## Features

- Capture targets: 120, 180, 240, 360 and 480 FPS (actual FPS depends on the source and system).
- WebGL2, Canvas2D and automatic rendering backend selection.
- Even or Soft temporal weighting; blend strength from 0% to 100% in 25% steps.
- Direct MediaStream output; original audio tracks are preserved.
- Vencord plugin enable/disable, persistent settings and optional local performance overlay.
- Uses the screen ID from a fresh, user-approved screen selection. Does not automatically switch capture sources.
- Retains the ordinary share on setup failure. Does not attempt blending for individual windows in v0.9.0.

## How it works

```mermaid
flowchart LR
    A[Approved entire screen] --> B[Legacy desktop capture]
    B --> C[VideoFrame processor]
    C --> D[WebGL2 temporal blend]
    D --> E[Output video track]
    F[Original audio tracks] --> G[MediaStream]
    E --> G
    G --> H[Vesktop WebRTC / Go Live]
```

The Vencord plugin registers a bridge in the renderer; the patched Vesktop screen-sharing wrapper calls it after an approved source is selected. The ordinary video capture is retained during blending to preserve the behavior observed in the earlier v0.7c prototype. This adds overhead and needs further testing.

## Compatibility and requirements

| Component | Requirement |
| --- | --- |
| OS | Windows x64 for the supplied installer |
| Client | Compatible custom Vesktop checkout; development baseline commit prefix `5a88ee7` |
| Vencord | Compatible source checkout with custom plugin build support |
| Setup EXE | A previously working **v0.8** checkout, exact expected source and picker panel |
| Build tools | Git, Node.js, pnpm and dependencies already installed for the two repositories |
| Capture | Entire screen only; individual windows use the ordinary share |
| GPU | WebGL2-capable graphics recommended |

The exact Vencord commit used for the original local build has not been recorded in this release. Newer upstream versions may require porting. The requested capture rate does not bypass display, encoder, Discord quality or account limits.

## Install (upgrade a working v0.8 development checkout)

1. Download `FrameBlending-Vesktop-v09-Setup.exe` from the v0.9.0 release. Check the SHA-256 digest against `SHA256SUMS.txt` if provided. The executable is unsigned; do not disable Windows security protections to run it. You may review and build the installer from source instead.
2. Close Discord and Vesktop. Confirm that `%USERPROFILE%\Vencord` and `%USERPROFILE%\Vesktop` contain the existing source checkouts, dependencies and working v0.8 modifications. `pnpm.cmd` must be on PATH. No administrator privileges are required.
3. Run the EXE normally, review the displayed paths and type `y` to install. The installer checks the original v0.8 files, makes backups, adds the plugin and bridge, then builds both repositories. It stops rather than overwriting an unexpected source version. It does not install dependencies or change your account settings.
4. Start Vesktop using `%USERPROFILE%\Vesktop\Launch-FrameBlending-v09.cmd`. In **Vesktop Settings → Open Developer Settings → Vencord Location → Change**, select `%USERPROFILE%\Vencord\dist`. Fully restart Vesktop. This setting only needs to be changed once.
5. In **Settings → Vencord → Plugins**, enable `FrameBlendingVesktop`. Open its settings to configure the capture target and blending. Start a new entire-screen share at 720p60 and enable audio if wanted.

Build log: `%USERPROFILE%\FrameBlending-v09-install.log`. The installer does not update an existing v0.9.1 installation or downgrade it. Use a separate checkout or restore a known v0.8 source state first.

### New installation / source build

If you have stock Vesktop or no v0.8 checkout, the EXE above is not suitable. Follow the [manual source installation](docs/manual-install.md), which describes the source-level integration against the compatible baseline. That path has not been end-to-end tested on Windows. A ready-to-run Vesktop installer containing both projects is not included in this release.

## Recommended starting settings

| Setting | Value |
| --- | --- |
| Source | Entire screen |
| Stream quality | 720p, 60 FPS |
| Capture target | 240 FPS |
| Mode | Even |
| Strength | 100% |
| Backend | WebGL2 |
| Performance monitor | Off by default; turn on for diagnosis |

Changes apply to the **next share**. Stop the current share before changing settings or disabling the plugin. Overlay and application previews can appear in entire-screen sharing; avoid showing private content or capturing the stream preview recursively.

## Diagnostics and performance

Look for these messages in the Vesktop developer console:

- `[FrameBlending v0.9] Plugin ready` — plugin loaded.
- `Legacy input` and `Preflight` — capture settings and measured input FPS.
- `Direct output` — output video/audio track counts and target rate.
- `Live stats` — engine input/render rate, frames per blend and skipped buckets.
- `stopped` — engine cleanup.

The earlier **v0.7c prototype**, not the v0.9.0 release, was observed at approximately **179 FPS input, 59 FPS rendered output, and 3.04 frames/blend** at 720p60 on one Windows test system. A viewer confirmed video, motion blur and audio. Results are not a guarantee on other hardware. Engine render FPS is not the actual encoded or received FPS; use receiver RTC diagnostics for that.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Setup says source mismatch | Do not force it. The EXE expects exact v0.8 source; use the source guide for a different checkout. |
| Plugin missing | Build Vencord and check Vencord Location points at the custom `dist` folder, then restart. |
| Build cannot resolve bridge as a plugin | Keep only `payload/frameBlendingVesktop` under Vencord `src/userplugins`; bridge files belong to Vesktop. |
| Plugin ready but no Direct output | Ensure matching Vesktop bridge, enabled plugin and an entire-screen source. Start a new share. |
| Input around 30–60 FPS | Test an active moving entire-screen source. Report measured FPS, not only the negotiated value. Window capture is not supported in this version. |
| No audio | Check original share-audio settings and confirm on the receiver. Track preservation does not guarantee audio capture. |
| Capture appears to continue after stopping | Stop the share and exit Vesktop fully; report the cleanup issue. |

## Source layout

```text
payload/
  frameBlendingVesktop/   # Vencord userplugin: index.ts, capture.ts, engine.ts
  bridge/                # Vesktop wrapper, bridge, and guarded migration templates
main.go                  # installer source with embedded payload
main_test.go             # picker anchor tests
LICENSE                  # GNU GPL v3 text
```

This repository contains all FrameBlending v0.9.0 modification and installer source, not a full copy of upstream Vencord or Vesktop. Build the latter from compatible source checkouts. See [Vencord custom plugins](https://docs.vencord.dev/installing/custom-plugins/), [Vencord installation](https://docs.vencord.dev/installing/) and [Vesktop](https://github.com/Vencord/Vesktop).

## Build the installer from source

Requires Go 1.23 or newer. From the repository root on Windows PowerShell:

```powershell
go test ./...
$env:GOOS = 'windows'
$env:GOARCH = 'amd64'
$env:CGO_ENABLED = '0'
go build -trimpath -o FrameBlending-Vesktop-v09-Setup.exe .
```

On Linux/macOS:

```sh
go test ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -o FrameBlending-Vesktop-v09-Setup.exe .
```

## Rollback and test status

Restore the backed-up `screenShareFixes.ts` and `ScreenSharePicker.tsx` to their original Vesktop locations, remove only the files added by the installer, then rebuild both repositories. The exact paths and caveats are in [installer notes](docs/installer-original.md). On handled build failures the installer rolls back source files, but generated build outputs may still be partial.

The installer anchor unit tests pass and the existing executable is a Windows x64 PE binary. Earlier TypeScript checks used mock declarations. Full upstream builds, the v0.9.0 Windows installer and the v0.9.0 live stream path have not been independently verified here. Treat this as a pre-release. Neither shutter angle nor linear-light blending is implemented in this version.

## License and credits

GPL-3.0-or-later; see [LICENSE](LICENSE). Upstream copyright notices remain in the modified Vesktop sources. FrameBlending is an unofficial community modification, not affiliated with Discord, Vencord or Vesktop. When redistributing compiled modified upstream clients, provide the corresponding source and preserve upstream notices and licenses. See the upstream [Vencord](https://github.com/Vendicated/Vencord) and [Vesktop](https://github.com/Vencord/Vesktop) repositories.

### Inspiration and references

This project was inspired by [HasteClip Frame Blending for OBS](https://hasteclip.com/obs), particularly its high-FPS temporal accumulation approach and Even/Soft blending modes. Many thanks to the HasteClip developers and contributors. See also the [HasteClip source repository](https://github.com/HasteClip/hasteclip). FrameBlending for Vesktop uses a separate Electron/Chromium capture and WebGL2 implementation adapted to Discord Go Live; it is not an official HasteClip port or affiliated with HasteClip.
