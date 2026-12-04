/* SPDX-License-Identifier: GPL-3.0-or-later */
// Derived from the project's tested WebGL2 v0.3 engine.
// Detached canvas output: no projector window or additional screen capture.
import { summarizeIntervals, normalizeBuffer, dropPercent } from "./timing.mjs";
import { publishLiveStats, finishStreamDiagnostics } from "./diagnostics";

type BlendMode = "Even" | "Soft";
type BlendBackend = "Auto" | "WebGL2" | "Canvas2D";
const activeBlenders = new Set<() => void>();
export const blendedTracks = new WeakSet<MediaStreamTrack>();

type BlendFrame = CanvasImageSource & { close(): void; timestamp: number; };

interface BlendRenderer {
    canvas: HTMLCanvasElement;
    backend: string;
    uploadMode?: () => string;
    add(frame: BlendFrame, alpha: number): void;
    flush(strength: number): void;
    dispose(): void;
}

function makeCanvas(w: number, h: number) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
}

function createCanvasRenderer(w: number, h: number): BlendRenderer {
    const canvas = makeCanvas(w, h);
    const accumulator = makeCanvas(w, h);
    const latest = makeCanvas(w, h);
    const acc = accumulator.getContext("2d", { alpha: false });
    const out = canvas.getContext("2d", { alpha: false });
    const last = latest.getContext("2d", { alpha: false });
    if (!acc || !out || !last) throw new Error("Canvas2D unavailable");
    return {
        canvas,
        backend: "Canvas2D",
        add(frame, alpha) {
            acc.globalAlpha = alpha;
            acc.drawImage(frame, 0, 0, w, h);
            last.drawImage(frame, 0, 0, w, h);
        },
        flush(strength) {
            out.globalAlpha = 1;
            out.drawImage(latest, 0, 0);
            out.globalAlpha = strength;
            out.drawImage(accumulator, 0, 0);
            out.globalAlpha = 1;
        },
        dispose() {
            accumulator.width = latest.width = canvas.width = 1;
            accumulator.height = latest.height = canvas.height = 1;
        }
    };
}

