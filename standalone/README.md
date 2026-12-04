# FrameBlendingForDiscord — v0.1.0

**An unofficial Vencord plugin designed specifically for Vesktop on Windows. Official Discord Desktop and browser Discord are not supported.**

The v0.9.5d development snapshot is the v0.1.0 release baseline. Only version labels and documentation changed; the capture and blending algorithms are unchanged. Historical development notes below retain their original version identifiers. See the [installation guide](../README.md).

Windows stock Vesktop. Download the successful CI artifact, extract it, select dist in Vesktop Developer Settings > Vencord Location, restart and enable FrameBlendingVesktop. No v0.8, Node.js, Git, pnpm or separate bridge on the user's computer.

As in v0.9.3, the plugin first tries applying higher frame-rate constraints directly to the approved display track, then tries an approved clone. Neither method guarantees a higher physical capture rate. No source-ID recapture or automatic source selection. The stock Vesktop picker returns the selected source ID to its own main-process handler, but a supported way for a Vencord plugin to receive that ID has not been established. Legacy high-FPS capture is not implemented in this experiment.

At 60 FPS output, measured capture must reach 81 FPS. Optional Adaptive 30 setting permits 30 FPS output when measured capture is at least 54 FPS; this trades temporal output rate for blending and is off by default. Otherwise normal sharing is retained and original constraints restored where possible. An active stream uses the original audio tracks. Stop sharing before changing settings. Show Monitor displays preflight and fallback details and a Copy diagnostics button; active blending uses the existing live stats overlay. The overlay may be visible in whole-screen sharing. Diagnostic report has rates, dimensions, surface category and track counts, not screen titles or source IDs. Verify sustained input/output and receiver audio/video. v0.9.3 tester logs showed 131–133 input FPS and ~60 render FPS during stable intervals. v0.9.4 Windows runtime is not verified. Earlier reported 59 and 17.6 FPS were insufficient for 60 FPS blending.

Inspired by HasteClip. GPL-3.0-or-later. Source archive and upstream revision accompany the CI artifact.

## v0.9.4 engine changes
Capture selection, preflight, output policy and audio lifecycle are unchanged. Standalone uses a separate engine copy so the old installer payload stays unchanged. Live processor queue request 4/8/16 (default 8); Chromium can clamp this value. Larger queues may increase latency and memory. Texture reuse defaults on, with compatibility check and fallback; disable for comparison or if artifacts occur. No synthetic frames, independent output timer or changed blend weights. Bucket scheduling is unchanged to isolate performance changes.

Test 720p60, 240 capture target, Even, 100%, WebGL2, Adaptive 30 off, Show Monitor on. Compare 4 versus 8, then 16 if needed on the same moving scene, restarting sharing between settings. Compare processorDiscarded, processorDropPct, skippedBuckets, outputFps, inputGapMs, arrivalGapMs, outputGapMs, outputBursts and maxSubmitMs for 30 seconds per trial. Output interval means requestFrame call intervals, not viewer delivery. Submit time is CPU wall time, not GPU completion. Burst = interval below half the output period. Verify receiver video/audio and latency. No guarantee of lower drops or 60 FPS.

## v0.9.5 stream UI

Right-click your own active stream tile in Discord's main voice/video view. The native stream-context menu adds FrameBlending with capture/render FPS, frames per blend, dropped frames, output p95 and Copy diagnostics. Values are a snapshot at menu opening; reopen for updated readings. Stale readings are flagged. The engine overlay remains optional; the menu does not require Show Monitor. The blend toggle and quick settings (capture target, buffer, mode, strength) apply to the NEXT share; stop and restart sharing. Other users' streams are not modified. No DOM selector patch or separate Vesktop bridge. No automatic report upload. If clipboard copy fails, see console. The UI is experimental; a permanent toolbar button and live in-menu graph are not implemented yet. Full runtime menu placement and build must be verified. Capture selection and blending algorithm remain as in v0.9.4.


## v0.9.5b UI/UX update

Right-click your own stream and choose FrameBlending Control Center. The old nested submenu is replaced by a Discord modal. It refreshes once per second; the engine produces real samples about every three seconds. Chart retains up to 21 samples from the last 60 seconds for the current session; no invented values or lines across long gaps. Metrics show a dash when unavailable and flag stale data. No overlay required. Advanced settings are collapsed. Presets apply to the NEXT share: Low latency = 120/4/75%, Balanced = 240/8/100%, Quality = 360/8/100%; all use Even/WebGL2, texture reuse on and Adaptive 30 off. Targets are requests only. Copy diagnostics includes history and UI version. Native context menu remains the entry point, no permanent toolbar button yet. Engine and capture files are unchanged from v0.9.5. Runtime UI, keyboard navigation and modal placement need verification on Windows. Full-screen sharing may show this dialog or overlay to viewers.

## v0.9.5c Screen Share Picker

On Windows Vesktop, select a source and find FrameBlending directly below Stream Settings. All existing plugin settings are available, with presets and collapsed advanced options. These controls share the same persisted Vencord settings as Control Center; changes apply to the next share and persist even if the picker is cancelled. The plugin never clicks Go Live or alters the source selection, native audio or quality controls. The scoped DOM integration uses Vesktop's vcd-screen-picker-quality, card and preview classes; if these change or the matching card is ambiguous, the panel is not inserted. Existing plugin settings and stream Control Center remain available. Observer is disconnected and panel removed when disabled. Engine and capture algorithm unchanged. Full runtime integration needs Windows testing; no separate bridge or Vesktop rebuild required.

## v0.9.5d dark theme polish

Fix low-contrast native select popups by explicitly setting scoped color-scheme, foreground and option backgrounds. Discord theme tokens with dark fallbacks are used for fields, buttons and switches; light theme has a separate override. The native select is retained for keyboard accessibility. Both picker and Control Center use the same palette. No changes to capture, blending, presets or settings values. Native popup styling can vary with Electron/Windows, so verify the opened dropdown on Windows. If it still ignores the color scheme, replace only the select UI with a themed custom control in a subsequent revision.
