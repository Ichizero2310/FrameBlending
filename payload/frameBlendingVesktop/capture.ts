/* SPDX-License-Identifier: GPL-3.0-or-later */
import { createBlendedStream } from "./engine";

export interface BlendConfig { captureFps: number; strength: number; mode: "Even" | "Soft"; backend: "Auto" | "WebGL2" | "Canvas2D"; retainOriginalVideo: boolean; cloneInput: boolean; preflight: boolean; showMonitor: boolean; }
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

export async function tryDirectBlend(stream: MediaStream, raw: MediaStreamTrack, sourceId: string,
    quality: { resolution: number; frameRate: number }, config: BlendConfig, stillEnabled: () => boolean) {
    let legacy: MediaStream | undefined;
    let result: MediaStream | undefined;
    const target = [120, 180, 240, 360, 480].includes(config.captureFps ?? 240) ? config.captureFps ?? 240 : 240;
    const strength = typeof config.strength === "number" && Number.isFinite(config.strength)
        ? Math.max(0, Math.min(100, config.strength)) : 100;
    const mode = config.mode === "Soft" ? "Soft" : "Even";
    const backend = config.backend === "WebGL2" || config.backend === "Canvas2D" ? config.backend : "Auto";
    try {
        if (!stillEnabled() || !sourceId.startsWith("screen:")) throw new Error("This test supports entire screen only");
        legacy = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
            chromeMediaSource: "desktop", chromeMediaSourceId: sourceId, maxFrameRate: target
        } } } as unknown as MediaStreamConstraints);
        const input = legacy.getVideoTracks()[0];
        if (!input || raw.readyState !== "live") throw new Error("Source ended");
        try { await input.applyConstraints({ frameRate: { ideal: target, max: target } }); }
        catch { console.warn("[FrameBlending v0.9] capture constraints rejected; using negotiated rate"); }
        if (raw.readyState !== "live" || input.readyState !== "live") throw new Error("Source ended");
        console.log("[FrameBlending v0.9] Legacy input", JSON.stringify({ requested: target, ...describeTrack(input) }));
        if (config.preflight === true) {
            console.log("[FrameBlending v0.9] Preflight", JSON.stringify(await measureCapture(input, raw)));
            if (raw.readyState !== "live" || input.readyState !== "live") throw new Error("Source ended during preflight");
        }
        if (!stillEnabled()) throw new Error("Plugin disabled during setup");
        const options = { retainOriginalVideo: config.retainOriginalVideo !== false, cloneInput: config.cloneInput === true, showMonitor: config.showMonitor === true };
        result = createBlendedStream(stream, input, quality.frameRate, quality.resolution, raw.contentHint, mode, strength, backend, options);
        // Original video is never included in the returned stream. Keep it only for the opt-in comparison.
        // Cleanup stops it when the blended stream ends.
        if (!options.retainOriginalVideo) raw.stop();
        console.log("[FrameBlending v0.9] Direct output", JSON.stringify({
            outputVideoTracks: result.getVideoTracks().length, originalAudioTracks: result.getAudioTracks().length,
            targetOutputFps: Math.min(60, quality.frameRate), resolution: quality.resolution, ...options
        }));
        return result;
    } catch (e) {
        // Before replacement, the original stream is still usable. No retry or hidden source selection.
        legacy?.getTracks().forEach(t => t.stop());
        console.warn("[FrameBlending v0.9] Setup failed; normal stream retained", e instanceof Error ? e.name : "UnknownError");
        return stream;
    }
}