// Two GPU render targets alternate between reading the old mean and writing
// the new one. No CPU pixel readback, and no sampling the active framebuffer.
function createWebGLRenderer(w: number, h: number, reuseTexture: boolean): BlendRenderer {
    const canvas = makeCanvas(w, h);
    const gl = canvas.getContext("webgl2", {
        alpha: false, antialias: false, depth: false, stencil: false,
        preserveDrawingBuffer: true, powerPreference: "high-performance"
    });
    if (!gl) throw new Error("WebGL2 unavailable");
    const textures: WebGLTexture[] = [];
    const fbos: WebGLFramebuffer[] = [];
    const shaders: WebGLShader[] = [];
    let program: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let disposed = false;
    function dispose() {
        if (disposed) return;
        disposed = true;
        fbos.forEach(f => gl!.deleteFramebuffer(f));
        textures.forEach(t => gl!.deleteTexture(t));
        shaders.forEach(sh => gl!.deleteShader(sh));
        if (program) gl!.deleteProgram(program);
        if (vao) gl!.deleteVertexArray(vao);
        canvas.width = canvas.height = 1;
    }
    function compile(type: number, code: string) {
        const shader = gl!.createShader(type);
        if (!shader) throw new Error("Cannot allocate shader");
        shaders.push(shader);
        gl!.shaderSource(shader, code);
        gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS))
            throw new Error(gl!.getShaderInfoLog(shader) || "Shader compilation failed");
        return shader;
    }
    function texture() {
        const t = gl!.createTexture();
        if (!t) throw new Error("Cannot allocate texture");
        textures.push(t);
        gl!.bindTexture(gl!.TEXTURE_2D, t);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
        return t;
    }
    try {
        const vs = compile(gl.VERTEX_SHADER, `#version 300 es
            out vec2 uv;
            void main() {
                vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
                uv = p;
                gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
            }`);
        const fs = compile(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            uniform sampler2D previousMean;
            uniform sampler2D inputFrame;
            uniform float amount;
            in vec2 uv;
            out vec4 color;
            void main() {
                vec3 previous = texture(previousMean, uv).rgb;
                vec3 latest = texture(inputFrame, vec2(uv.x, 1.0 - uv.y)).rgb;
                color = vec4(mix(previous, latest, amount), 1.0);
            }`);
        program = gl.createProgram();
        if (!program) throw new Error("Cannot allocate shader program");
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(program) || "Shader linking failed");
        gl.useProgram(program);
        vao = gl.createVertexArray();
        if (!vao) throw new Error("Cannot allocate VAO");
        gl.bindVertexArray(vao);
        gl.uniform1i(gl.getUniformLocation(program, "previousMean"), 0);
        gl.uniform1i(gl.getUniformLocation(program, "inputFrame"), 1);
        const amount = gl.getUniformLocation(program, "amount");
        if (!amount) throw new Error("Missing blend uniform");
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.activeTexture(gl.TEXTURE0);
        const means = [texture(), texture()];
        for (const t of means) {
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            const f = gl.createFramebuffer();
            if (!f) throw new Error("Cannot allocate framebuffer");
            fbos.push(f);
            gl.bindFramebuffer(gl.FRAMEBUFFER, f);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
                throw new Error("Incomplete framebuffer");
        }
        gl.activeTexture(gl.TEXTURE1);
        const raw = texture();
        let allocatedWidth = 0, allocatedHeight = 0;
        let reuseChecked = false, reuseAllowed = reuseTexture, reused = false;
        function upload(frame: BlendFrame) {
            const source = frame as TexImageSource;
            const fw = "displayWidth" in frame ? Number(frame.displayWidth) : 0;
            const fh = "displayHeight" in frame ? Number(frame.displayHeight) : 0;
            if (reuseAllowed && fw > 0 && fh > 0 && fw === allocatedWidth && fh === allocatedHeight) {
                try {
                    gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
                    if (!reuseChecked && gl!.getError() !== gl!.NO_ERROR) throw new Error("Texture reuse unsupported");
                    reuseChecked = reused = true;
                    return;
                } catch {
                    reuseAllowed = false;
                    console.warn("[FrameBlending v0.1.1-exp.1] Texture reuse failed; using texImage2D");
                }
            }
            gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
            allocatedWidth = fw;
            allocatedHeight = fh;
            reuseChecked = false;
        }
        let read = 0;
        function draw(destination: WebGLFramebuffer | null, alpha: number) {
            if (gl!.isContextLost()) throw new Error("WebGL context lost");
            gl!.bindFramebuffer(gl!.FRAMEBUFFER, destination);
            gl!.viewport(0, 0, w, h);
            gl!.activeTexture(gl!.TEXTURE0);
            gl!.bindTexture(gl!.TEXTURE_2D, means[read]);
            gl!.activeTexture(gl!.TEXTURE1);
            gl!.bindTexture(gl!.TEXTURE_2D, raw);
            gl!.uniform1f(amount, alpha);
            gl!.drawArrays(gl!.TRIANGLES, 0, 3);
        }
        return {
            canvas,
            backend: "WebGL2",
            uploadMode: () => reuseAllowed && reused ? "texSubImage2D" : "texImage2D",
            add(frame, alpha) {
                gl.activeTexture(gl.TEXTURE1);
                gl.bindTexture(gl.TEXTURE_2D, raw);
                // Upload VideoFrame directly; browser handles video color conversion.
                upload(frame);
                draw(fbos[1 - read], alpha);
                read = 1 - read;
            },
            flush(strength) {
                draw(null, 1 - strength);
                gl.flush();
            },
            dispose
        };
    } catch (error) {
        dispose();
        throw error;
    }
}

export function createBlendedStream(source: MediaStream, input: MediaStreamTrack, outputFps: number, resolution: number, hint: string, mode: BlendMode, strengthPercent: number, backend: BlendBackend, options: { retainOriginalVideo: boolean; cloneInput: boolean; showMonitor?: boolean; bufferSize?: number; reuseTexture?: boolean }): MediaStream {
    const Processor = (globalThis as unknown as {
        MediaStreamTrackProcessor?: new (init: { track: MediaStreamTrack; maxBufferSize: number; }) => {
            readable: ReadableStream<BlendFrame>;
            readonly totalFrames?: number;
            readonly discardedFrames?: number;
        };
    }).MediaStreamTrackProcessor;
    if (!Processor) throw new Error("MediaStreamTrackProcessor unavailable");
    const { width = 1280, height = 720 } = input.getSettings();
    const scale = resolution ? Math.min(1, resolution / height) : 1;
    const w = Math.max(2, Math.floor(width * scale / 2) * 2);
    const h = Math.max(2, Math.floor(height * scale / 2) * 2);
    const fps = Math.max(1, Math.min(60, outputFps));
    const period = 1000000 / fps;
    const bufferSize = normalizeBuffer(options.bufferSize);
    const reuseTexture = options.reuseTexture !== false;
    const strength = Math.max(0, Math.min(1, strengthPercent / 100));
    let renderer: BlendRenderer;
    if (backend === "Canvas2D") renderer = createCanvasRenderer(w, h);
    else {
        try { renderer = createWebGLRenderer(w, h, reuseTexture); }
        catch (error) {
            if (backend === "WebGL2") throw error;
            console.warn("[FrameBlending v0.1.1-exp.1] WebGL2 setup failed; using Canvas2D:", error);
            renderer = createCanvasRenderer(w, h);
        }
    }
    let track: CanvasCaptureMediaStreamTrack;
    let reader: ReadableStreamDefaultReader<BlendFrame>;
    let canvasStream: MediaStream | undefined;
    let processorTrack = input;
    let processor: InstanceType<NonNullable<typeof Processor>>;
    const originalVideo = source.getVideoTracks()[0];
    try {
        canvasStream = renderer.canvas.captureStream(0);
        track = canvasStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
        if (!track || typeof track.requestFrame !== "function") throw new Error("Manual canvas capture unavailable");
        if (options.cloneInput) processorTrack = input.clone();
        processor = new Processor({ track: processorTrack, maxBufferSize: bufferSize });
        reader = processor.readable.getReader();
    } catch (error) {
        canvasStream?.getTracks().forEach(t => t.stop());
        if (processorTrack !== input) processorTrack.stop();
        renderer.dispose();
        throw error;
    }
    const result = new MediaStream([track, ...source.getAudioTracks()]);
    try { track.contentHint = hint; } catch { }
    let stopped = false;
    let bucket = -1;
    let origin: number | undefined;
    let count = 0, weightSum = 0;
    let received = 0, emitted = 0, blended = 0, missed = 0, processingMs = 0;
    let statsStart = performance.now();
    let firstTimestamp: number | undefined;
    let lastTimestamp: number | undefined;
    let prevInputTimestamp: number | undefined, prevArrival: number | undefined, prevOutput: number | undefined;
    const inputGaps: number[] = [], arrivalGaps: number[] = [], outputGaps: number[] = [];
    let maxSubmit = 0, outputBursts = 0;
    let previousTotal = processor.totalFrames;
    let previousDiscarded = processor.discardedFrames;
    let watchdog: ReturnType<typeof setInterval> | undefined;
    // Optional, local, read-only monitor. No new capture window or data transmission.
    let monitor: HTMLDivElement | undefined;
    if (options.showMonitor) {
        try {
            monitor = document.createElement("div");
            monitor.setAttribute("role", "status");
            Object.assign(monitor.style, { position: "fixed", bottom: "12px", right: "12px", zIndex: "10000", pointerEvents: "none", padding: "8px 12px", borderRadius: "6px", background: "rgba(20,22,28,.92)", color: "#eef2f8", font: "12px system-ui", whiteSpace: "pre-line", boxShadow: "0 2px 8px #0005" });
            monitor.textContent = "FrameBlending v0.1.1-exp.1 · starting";
            document.body.appendChild(monitor);
        } catch { monitor?.remove(); monitor = undefined; }
    }
    const nativeStop = track.stop.bind(track);
    function cleanup() {
        if (stopped) return;
        stopped = true;
        activeBlenders.delete(cleanup);
        if (originalVideo) finishStreamDiagnostics(originalVideo);
        monitor?.remove();
        if (watchdog !== undefined) clearInterval(watchdog);
        originalVideo?.removeEventListener("ended", onSourceEnded);
        input.removeEventListener("ended", onSourceEnded);
        if (processorTrack !== input) processorTrack.removeEventListener("ended", onSourceEnded);
        track.removeEventListener("ended", onSourceEnded);
        void reader.cancel().catch(() => {});
        nativeStop();
        input.stop();
        if (processorTrack !== input) processorTrack.stop();
        source.getTracks().forEach(t => t.stop());
        renderer.dispose();
        console.log("[FrameBlending v0.1.1-exp.1] stopped");
    }
    function onSourceEnded() {
        if (stopped) return;
        cleanup();
        track.dispatchEvent(new Event("ended"));
    }
    track.stop = cleanup;
    input.addEventListener("ended", onSourceEnded, { once: true });
    track.addEventListener("ended", onSourceEnded, { once: true });
    if (options.retainOriginalVideo) originalVideo?.addEventListener("ended", onSourceEnded, { once: true });
    if (processorTrack !== input) processorTrack.addEventListener("ended", onSourceEnded, { once: true });
    watchdog = setInterval(() => {
        if (track.readyState !== "live" || input.readyState !== "live" || processorTrack.readyState !== "live" ||
            (options.retainOriginalVideo && originalVideo?.readyState !== "live")) onSourceEnded();
    }, 500);
    activeBlenders.add(cleanup);
    blendedTracks.add(track);
    function flush() {
        if (!count || stopped) return;
        renderer.flush(strength);
        track.requestFrame();
        const sentAt = performance.now();
        if (prevOutput !== undefined) {
            const gap = sentAt - prevOutput;
            outputGaps.push(gap);
            if (gap < 500 / fps) outputBursts++;
        }
        prevOutput = sentAt;
        emitted++;
        blended += count;
        count = weightSum = 0;
    }
    async function run() {
        try {
            while (!stopped) {
                const { done, value: frame } = await reader.read();
                if (done) break;
                try {
                    if (stopped) break;
                    const begin = performance.now();
                    if (prevInputTimestamp !== undefined && frame.timestamp >= prevInputTimestamp)
                        inputGaps.push((frame.timestamp - prevInputTimestamp) / 1000);
                    if (prevArrival !== undefined) arrivalGaps.push(begin - prevArrival);
                    prevInputTimestamp = frame.timestamp;
                    prevArrival = begin;
                    origin ??= frame.timestamp;
                    const position = Math.max(0, frame.timestamp - origin) / period;
                    const nextBucket = Math.floor(position);
                    if (nextBucket < bucket) continue;
                    if (bucket !== nextBucket) {
                        flush();
                        if (bucket >= 0) missed += Math.max(0, nextBucket - bucket - 1);
                        bucket = nextBucket;
                    }
                    // Soft is a Gaussian centered on the output exposure window.
                    // Even gives every captured sample the same weight.
                    const phase = position - nextBucket;
                    const weight = mode === "Soft" ? Math.exp(-0.5 * ((phase - 0.5) / 0.23) ** 2) : 1;
                    weightSum += weight;
                    renderer.add(frame, weight / weightSum);
                    count++;
                    firstTimestamp ??= frame.timestamp;
                    lastTimestamp = frame.timestamp;
                    received++;
                    const submit = performance.now() - begin;
                    processingMs += submit;
                    maxSubmit = Math.max(maxSubmit, submit);
                    const now = performance.now();
                    if (now - statsStart >= 3000) {
                        const seconds = (now - statsStart) / 1000;
                        const total = processor.totalFrames;
                        const discarded = processor.discardedFrames;
                        const delta = (a: number | undefined, b: number | undefined) =>
                            typeof a === "number" && typeof b === "number" && a >= b ? a - b : null;
                        const totalDelta = delta(total, previousTotal);
                        const discardedDelta = delta(discarded, previousDiscarded);
                        const inputTiming = summarizeIntervals(inputGaps), arrivalTiming = summarizeIntervals(arrivalGaps), outputTiming = summarizeIntervals(outputGaps);
                        const liveStats = {
                            retainOriginalVideo: options.retainOriginalVideo, cloneInput: options.cloneInput,
                            originalVideoState: originalVideo?.readyState ?? null,
                            inputSettingsFps: input.getSettings().frameRate ?? null,
                            timestampFps: firstTimestamp !== undefined && lastTimestamp !== undefined && lastTimestamp > firstTimestamp
                                ? Number(((received - 1) * 1e6 / (lastTimestamp - firstTimestamp)).toFixed(1)) : null,
                            processorTotalFps: totalDelta === null ? null : Number((totalDelta / seconds).toFixed(1)),
                            processorDiscarded: discardedDelta,
                            processorDropPct: dropPercent(discardedDelta, totalDelta),
                            bufferSizeRequested: bufferSize, textureUpload: renderer.uploadMode?.() ?? "Canvas2D",
                            inputGapMs: inputTiming, arrivalGapMs: arrivalTiming, outputGapMs: outputTiming,
                            outputBursts, maxSubmitMs: Number(maxSubmit.toFixed(3)),
                            backend: renderer.backend, mode, strength: strengthPercent,
                            inputFps: Number((received / seconds).toFixed(1)),
                            outputFps: Number((emitted / seconds).toFixed(1)),
                            framesPerBlend: Number((blended / Math.max(1, emitted)).toFixed(2)),
                            skippedBuckets: missed,
                            submitMsPerInput: Number((processingMs / Math.max(1, received)).toFixed(3))
                        };
                        if (originalVideo) publishLiveStats(originalVideo, liveStats);
                        console.log("[FrameBlending v0.1.1-exp.1] Live stats:", JSON.stringify(liveStats));
                        if (monitor) {
                            monitor.textContent = `FrameBlending · ${renderer.backend} · ${w}×${h}\n${(received / seconds).toFixed(1)} input → ${(emitted / seconds).toFixed(1)} render FPS\n${(blended / Math.max(1, emitted)).toFixed(2)} frames/blend · ${missed} skipped\nDropped: ${discardedDelta ?? "?"} · Buffer ${bufferSize} · Output p95 ${outputTiming.p95 ?? "?"} ms`;
                        }
                        received = emitted = blended = missed = processingMs = 0;
                        firstTimestamp = lastTimestamp = undefined;
                        inputGaps.length = arrivalGaps.length = outputGaps.length = 0;
                        maxSubmit = outputBursts = 0;
                        previousTotal = total;
                        previousDiscarded = discarded;
                        statsStart = now;
                    }
                } finally { frame.close(); }
            }
        } catch (error) {
            if (!stopped) console.error("[FrameBlending v0.1.1-exp.1] Processing failed:", error);
        } finally {
            if (!stopped) onSourceEnded();
            try { reader.releaseLock(); } catch { }
        }
    }
    console.log("[FrameBlending v0.1.1-exp.1] Active:", JSON.stringify({ version: "0.1.1-exp.1", backend: renderer.backend, mode, strength: strengthPercent, width: w, height: h, targetOutputFps: fps, bufferSizeRequested: bufferSize, reuseTexture, input: { width, height, frameRate: input.getSettings().frameRate } }));
    void run();
    return result;
}

