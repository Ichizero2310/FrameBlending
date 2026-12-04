/* SPDX-License-Identifier: GPL-3.0-or-later */
export function normalizeBuffer(value) { return [4, 8, 16].includes(value) ? value : 8; }
export function summarizeIntervals(values) {
    const sorted = values.filter(v => Number.isFinite(v) && v >= 0).sort((a,b) => a-b);
    if (!sorted.length) return { count: 0, mean: null, p95: null, max: null };
    const round = n => Math.round(n * 100) / 100;
    return { count: sorted.length, mean: round(sorted.reduce((a,b)=>a+b,0)/sorted.length), p95: round(sorted[Math.ceil(sorted.length * .95)-1]), max: round(sorted[sorted.length-1]) };
}
export function dropPercent(discarded, total) {
    if (!Number.isFinite(discarded) || !Number.isFinite(total) || total <= 0 || discarded < 0 || discarded > total) return null;
    return Math.round(1000 * discarded / total) / 10;
}
