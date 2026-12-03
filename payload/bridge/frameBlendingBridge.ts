/* SPDX-License-Identifier: GPL-3.0-or-later */
// The only Vesktop-specific hook. Invoked after a fresh, approved screen selection.
type Quality = { resolution: number; frameRate: number };
type Bridge = { version: 1; process(stream: MediaStream, raw: MediaStreamTrack, sourceId: string, quality: Quality): Promise<MediaStream> };
const KEY = Symbol.for("frameBlending.vesktop.bridge.v1");
const host = globalThis as typeof globalThis & { [KEY]?: Bridge };
export const blendedTracks = new WeakSet<MediaStreamTrack>();
export async function applyFrameBlending(stream: MediaStream, raw: MediaStreamTrack, sourceId: string, quality: Quality) {
    const bridge = host[KEY];
    if (bridge?.version !== 1 || !sourceId.startsWith("screen:") || raw.readyState !== "live") return stream;
    try {
        const result = await bridge.process(stream, raw, sourceId, quality);
        if (result !== stream) for (const track of result.getVideoTracks()) blendedTracks.add(track);
        return result;
    } catch (error) {
        console.warn("[FrameBlending v0.9] Bridge failed; retaining ordinary stream", error instanceof Error ? error.name : "UnknownError");
        return stream;
    }
}
