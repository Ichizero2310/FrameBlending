/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2023 Vendicated and Vencord contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@vencord/types/utils";
import { FluxDispatcher } from "@vencord/types/webpack/common";
import { currentSettings } from "renderer/components/ScreenSharePicker";
import { State } from "renderer/settings";
import { isLinux, isWindows } from "renderer/utils";

import { addPatch } from "./shared";
import { blendedTracks, createBlendedStream } from "./frameBlending";

const logger = new Logger("VesktopStreamFixes");

const PRESET_CUSTOM = 3;

// resolution 0 means source resolution
function getStreamQuality() {
    const { resolution = "720", frameRate = "30" } = State.store.screenshareQuality ?? {};
    return { resolution: Number(resolution), frameRate: Number(frameRate) };
}

function getTrackConstraints(resolution: number, frameRate: number): MediaTrackConstraints {
    const constraints: MediaTrackConstraints = { frameRate: { ideal: frameRate, max: frameRate } };
    if (resolution) {
        constraints.width = { max: Math.round((resolution * 16) / 9) };
        constraints.height = { max: resolution };
    }
    return constraints;
}

// Roughly matches Discord's native 9Mbps for 1080p60, scaled by pixel rate
function getMaxBitrate(width: number, height: number, frameRate: number) {
    return Math.round(Math.min(Math.max(width * height * frameRate * 0.08, 3.5e6), 20e6));
}

// conn is the web MediaEngine's connection
function applyStreamQuality(conn: any, track: MediaStreamTrack) {
    const { resolution, frameRate } = getStreamQuality();
    const settings = track.getSettings();

    const width = settings.width ?? Math.round((resolution * 16) / 9);
    const height = settings.height ?? resolution;
    const size = { width, height, framerate: frameRate };
    const bitrateMax = getMaxBitrate(width, height, frameRate);

    conn.videoQualityManager.setGoliveQuality({ capture: size, encode: size, bitrateMax });

    const params = conn.videoStreamParameters.find((p: any) => p.quality === 100) ?? conn.videoStreamParameters[0];
    if (params) {
        params.maxResolution = resolution
            ? { type: "fixed", width: Math.round((resolution * 16) / 9), height: resolution }
            : { type: "source", width: 0, height: 0 };
    }

    logger.info("Applied stream quality", { width, height, frameRate, bitrateMax, track: settings });
}

