export function selectOutput(measured, requested, adaptive30) {
    if (!Number.isFinite(measured) || !Number.isFinite(requested) || requested <= 0) return null;
    if (measured >= Math.max(60, requested * 1.35)) return requested;
    if (adaptive30 && requested > 30 && measured >= 54) return 30;
    return null;
}

/* Window-only experimental capture profiles, in preferred order. */
export function windowCaptureProfiles(target, width, height) {
    const profiles = [
        { method: "window-direct-max", clone: false, frameRate: { max: target } },
        { method: "window-direct-ideal-max", clone: false, frameRate: { ideal: target, max: target } },
        { method: "window-direct-ideal", clone: false, frameRate: { ideal: target } },
        { method: "window-clone-max", clone: true, frameRate: { max: target } }
    ];
    // Preserve the native size before making a lower-resolution attempt.
    // Never upscale or impose a different aspect ratio on narrow/ultrawide windows.
    if (Number.isFinite(width) && width >= 2 && Number.isFinite(height) && height > 720) {
        const scaledWidth = Math.max(2, Math.floor(width * 720 / height / 2) * 2);
        profiles.push({ method: "window-direct-720p", clone: false, frameRate: { ideal: target, max: target }, dimensions: { width: { max: scaledWidth }, height: { max: 720 } } });
    }
    return profiles;
}
// Only monotonic, finite media timestamps count as new observed frames.
// This cannot detect identical pixels with different timestamps.
export function isNewTimestamp(timestamp, previous) {
    return Number.isFinite(timestamp) && (previous === undefined || timestamp > previous);
}
// Experimental window path: prefer requested output over adaptive 30.
// A deferred adaptive candidate must be re-probed, not selected from stale data.
export function shouldDeferAdaptive(choice, requested, retry) {
    return !retry && requested > 30 && choice === 30;
}
// Do not approve a rate based on a short burst or a fast timestamp clock.
export function stableProbeRate(inputFps, timestampFps, intervalFps, complete) {
    if (!complete || !Number.isFinite(inputFps) || intervalFps.length !== 2 || intervalFps.some(v => !Number.isFinite(v) || v < 0)) return 0;
    return Math.max(0, Math.min(inputFps, ...intervalFps, ...(Number.isFinite(timestampFps) ? [timestampFps] : [])));
}
