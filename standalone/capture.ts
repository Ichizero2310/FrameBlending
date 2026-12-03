/* SPDX-License-Identifier: GPL-3.0-or-later */
import { createBlendedStream } from "./engine";

export interface BlendConfig { captureFps: number; strength: number; mode: "Even" | "Soft"; backend: "Auto" | "WebGL2" | "Canvas2D"; showMonitor: boolean; }
const SAMPLE_MS = 3000;

type ProbeFrame = { timestamp: number; close(): void };
type ProcessorConstructor = new (options: { track: MediaStreamTrack; maxBufferSize: number }) => {
    readable: ReadableStream<ProbeFrame>;
};

function describeTrack(track: MediaStreamTrack) {
    const { width, height, frameRate } = track.getSettings();
    let cap: number | undefined;
    try { cap = track.getCapabilities().frameRate?.max; } catch { /* optional */ }
    return { width, height, negotiatedFps: frameRate, capabilityMaxFps: cap ?? null };
}

async function measureCapture(track: MediaStreamTrack, owner: MediaStreamTrack) {
    const Processor = (globalThis as unknown as { MediaStreamTrackProcessor?: ProcessorConstructor }).MediaStreamTrackProcessor;
    if (!Processor) throw new Error("MediaStreamTrackProcessor unavailable");
    const clone = track.clone();
    try {
        const reader = new Processor({ track: clone, maxBufferSize: 4 }).readable.getReader();
        let count = 0;
        let first: number | undefined;
        let last: number | undefined;
        const start = performance.now();
        const cancel = () => { void reader.cancel().catch(() => {}); };
        const timeout = setTimeout(cancel, SAMPLE_MS);
        const watchdog = setInterval(() => {
            if (owner.readyState !== "live" || track.readyState !== "live") cancel();
        }, 100);
        try {
            while (performance.now() - start < SAMPLE_MS && owner.readyState === "live") {
                const { value, done } = await reader.read();
                if (done || !value) break;
                try {
                    if (first === undefined) first = value.timestamp;
                    last = value.timestamp;
                    count++;
                } finally { value.close(); }
            }
        } finally {
            clearTimeout(timeout);
            clearInterval(watchdog);
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
        const elapsed = performance.now() - start;
        const round = (n: number) => Math.round(n * 10) / 10;
        return {
            ...describeTrack(track),
            frames: count,
            durationMs: Math.round(elapsed),
            inputFps: round(count * 1000 / Math.max(1, elapsed)),
            timestampFps: first !== undefined && last !== undefined && last > first
                ? round((count - 1) * 1e6 / (last - first)) : null
        };
    } finally { clone.stop(); }
}


export async function blendApprovedStream(stream: MediaStream, config: BlendConfig, stillEnabled: () => boolean): Promise<MediaStream> {
    const raw = stream.getVideoTracks()[0];
    if (!raw || raw.readyState !== "live" || !stillEnabled()) return stream;
    const before = raw.getSettings();
    const previous = raw.getConstraints();
    const output = Math.min(60, Math.max(1, before.frameRate || 30));
    const target = [120, 180, 240, 360, 480].includes(config.captureFps) ? config.captureFps : 240;
    let candidate: MediaStreamTrack | undefined;
    let committed = false;
    try {
        // Clone only the already approved track. No new source IDs, picker bypass or second capture request.
        candidate = raw.clone();
        await candidate.applyConstraints({ ...previous, frameRate: { ideal: target, max: target } });
        const stats = await measureCapture(candidate, raw);
        const measured = Math.min(stats.inputFps, stats.timestampFps ?? stats.inputFps);
        console.info("[FrameBlending standalone] Preflight", JSON.stringify({ ...stats, output, measured, surface: before.displaySurface }));
        if (measured < Math.max(60, output * 1.35) || !stillEnabled() || raw.readyState !== "live" || candidate.readyState !== "live") {
            console.info("[FrameBlending standalone] Normal stream retained");
            return stream;
        }
        const result = createBlendedStream(stream, candidate, output, before.height ?? 720, raw.contentHint,
            config.mode, Number.isFinite(config.strength) ? Math.max(0, Math.min(100, config.strength)) : 100,
            config.backend, { retainOriginalVideo: true, cloneInput: false, showMonitor: config.showMonitor });
        committed = true;
        console.info("[FrameBlending standalone] Direct output", { measured, output, audioTracks: result.getAudioTracks().length });
        return result;
    } catch (error) {
        console.warn("[FrameBlending standalone] Setup failed", error instanceof Error ? error.name : "UnknownError");
        return stream;
    } finally {
        if (!committed && candidate) {
            candidate.stop();
            // Clones can share a source; restore original constraints on fallback.
            if (raw.readyState === "live") {
                try { await raw.applyConstraints(previous); } catch { console.warn("[FrameBlending standalone] Restore constraints failed"); }
            }
        }
    }
}
