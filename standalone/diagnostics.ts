/* SPDX-License-Identifier: GPL-3.0-or-later */
export interface CaptureReport {
    version: string;
    target: number;
    requestedOutput: number;
    surface: string;
    audioTracks: number;
    samples: Array<{ method: string; measured?: number; error?: string; inputFps?: number; timestampFps?: number | null; negotiatedFps?: number; capabilityMaxFps?: number | null; width?: number; height?: number; frames?: number; durationMs?: number; warmupMs?: number; complete?: boolean; intervalFps?: number[]; processorTotal?: number | null; processorDiscarded?: number | null; processorTotalFps?: number | null; processorDropPct?: number | null; arrivalGapMs?: { count: number; mean: number | null; p95: number | null; max: number | null }; constraints?: { ideal?: number; max?: number }; probeMode?: string; rejectedTimestamps?: number; dimensions?: { width: { max: number }; height: { max: number } }; outputCandidate?: number | null }>;
    status: "probing" | "active" | "fallback";
    reason: string;
    output?: number;
    method?: string;
    originalWidth?: number;
    originalHeight?: number;
    captureWidth?: number;
    captureHeight?: number;
    scaledCapture?: boolean;
}
// Local-only state. Track identity stays in memory and is never serialized.
export interface LiveReport {
    inputFps: number;
    outputFps: number;
    framesPerBlend: number;
    skippedBuckets: number;
    processorDiscarded: number | null;
    processorDropPct: number | null;
    backend: string;
    bufferSizeRequested: number;
    outputGapMs: { p95: number | null; max: number | null };
    [key: string]: unknown;
}
let sessionOwner: MediaStreamTrack | undefined;
let captureReport: CaptureReport | undefined;
let liveReport: LiveReport | undefined;
let updatedAt: number | undefined;
let history: Array<{ at: number; input: number; output: number; skipped: number; dropped: number | null }> = [];
export function resetStreamDiagnostics() {
    sessionOwner = undefined;
    captureReport = undefined;
    liveReport = undefined;
    updatedAt = undefined;
    history = [];
}
export function finishStreamDiagnostics(raw: MediaStreamTrack) {
    if (sessionOwner === raw) resetStreamDiagnostics();
}
export function publishLiveStats(raw: MediaStreamTrack, stats: LiveReport) {
    if (sessionOwner !== raw || raw.readyState !== "live") return;
    liveReport = stats;
    updatedAt = Date.now();
    history.push({ at: updatedAt, input: stats.inputFps, output: stats.outputFps, skipped: stats.skippedBuckets, dropped: stats.processorDiscarded });
    history = history.filter(s => s.at >= Date.now() - 60000).slice(-21);
}
export function getStreamDiagnostics() {
    if (!sessionOwner || sessionOwner.readyState !== "live" || !captureReport) return null;
    return { capture: captureReport, live: liveReport, updatedAt, history: history.slice() };
}

let panel: HTMLDivElement | undefined;
let owner: MediaStreamTrack | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
export function clearDiagnostics() {
    panel?.remove();
    panel = undefined;
    owner = undefined;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
}
export function publishDiagnostics(report: CaptureReport, visible: boolean, raw: MediaStreamTrack) {
    console.info("[FrameBlending standalone] Diagnostics", JSON.stringify(report));
    if (sessionOwner !== raw) {
        if (report.status !== "probing") return;
        resetStreamDiagnostics();
        sessionOwner = raw;
    }
    captureReport = { ...report, samples: report.samples.map(s => ({ ...s })) };
    if (!visible || raw.readyState !== "live") return;
    if (owner !== raw) {
        clearDiagnostics();
        owner = raw;
        timer = setInterval(() => { if (raw.readyState !== "live") clearDiagnostics(); }, 500);
    }
    // The existing live engine overlay takes over when blending is active.
    if (report.status === "active") { clearDiagnostics(); return; }
    if (!panel) {
        panel = document.createElement("div");
        Object.assign(panel.style, { position: "fixed", top: "12px", right: "12px", zIndex: "10001", padding: "10px", borderRadius: "6px", background: "#20242e", color: "#fff", font: "12px system-ui", whiteSpace: "pre-line", maxWidth: "360px" });
        document.body.appendChild(panel);
    }
    const snapshot = JSON.stringify(report, null, 2);
    const label = document.createElement("div");
    label.textContent = "FrameBlending 0.1.1-exp.2 · " + report.status.toUpperCase() + "\n" + report.reason + "\n" + report.samples.map(s => s.method + ": " + (s.measured == null ? s.error ?? "?" : s.measured + " FPS")).join("\n");
    const copy = document.createElement("button");
    copy.textContent = "Copy diagnostics";
    copy.onclick = () => { void navigator.clipboard.writeText(snapshot).then(() => { copy.textContent = "Copied"; }, () => { copy.textContent = "Copy failed; see console"; }); };
    const close = document.createElement("button");
    close.textContent = "Hide";
    close.onclick = clearDiagnostics;
    panel.replaceChildren(label, copy, close);
}
