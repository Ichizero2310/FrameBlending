/* SPDX-License-Identifier: GPL-3.0-or-later */
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import { tryDirectBlend } from "./capture";

const settings = definePluginSettings({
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
    showMonitor: { type: OptionType.BOOLEAN, description: "Show local engine FPS overlay (may appear in entire-screen shares)", default: false }
});

type Bridge = { version: 1; process(stream: MediaStream, raw: MediaStreamTrack, sourceId: string, quality: {resolution: number; frameRate: number}): Promise<MediaStream> };
const KEY = Symbol.for("frameBlending.vesktop.bridge.v1");
const host = globalThis as typeof globalThis & { [KEY]?: Bridge };
const bridge: Bridge = {
    version: 1,
    async process(stream, raw, sourceId, quality) {
        if (host[KEY] !== bridge || !sourceId.startsWith("screen:")) return stream;
        return tryDirectBlend(stream, raw, sourceId, quality, {
            captureFps: Number(settings.store.captureFps),
            mode: settings.store.mode === "Soft" ? "Soft" : "Even",
            strength: Number(settings.store.strength),
            backend: settings.store.backend === "Auto" || settings.store.backend === "Canvas2D" ? settings.store.backend : "WebGL2",
            showMonitor: settings.store.showMonitor === true,
            retainOriginalVideo: true, cloneInput: false, preflight: true
        }, () => host[KEY] === bridge);
    }
};

export default definePlugin({
    name: "FrameBlendingVesktop",
    description: "Direct high-FPS frame blending for approved entire-screen shares on Windows Vesktop with the v0.9 bridge. Changes apply on next share; not supported on official Discord Desktop.",
    authors: [{ name: "FrameBlending contributors", id: 0n }],
    settings,
    start() { host[KEY] = bridge; console.info("[FrameBlending v0.9] Plugin ready; needs Vesktop bridge"); },
    stop() { if (host[KEY] === bridge) delete host[KEY]; console.info("[FrameBlending v0.9] Disabled for next share; stop the current share normally"); }
});
