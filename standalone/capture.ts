/* SPDX-License-Identifier: GPL-3.0-or-later */
import { createBlendedStream } from "./engine";
import { publishDiagnostics, type CaptureReport } from "./diagnostics";
import { selectOutput } from "./policy.mjs";

export interface BlendConfig { captureFps: number; strength: number; mode: "Even" | "Soft"; backend: "Auto" | "WebGL2" | "Canvas2D"; showMonitor: boolean; adaptive30: boolean; bufferSize: number; reuseTexture: boolean; }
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

async function measureCapture(track: MediaStreamTrack, owner: MediaStreamTrack, stillEnabled: () => boolean) {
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
            if (!stillEnabled() || owner.readyState !== "live" || track.readyState !== "live") cancel();
        }, 100);
        try {
            while (performance.now() - start < SAMPLE_MS && owner.readyState === "live" && stillEnabled()) {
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
    const requestedOutput = Math.min(60, Math.max(1, before.frameRate || 30));
    const target = [120, 180, 240, 360, 480].includes(config.captureFps) ? config.captureFps : 240;
    const report: CaptureReport = { version: "0.9.4", target, requestedOutput, surface: before.displaySurface ?? "unknown", audioTracks: stream.getAudioTracks().length, samples: [], status: "probing", reason: "Measuring approved display track" };
    let candidate: MediaStreamTrack | undefined;
    let committed = false;
    const emit = () => { if (stillEnabled()) publishDiagnostics(report, config.showMonitor, raw); };
    emit();
    try {
        // Change the already approved track directly first. A clone cannot raise the physical source rate by itself.
        // No new capture request, source enumeration, source-ID guessing or picker bypass.
        for (const method of ["approved-track", "approved-clone"] as const) {
            if (!stillEnabled() || raw.readyState !== "live") break;
            if (method === "approved-clone") {
                await raw.applyConstraints(previous);
                candidate = raw.clone();
            } else candidate = raw;
            try {
                // Explicitly replace the original quality wrapper's frame-rate cap.
                await candidate.applyConstraints({ ...previous, frameRate: { ideal: target, max: target } });
                const stats = await measureCapture(candidate, raw, stillEnabled);
                const measured = Math.min(stats.inputFps, stats.timestampFps ?? stats.inputFps);
                const choice = selectOutput(measured, requestedOutput, config.adaptive30);
                report.samples.push({ method, ...stats, measured });
                console.info("[FrameBlending standalone] Preflight", JSON.stringify({ method, ...stats, output: requestedOutput, measured, surface: report.surface }));
                if (choice && stillEnabled() && raw.readyState === "live" && candidate.readyState === "live") {
                    const result = createBlendedStream(stream, candidate, choice, before.height ?? 720, raw.contentHint,
                        config.mode, Number.isFinite(config.strength) ? Math.max(0, Math.min(100, config.strength)) : 100,
                        config.backend, { retainOriginalVideo: true, cloneInput: false, showMonitor: config.showMonitor, bufferSize: config.bufferSize, reuseTexture: config.reuseTexture });
                    committed = true;
                    report.status = "active";
                    report.reason = "Blended output started; see Live stats for sustained rate";
                    report.output = choice;
                    report.method = method;
                    emit();
                    console.info("[FrameBlending standalone] Direct output", { measured, output: choice, audioTracks: result.getAudioTracks().length });
                    return result;
                }
            } catch (error) {
                report.samples.push({ method, error: error instanceof Error ? error.name : "UnknownError" });
            } finally {
                if (!committed && candidate !== raw) candidate?.stop();
            }
            candidate = undefined;
            emit();
        }
        report.status = "fallback";
        report.reason = "Insufficient measured capture FPS or capture ended";
        return stream;
    } catch (error) {
        report.status = "fallback";
        report.reason = error instanceof Error ? error.name : "UnknownError";
        return stream;
    } finally {
        if (!committed) {
            if (candidate !== raw) candidate?.stop();
            if (raw.readyState === "live") {
                try { await raw.applyConstraints(previous); } catch { report.reason += "; restore constraints failed"; }
            }
            emit();
            console.info("[FrameBlending standalone] Normal stream retained", JSON.stringify(report));
        }
    }
}
