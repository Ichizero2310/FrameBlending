/* SPDX-License-Identifier: GPL-3.0-or-later */
import { createBlendedStream } from "./engine";
import { publishDiagnostics, type CaptureReport } from "./diagnostics";
import { selectOutput, stableProbeRate, windowCaptureProfiles, isNewTimestamp, shouldDeferAdaptive, type CaptureProfile } from "./policy.mjs";
import { dropPercent, summarizeIntervals } from "./timing.mjs";

export interface BlendConfig { captureFps: number; strength: number; mode: "Even" | "Soft"; backend: "Auto" | "WebGL2" | "Canvas2D"; showMonitor: boolean; adaptive30: boolean; bufferSize: number; reuseTexture: boolean; }
const SAMPLE_MS = 3000;

type ProbeFrame = { timestamp: number; close(): void };
type ProcessorConstructor = new (options: { track: MediaStreamTrack; maxBufferSize: number }) => {
    readable: ReadableStream<ProbeFrame>;
    readonly totalFrames?: number;
    readonly discardedFrames?: number;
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



// Only Window Capture uses this direct probe. No hidden extra clone.
// Chromium's processor readable cancellation detaches the reader, not the track.
// Always verify readyState before handing the original track to the engine.
async function measureWindowCapture(track: MediaStreamTrack, owner: MediaStreamTrack, stillEnabled: () => boolean) {
    const Processor = (globalThis as unknown as { MediaStreamTrackProcessor?: ProcessorConstructor }).MediaStreamTrackProcessor;
    if (!Processor) throw new Error("MediaStreamTrackProcessor unavailable");
    const warmupMs = 500, intervalMs = 1500, sampleMs = intervalMs * 2;
    const processor = new Processor({ track, maxBufferSize: 8 });
    const reader = processor.readable.getReader();
    const start = performance.now(), sampleStart = start + warmupMs, deadline = sampleStart + sampleMs;
    let first: number | undefined, last: number | undefined, prevArrival: number | undefined;
    let count = 0, rejectedTimestamps = 0, complete = false, naturalEnd = false;
    const intervalCounts = [0, 0], gaps: number[] = [];
    let totalStart: number | undefined, discardedStart: number | undefined;
    let totalEnd: number | undefined, discardedEnd: number | undefined;
    const live = () => stillEnabled() && owner.readyState === "live" && track.readyState === "live";
    const cancel = () => { void reader.cancel().catch(() => {}); };
    const warmup = setTimeout(() => {
        totalStart = processor.totalFrames;
        discardedStart = processor.discardedFrames;
    }, warmupMs);
    const timeout = setTimeout(() => {
        totalEnd = processor.totalFrames; discardedEnd = processor.discardedFrames;
        complete = live(); cancel();
    }, warmupMs + sampleMs);
    const watchdog = setInterval(() => { if (!live()) cancel(); }, 100);
    try {
        while (live() && performance.now() < deadline) {
            const { value, done } = await reader.read();
            if (done || !value) { naturalEnd = !complete; break; }
            try {
                const now = performance.now();
                if (now < sampleStart || now >= deadline) continue;
                if (!isNewTimestamp(value.timestamp, last)) { rejectedTimestamps++; continue; }
                if (first === undefined) first = value.timestamp;
                last = value.timestamp;
                if (prevArrival !== undefined) gaps.push(now - prevArrival);
                prevArrival = now;
                count++;
                intervalCounts[Math.min(1, Math.floor((now - sampleStart) / intervalMs))]++;
            } finally { value.close(); }
        }
        if (!naturalEnd && live() && performance.now() >= deadline) complete = true;
    } finally {
        clearTimeout(warmup); clearTimeout(timeout); clearInterval(watchdog);
        totalEnd ??= processor.totalFrames; discardedEnd ??= processor.discardedFrames;
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
    const round = (n: number) => Math.round(n * 10) / 10;
    const delta = (a: number | undefined, b: number | undefined) =>
        a !== undefined && b !== undefined && b >= a ? b - a : null;
    const total = delta(totalStart, totalEnd), discarded = delta(discardedStart, discardedEnd);
    const inputFps = round(count * 1000 / sampleMs);
    const timestampFps = first !== undefined && last !== undefined && last > first
        ? round((count - 1) * 1e6 / (last - first)) : null;
    const intervalFps = intervalCounts.map(n => round(n * 1000 / intervalMs));
    complete = complete && live();
    return {
        ...describeTrack(track), frames: count, rejectedTimestamps, durationMs: sampleMs, warmupMs, complete,
        inputFps, timestampFps, intervalFps, processorTotal: total, processorDiscarded: discarded,
        processorTotalFps: total === null ? null : round(total * 1000 / sampleMs),
        processorDropPct: dropPercent(discarded, total), arrivalGapMs: summarizeIntervals(gaps),
        measured: stableProbeRate(inputFps, timestampFps, intervalFps, complete)
    };
}

export async function blendApprovedStream(stream: MediaStream, config: BlendConfig, stillEnabled: () => boolean): Promise<MediaStream> {
    const raw = stream.getVideoTracks()[0];
    if (!raw || raw.readyState !== "live" || !stillEnabled()) return stream;
    const before = raw.getSettings();
    const previous = raw.getConstraints();
    const requestedOutput = Math.min(60, Math.max(1, before.frameRate || 30));
    const target = [120, 180, 240, 360, 480].includes(config.captureFps) ? config.captureFps : 240;
    const report: CaptureReport = { version: "0.1.1-exp.2", target, requestedOutput, surface: before.displaySurface ?? "unknown", audioTracks: stream.getAudioTracks().length, samples: [], status: "probing", reason: "Measuring approved display track" };
    let candidate: MediaStreamTrack | undefined;
    let committed = false;
    const emit = () => { if (stillEnabled()) publishDiagnostics(report, config.showMonitor, raw); };
    emit();
    try {
        // Change the already approved track directly first. A clone cannot raise the physical source rate by itself.
        // No new capture request, source enumeration, source-ID guessing or picker bypass.
        const isWindow = before.displaySurface === "window";
        const profiles: CaptureProfile[] = isWindow ? windowCaptureProfiles(target, before.width, before.height) : [
            { method: "approved-track", clone: false, frameRate: { ideal: target, max: target } },
            { method: "approved-clone", clone: true, frameRate: { ideal: target, max: target } }
        ];
        let adaptiveCandidate: { profile: CaptureProfile; measured: number } | undefined;
        report.originalWidth = before.width;
        report.originalHeight = before.height;
        for (let i = 0; i < profiles.length; i++) {
            const profile = profiles[i];
            const { method } = profile;
            if (!stillEnabled() || raw.readyState !== "live") break;
            report.reason = "Measuring " + method;
            emit();
            if (profile.clone) {
                await raw.applyConstraints(previous);
                candidate = raw.clone();
            } else candidate = raw;
            try {
                await candidate.applyConstraints({ ...previous, ...profile.dimensions, frameRate: profile.frameRate });
                const stats = isWindow ? await measureWindowCapture(candidate, raw, stillEnabled)
                    : await measureCapture(candidate, raw, stillEnabled);
                const measured = "measured" in stats ? stats.measured : Math.min(stats.inputFps, stats.timestampFps ?? stats.inputFps);
                const choice = selectOutput(measured, requestedOutput, config.adaptive30);
                report.samples.push({ method, ...stats, measured, constraints: profile.frameRate, dimensions: profile.dimensions, probeMode: isWindow ? "direct" : "legacy-clone", outputCandidate: choice });
                console.info("[FrameBlending standalone] Preflight", JSON.stringify({ method, ...stats, output: requestedOutput, measured, surface: report.surface }));
                const defer = isWindow && shouldDeferAdaptive(choice, requestedOutput, profile.retry);
                if (defer && (!adaptiveCandidate
                    || (!!adaptiveCandidate.profile.dimensions && !profile.dimensions)
                    || (!!adaptiveCandidate.profile.dimensions === !!profile.dimensions && measured > adaptiveCandidate.measured))) {
                    adaptiveCandidate = { profile, measured };
                }
                if (choice && !defer && stillEnabled() && raw.readyState === "live" && candidate.readyState === "live") {
                    const result = createBlendedStream(stream, candidate, choice, before.height ?? 720, raw.contentHint,
                        config.mode, Number.isFinite(config.strength) ? Math.max(0, Math.min(100, config.strength)) : 100,
                        config.backend, { retainOriginalVideo: true, cloneInput: false, showMonitor: config.showMonitor, bufferSize: config.bufferSize, reuseTexture: config.reuseTexture });
                    committed = true;
                    report.status = "active";
                    report.reason = "Blended output started; see Live stats for sustained rate";
                    report.output = choice;
                    report.method = method;
                    report.captureWidth = stats.width;
                    report.captureHeight = stats.height;
                    report.scaledCapture = !!profile.dimensions;
                    if (profile.dimensions) report.reason += "; lower-resolution capture selected";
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
            if (isWindow && i === profiles.length - 1 && adaptiveCandidate && !profile.retry && stillEnabled() && raw.readyState === "live") {
                profiles.push({ ...adaptiveCandidate.profile, method: adaptiveCandidate.profile.method + "-adaptive-recheck", retry: true });
            }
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