addPatch({
    patches: [
        {
            // Web MediaEngine connection
            find: "BaseWebRTCConnection.updateVideoQuality",
            replacement: [
                {
                    // Discord derives quality from the track's constraints, ignoring frame rate and using a fixed bitrate
                    match: /(setDesktopInput=(\i)=>\{if\(null!=\2\)\{)let.{0,350}?this\.videoQualityManager\.setGoliveQuality\(\{encode:\i,capture:\i,bitrateMax:\i\}\)/,
                    replace: "$1$self.applyStreamQuality(this,$2.stream.getVideoTracks()[0])"
                },
                {
                    // Changing quality of an ongoing stream, e.g. via the Stream Settings context menu
                    match: /((\i)=this\.desktopInputPool\.get\((\i)\.desktopDescription\.id\);if\(null==\2\))return;/,
                    replace: "$1return $self.updateOngoingStream(this,$3);"
                }
            ]
        },
        {
            // Video quality manager
            find: "getDefaultGoliveQuality(){",
            replacement: {
                // When viewers want a smaller resolution, Discord lowers the bitrate but keeps encoding at the full
                // resolution. Lower the encode resolution too, like the native client does
                match: /(getGoliveQuality\(\i,(\i)\)\{.+?return new \i\(\{encode:)this\.goliveMaxQuality\.encode/,
                replace: "$1$self.scaleEncodeToSinkWants(this.goliveMaxQuality.encode,$2)"
            }
        },
        {
            // Stereo stream audio (sending and receiving) and a higher audio bitrate are behind an experiment
            // Force enable it
            find: 'push("web_screen_share_audio")',
            replacement: {
                match: /\i\.getConfig\(\{location:"RTCConnection"\}\)\.enabled(?=&&\i\.push\("web_screen_share_audio"\))/,
                replace: "true"
            }
        },
        {
            // Stream context menu. The Stream Settings submenu is only shown in the native client
            find: '"stream-settings-audio-enable"',
            replacement: {
                match: /\i\.isPlatformEmbedded(?=\?\(0,\i\.jsx\)\(\i\.\i,\{id:"stream-settings")/,
                replace: "true"
            }
        }
    ],

    applyStreamQuality(conn: any, track: MediaStreamTrack) {
        try {
            applyStreamQuality(conn, track);
        } catch (e) {
            logger.error("Failed to apply stream quality", e);
        }
    },

    scaleEncodeToSinkWants(encode: { width: number; height: number; framerate: number }, sinkPixelCount: number) {
        try {
            const scale = Math.sqrt(sinkPixelCount / (encode.width * encode.height));
            if (!(scale > 0 && scale < 1)) {
                return encode;
            }

            const shortEdge = Math.min(encode.width, encode.height);
            const scaledShortEdge = Math.max(2, Math.floor((shortEdge * scale) / 2) * 2);
            const longEdge = Math.max(encode.width, encode.height);
            const idealLongEdge = (scaledShortEdge * longEdge) / shortEdge;

            // Discord sends only the pixel count. WebRTC fits that area back to the capture
            // aspect ratio, so check which even dimension survives that second rounding.
            const lowerEven = Math.floor(idealLongEdge / 2) * 2;
            const projectedLongEdge = Math.round(Math.sqrt(idealLongEdge * lowerEven));
            const scaledLongEdge = projectedLongEdge === lowerEven ? lowerEven : lowerEven + 2;
            const landscape = encode.width >= encode.height;

            return {
                ...encode,
                width: landscape ? scaledLongEdge : scaledShortEdge,
                height: landscape ? scaledShortEdge : scaledLongEdge
            };
        } catch (e) {
            logger.error("Failed to scale encode to sink wants", e);
        }
    },

    async updateOngoingStream(engine: any, { quality }: { quality?: { resolution: number; frameRate: number } }) {
        try {
            if (!quality) return;

            State.store.screenshareQuality = {
                resolution: String(quality.resolution),
                frameRate: String(quality.frameRate)
            };

            const conns: any[] = [];
            engine.eachConnection((c: any) => c.streamUserId === c.userId && conns.push(c), "stream");

            for (const conn of conns) {
                const track: MediaStreamTrack | undefined = conn.input.getVideoStream()?.getVideoTracks()[0];
                if (!track) continue;

                try {
                    if (blendedTracks.has(track)) {
                        logger.info("FrameBlending: restart sharing to change output resolution/FPS");
                        continue;
                    }
                    await track.applyConstraints(getTrackConstraints(quality.resolution, quality.frameRate));
                    applyStreamQuality(conn, track);
                    conn.updateVideoQuality();
                    conn.handleVideo(conn.input.getVideoStreamId());
                } catch (e) {
                    logger.error("Failed to update stream quality", e);
                }
            }
        } catch (e) {
            logger.error("Failed to update ongoing stream", e);
        }
    }
});

async function getVirtmic() {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioDevice = devices.find(({ label }) => label === "vencord-screen-share");
        return audioDevice?.deviceId;
    } catch {
        return null;
    }
}

// Opt-in capture benchmark. It never replaces the video/audio sent to Discord.
const probeControl = globalThis as typeof globalThis & {
    fbLegacyProbe?: boolean;
    fbBlend?: { captureFps?: number; strength?: number; mode?: "Even" | "Soft"; backend?: "Auto" | "WebGL2" | "Canvas2D"; retainOriginalVideo?: boolean; cloneInput?: boolean; preflight?: boolean; showMonitor?: boolean } | false;
};
const CAPTURE_TARGET = 240;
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

async function runLegacyProbe(raw: MediaStreamTrack, sourceId: string) {
    let legacy: MediaStream | undefined;
    const report: Record<string, unknown> = {
        version: "0.7a", targetFps: CAPTURE_TARGET,
        sourceType: sourceId.split(":")[0],
        note: "Normal stream remains active; extra video-only capture for benchmark."
    };
    try {
        report.baseline = await measureCapture(raw, raw);
        if (raw.readyState !== "live") throw new Error("Original stream ended");
        const constraints = {
            audio: false,
            video: { mandatory: {
                chromeMediaSource: "desktop",
                chromeMediaSourceId: sourceId,
                maxFrameRate: CAPTURE_TARGET
            } }
        } as unknown as MediaStreamConstraints;
        legacy = await navigator.mediaDevices.getUserMedia(constraints);
        const track = legacy.getVideoTracks()[0];
        if (!track || raw.readyState !== "live") throw new Error("Capture ended or no legacy video track");
        report.legacyInitial = describeTrack(track);
        if ((track.getSettings().frameRate ?? 0) < CAPTURE_TARGET) {
            try {
                await track.applyConstraints({ frameRate: { ideal: CAPTURE_TARGET, max: CAPTURE_TARGET } });
                report.applyConstraints = "accepted";
            } catch (e) {
                report.applyConstraints = e instanceof Error ? e.name : "failed";
            }
        } else { report.applyConstraints = "not needed"; }
        report.legacy = await measureCapture(track, raw);
        report.status = raw.readyState === "live" ? "complete" : "stream ended during test";
    } catch (e) {
        // Error name only: do not expose identifiers or source titles.
        report.status = "failed";
        report.error = e instanceof Error ? e.name : "UnknownError";
        if (e instanceof Error && ["Original stream ended", "Capture ended or no legacy video track", "MediaStreamTrackProcessor unavailable"].includes(e.message)) {
            report.reason = e.message;
        }
    } finally {
        legacy?.getTracks().forEach(t => t.stop());
        console.log("[FrameBlending v0.7a]", JSON.stringify(report, null, 2));
    }
}

// Use only the source ID returned by the fresh, user-approved Vesktop picker.
// Keep audio from the original stream; the auxiliary capture requests video only.
async function tryDirectBlend(stream: MediaStream, raw: MediaStreamTrack, sourceId: string,
    quality: { resolution: number; frameRate: number }, config: Exclude<NonNullable<typeof probeControl.fbBlend>, false>) {
    let legacy: MediaStream | undefined;
    let result: MediaStream | undefined;
    const target = [120, 180, 240, 360, 480].includes(config.captureFps ?? 240) ? config.captureFps ?? 240 : 240;
    const strength = typeof config.strength === "number" && Number.isFinite(config.strength)
        ? Math.max(0, Math.min(100, config.strength)) : 100;
    const mode = config.mode === "Soft" ? "Soft" : "Even";
    const backend = config.backend === "WebGL2" || config.backend === "Canvas2D" ? config.backend : "Auto";
    try {
        if (!sourceId.startsWith("screen:")) throw new Error("This test supports entire screen only");
        legacy = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
            chromeMediaSource: "desktop", chromeMediaSourceId: sourceId, maxFrameRate: target
        } } } as unknown as MediaStreamConstraints);
        const input = legacy.getVideoTracks()[0];
        if (!input || raw.readyState !== "live") throw new Error("Source ended");
        try { await input.applyConstraints({ frameRate: { ideal: target, max: target } }); }
        catch { console.warn("[FrameBlending v0.8] capture constraints rejected; using negotiated rate"); }
        if (raw.readyState !== "live" || input.readyState !== "live") throw new Error("Source ended");
        console.log("[FrameBlending v0.8] Legacy input", JSON.stringify({ requested: target, ...describeTrack(input) }));
        if (config.preflight === true) {
            console.log("[FrameBlending v0.8] Preflight", JSON.stringify(await measureCapture(input, raw)));
            if (raw.readyState !== "live" || input.readyState !== "live") throw new Error("Source ended during preflight");
        }
        const options = { retainOriginalVideo: config.retainOriginalVideo !== false, cloneInput: config.cloneInput === true, showMonitor: config.showMonitor === true };
        result = createBlendedStream(stream, input, quality.frameRate, quality.resolution, raw.contentHint, mode, strength, backend, options);
        // Original video is never included in the returned stream. Keep it only for the opt-in comparison.
        // Cleanup stops it when the blended stream ends.
        if (!options.retainOriginalVideo) raw.stop();
        console.log("[FrameBlending v0.8] Direct output", JSON.stringify({
            outputVideoTracks: result.getVideoTracks().length, originalAudioTracks: result.getAudioTracks().length,
            targetOutputFps: Math.min(60, quality.frameRate), resolution: quality.resolution, ...options
        }));
        return result;
    } catch (e) {
        // Before replacement, the original stream is still usable. No retry or hidden source selection.
        legacy?.getTracks().forEach(t => t.stop());
        console.warn("[FrameBlending v0.8] Setup failed; normal stream retained", e instanceof Error ? e.name : "UnknownError");
        return stream;
    }
}

const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia;
navigator.mediaDevices.getDisplayMedia = async function (opts) {
    const consoleConfig = isWindows && probeControl.fbBlend && typeof probeControl.fbBlend === "object" ? probeControl.fbBlend : undefined;
    if (consoleConfig) probeControl.fbBlend = false;
    const armed = !consoleConfig && isWindows && probeControl.fbLegacyProbe === true;
    if (armed) probeControl.fbLegacyProbe = false;
    const previousSelection = currentSettings;
    const stream = await originalGetDisplayMedia.call(this, opts);
    const { resolution, frameRate } = getStreamQuality();
    const track = stream.getVideoTracks()[0];
    // Only use the fresh source explicitly approved in the existing picker.
    const selection = currentSettings;
    const sourceId = selection !== previousSelection ? selection?.id : undefined;
    const uiConfig = isWindows && sourceId?.startsWith("screen:") && selection?.frameBlending?.enabled
        ? { ...selection.frameBlending, retainOriginalVideo: true, cloneInput: false, preflight: true }
        : undefined;
    // Diagnostic console controls are one-shot overrides; normal use comes from the fresh picker.
    const blendConfig = consoleConfig ?? (armed ? undefined : uiConfig);
    if (!track) return stream;
    if (selection?.contentHint) track.contentHint = selection.contentHint;

    try {
        await track.applyConstraints(getTrackConstraints(resolution, frameRate));
    } catch (e) {
        logger.error("Failed to apply constraints", e);
    }

    FluxDispatcher.dispatch({
        type: "STREAM_UPDATE_SETTINGS",
        preset: PRESET_CUSTOM,
        resolution,
        frameRate
    });

    const virtmicId = isLinux && (await getVirtmic());
    if (virtmicId) {
        const audio = await navigator.mediaDevices.getUserMedia({
            audio: {
                deviceId: { exact: virtmicId },
                autoGainControl: false,
                echoCancellation: false,
                noiseSuppression: false,
                channelCount: 2,
                sampleRate: 48000,
                sampleSize: 16
            }
        });
        stream.getAudioTracks().forEach(t => stream.removeTrack(t));
        stream.addTrack(audio.getAudioTracks()[0]);
    }

    if (blendConfig) {
        if (typeof sourceId === "string" && sourceId.startsWith("screen:")) {
            return tryDirectBlend(stream, track, sourceId, { resolution, frameRate }, blendConfig);
        }
        console.warn("[FrameBlending v0.8] No fresh approved entire-screen source; normal stream retained");
    }
    if (armed) {
        if (typeof sourceId === "string" && /^(screen|window):/.test(sourceId)) {
            // Benchmark after returning the original stream; no projector, no audio recapture.
            void runLegacyProbe(track, sourceId);
        } else {
            console.log("[FrameBlending v0.7a]", JSON.stringify({ status: "no fresh approved desktop source" }));
        }
    }
    return stream;
};
