export function selectOutput(measured, requested, adaptive30) {
    if (!Number.isFinite(measured) || !Number.isFinite(requested) || requested <= 0) return null;
    if (measured >= Math.max(60, requested * 1.35)) return requested;
    if (adaptive30 && requested > 30 && measured >= 54) return 30;
    return null;
}
