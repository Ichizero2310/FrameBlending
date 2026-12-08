export function selectOutput(measured: number, requested: number, adaptive30: boolean): number | null;
export interface CaptureProfile { method: string; clone: boolean; frameRate: { ideal?: number; max?: number }; dimensions?: { width: { max: number }; height: { max: number } }; retry?: boolean }
export function windowCaptureProfiles(target: number, width?: number, height?: number): CaptureProfile[];
export function isNewTimestamp(timestamp: number, previous: number | undefined): boolean;
export function shouldDeferAdaptive(choice: number | null, requested: number, retry?: boolean): boolean;
export function stableProbeRate(inputFps: number, timestampFps: number | null, intervalFps: number[], complete: boolean): number;
