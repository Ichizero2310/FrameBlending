/* SPDX-License-Identifier: GPL-3.0-or-later */
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import { blendApprovedStream } from "./capture";
import { clearDiagnostics, resetStreamDiagnostics } from "./diagnostics";
import { addFrameBlendingMenu, type ReadControls } from "./streamMenu";
import { startPickerSettings, stopPickerSettings } from "./pickerSettings";

const settings = definePluginSettings({
    blendNextShare: { type: OptionType.BOOLEAN, description: "Enable blending for the next screen share. Changing this does not affect an existing stream.", default: true },
    captureFps: { type: OptionType.SELECT, description: "Internal capture target (actual FPS depends on capture source)", options: [
        { label: "120 FPS", value: 120 }, { label: "180 FPS", value: 180 }, { label: "240 FPS", value: 240, default: true }, { label: "360 FPS", value: 360 }, { label: "480 FPS", value: 480 }
    ] },
    mode: { type: OptionType.SELECT, description: "Temporal weighting", options: [
        { label: "Even", value: "Even", default: true }, { label: "Soft", value: "Soft" }
    ] },
    strength: { type: OptionType.SELECT, description: "Blend strength", options: [
        { label: "0%", value: 0 }, { label: "25%", value: 25 }, { label: "50%", value: 50 }, { label: "75%", value: 75 }, { label: "100%", value: 100, default: true }
    ] },
    backend: { type: OptionType.SELECT, description: "GPU rendering backend", options: [
        { label: "WebGL2", value: "WebGL2", default: true }, { label: "Auto", value: "Auto" }, { label: "Canvas2D", value: "Canvas2D" }
    ] },
    bufferSize: { type: OptionType.SELECT, description: "Processor queue request. Larger buffers may reduce short-stall drops at the cost of memory and latency.", options: [
        { label: "4 (low latency)", value: 4 }, { label: "8 (balanced)", value: 8, default: true }, { label: "16 (experimental)", value: 16 }
    ] },
    reuseTexture: { type: OptionType.BOOLEAN, description: "Reuse WebGL input texture when supported. Disable to compare original upload path.", default: true },
    adaptive30: { type: OptionType.BOOLEAN, description: "Opt in to 30 FPS output if measured capture can support at least 1.8 frames per blend, but not 60 FPS output. May reduce stream smoothness.", default: false },
    showMonitor: { type: OptionType.BOOLEAN, description: "Show local engine FPS overlay (may appear in entire-screen shares)", default: false }
});


const readControls: ReadControls = () => ({
            enabled: settings.store.blendNextShare !== false,
            captureFps: Number(settings.store.captureFps),
            bufferSize: Number(settings.store.bufferSize),
            mode: settings.store.mode === "Soft" ? "Soft" : "Even",
            strength: Number(settings.store.strength),
            showMonitor: settings.store.showMonitor === true,
            reuseTexture: settings.store.reuseTexture !== false,
            adaptive30: settings.store.adaptive30 === true,
            backend: settings.store.backend === "Canvas2D" || settings.store.backend === "Auto" ? settings.store.backend : "WebGL2",
            setMonitor: value => { settings.store.showMonitor = value; },
            setReuseTexture: value => { settings.store.reuseTexture = value; },
            setAdaptive30: value => { settings.store.adaptive30 = value; },
            setBackend: value => { settings.store.backend = value; },
            setEnabled: value => { settings.store.blendNextShare = value; },
            setCaptureFps: value => { settings.store.captureFps = value; },
            setBufferSize: value => { settings.store.bufferSize = value; },
            setMode: value => { settings.store.mode = value; },
            setStrength: value => { settings.store.strength = value; }
        });

type DisplayCapture = MediaDevices["getDisplayMedia"];
let original: DisplayCapture | undefined;
let wrapper: DisplayCapture | undefined;
let active = false;

export default definePlugin({
    name: "FrameBlendingVesktop",
    description: "FrameBlending v0.1.1-exp.2: bridge-free frame blending on Windows Vesktop. Only processes an explicitly approved display stream; falls back if capture FPS is too low.",
    authors: [{ name: "FrameBlending contributors", id: 0n }],
    settings,
    contextMenus: {
        "stream-context": (children, props) => addFrameBlendingMenu(children, props, readControls)
    },
    start() {
        if (active) return;
        if (!("VesktopNative" in globalThis) || !navigator.platform.startsWith("Win") || !navigator.mediaDevices?.getDisplayMedia) {
            console.warn("[FrameBlending standalone] Windows Vesktop required");
            return;
        }
        const devices = navigator.mediaDevices;
        const previous = devices.getDisplayMedia;
        active = true;
        original = previous;
        wrapper = async function (this: MediaDevices, options?: DisplayMediaStreamOptions) {
            const stream = await previous.call(this, options);
            if (!active || settings.store.blendNextShare === false) return stream;
            return blendApprovedStream(stream, {
                captureFps: Number(settings.store.captureFps),
                mode: settings.store.mode === "Soft" ? "Soft" : "Even",
                strength: Number(settings.store.strength),
                backend: settings.store.backend === "Auto" || settings.store.backend === "Canvas2D" ? settings.store.backend : "WebGL2",
                showMonitor: settings.store.showMonitor === true,
                adaptive30: settings.store.adaptive30 === true,
                bufferSize: Number(settings.store.bufferSize),
                reuseTexture: settings.store.reuseTexture !== false
            }, () => active && devices.getDisplayMedia === wrapper);
        };
        devices.getDisplayMedia = wrapper;
        startPickerSettings(readControls);
        console.info("[FrameBlending standalone] Hook installed");
    },
    stop() {
        active = false;
        stopPickerSettings();
        clearDiagnostics();
        resetStreamDiagnostics();
        if (original && navigator.mediaDevices.getDisplayMedia === wrapper) navigator.mediaDevices.getDisplayMedia = original;
        original = undefined;
        wrapper = undefined;
    }
});
