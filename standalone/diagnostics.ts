/* SPDX-License-Identifier: GPL-3.0-or-later */
export interface CaptureReport {
    version: string;
    target: number;
    requestedOutput: number;
    surface: string;
    audioTracks: number;
    samples: Array<{ method: string; measured?: number; error?: string; inputFps?: number; timestampFps?: number | null; negotiatedFps?: number; capabilityMaxFps?: number | null; width?: number; height?: number; frames?: number; durationMs?: number }>;
    status: "probing" | "active" | "fallback";
    reason: string;
    output?: number;
    method?: string;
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
    label.textContent = "FrameBlending 0.9.3 · " + report.status.toUpperCase() + "\n" + report.reason + "\n" + report.samples.map(s => s.method + ": " + (s.measured == null ? s.error ?? "?" : s.measured + " FPS")).join("\n");
    const copy = document.createElement("button");
    copy.textContent = "Copy diagnostics";
    copy.onclick = () => { void navigator.clipboard.writeText(snapshot).then(() => { copy.textContent = "Copied"; }, () => { copy.textContent = "Copy failed; see console"; }); };
    const close = document.createElement("button");
    close.textContent = "Hide";
    close.onclick = clearDiagnostics;
    panel.replaceChildren(label, copy, close);
}
