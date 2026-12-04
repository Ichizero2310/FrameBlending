export function selectOutput(measured: number, requested: number, adaptive30: boolean): number | null;
export function windowCaptureProfiles(target: number): Array<{ method: string; clone: boolean; frameRate: { ideal?: number; max?: number } }>;
export function stableProbeRate(inputFps: number, timestampFps: number | null, intervalFps: number[], complete: boolean): number;
