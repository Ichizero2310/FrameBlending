export function selectOutput(measured, requested, adaptive30) {
    if (!Number.isFinite(measured) || !Number.isFinite(requested) || requested <= 0) return null;
    if (measured >= Math.max(60, requested * 1.35)) return requested;
    if (adaptive30 && requested > 30 && measured >= 54) return 30;
    return null;
}

/* Window-only experimental capture profiles, in preferred order. */
export function windowCaptureProfiles(target) {
    return [
        { method: "window-direct-max", clone: false, frameRate: { max: target } },
        { method: "window-direct-ideal-max", clone: false, frameRate: { ideal: target, max: target } },
        { method: "window-direct-ideal", clone: false, frameRate: { ideal: target } },
        { method: "window-clone-max", clone: true, frameRate: { max: target } }
    ];
}
// Do not approve a rate based on a short burst or a fast timestamp clock.
export function stableProbeRate(inputFps, timestampFps, intervalFps, complete) {
    if (!complete || !Number.isFinite(inputFps) || intervalFps.length !== 2 || intervalFps.some(v => !Number.isFinite(v) || v < 0)) return 0;
    return Math.max(0, Math.min(inputFps, ...intervalFps, ...(Number.isFinite(timestampFps) ? [timestampFps] : [])));
}
