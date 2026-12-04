# FrameBlending v0.9.3 standalone experiment

Windows stock Vesktop. Download the successful CI artifact, extract it, select dist in Vesktop Developer Settings > Vencord Location, restart and enable FrameBlendingVesktop. No v0.8, Node.js, Git, pnpm or separate bridge on the user's computer.

Compared with v0.9.2, the plugin first tries applying higher frame-rate constraints directly to the approved display track, then tries an approved clone. Neither method guarantees a higher physical capture rate. No source-ID recapture or automatic source selection. The stock Vesktop picker returns the selected source ID to its own main-process handler, but a supported way for a Vencord plugin to receive that ID has not been established. Legacy high-FPS capture is not implemented in this experiment.

At 60 FPS output, measured capture must reach 81 FPS. Optional Adaptive 30 setting permits 30 FPS output when measured capture is at least 54 FPS; this trades temporal output rate for blending and is off by default. Otherwise normal sharing is retained and original constraints restored where possible. An active stream uses the original audio tracks. Stop sharing before changing settings. Show Monitor displays preflight and fallback details and a Copy diagnostics button; active blending uses the existing live stats overlay. The overlay may be visible in whole-screen sharing. Diagnostic report has rates, dimensions, surface category and track counts, not screen titles or source IDs. Verify sustained input/output and receiver audio/video. Windows runtime and 120+ FPS are not verified. Earlier reported 59 and 17.6 FPS were insufficient for 60 FPS blending.

Inspired by HasteClip. GPL-3.0-or-later. Source archive and upstream revision accompany the CI artifact.
