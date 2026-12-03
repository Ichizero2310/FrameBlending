# Manual source integration (experimental)

This is for developers using compatible upstream source checkouts, not a drop-in plugin installer. Back up all local changes or use separate checkouts. Do not overwrite another plugin or an existing v0.9.1 bridge. The original upgrade installer is tested only by unit tests here; the manual stock-source route below is a porting recipe, not an end-to-end verified installation.

1. Obtain compatible Vencord and Vesktop sources using their official repositories and build instructions. The Vesktop development baseline was commit prefix `5a88ee7`; exact compatible Vencord commit is not recorded. Install each repo's dependencies and verify its unmodified build first. Do not run `git reset --hard` on existing work.
2. Copy `payload/frameBlendingVesktop/` (the directory containing `index.ts`) into `Vencord/src/userplugins/frameBlendingVesktop/`. Do not put the bridge directory in Vencord's plugin directory.
3. In the compatible Vesktop checkout, back up `src/renderer/patches/screenShareFixes.ts` and `src/renderer/components/ScreenSharePicker.tsx`. Compare the existing screen-share wrapper with `payload/bridge/screenShareFixes.ts` before replacing it; upstream changes may need manual reconciliation. Copy `payload/bridge/screenShareFixes.ts` and `payload/bridge/frameBlendingBridge.ts` into `Vesktop/src/renderer/patches/`.
4. The bridge requires a fresh selected source ID in `currentSettings`. In `Vesktop/src/renderer/components/ScreenSharePicker.tsx`, if the two exact original anchors exist and `StreamPick` contains the source ID, change:

```ts
export let currentSettings: StreamSettings | null = null;
```

to:

```ts
export let currentSettings: StreamPick | null = null;
```

and change:

```ts
currentSettings = settings;
```

to:

```ts
currentSettings = { ...settings, id: selected! };
```

These anchors were used by the v0.7a installer. Verify the relevant types and source-selection flow against the actual checkout; do not blindly apply if the anchors or variables differ. If already using v0.8, use the guarded v0.9 installer rather than leaving the old v0.8 UI connected.

5. Build the two repositories (PowerShell on Windows, assuming the default directories):

```powershell
cd "$HOME\Vencord"
pnpm.cmd build --dev
cd "$HOME\Vesktop"
pnpm.cmd build:dev
pnpm.cmd exec electron .
```

6. Choose Vencord Location → `%USERPROFILE%\Vencord\dist` in Vesktop developer settings. Restart, enable `FrameBlendingVesktop`, and test an entire-screen share at 720p60. Verify `Plugin ready`, `Preflight`, `Direct output`, receiver video/audio, and cleanup on stopping.

If the plugin cannot see the shared renderer bridge or the setup fails, normal sharing should remain active; report build or runtime incompatibilities. This source recipe does not make a standalone packaged app. For a distributable binary of modified upstream projects, the corresponding full upstream source versions, local modifications and licenses must be included or offered in accordance with their licenses.
