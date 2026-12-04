export function normalizeBuffer(value: number | undefined): number;
export function summarizeIntervals(values: number[]): { count: number; mean: number | null; p95: number | null; max: number | null };
export function dropPercent(discarded: number | null, total: number | null): number | null;
