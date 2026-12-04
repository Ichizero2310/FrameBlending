/* SPDX-License-Identifier: GPL-3.0-or-later */
import type { ReadControls } from "./streamMenu";
import "./pickerSettings.css";

// Vesktop owns the picker, outside Vencord's webpack patch surface.
// Only attach a local settings sibling to the identified Vesktop quality card.
const QUALITY = ".vcd-screen-picker-quality";
const CARD = ".vcd-screen-picker-card";
let observer: MutationObserver | undefined;
let mounted: HTMLElement | undefined;
let pending = false;
let generation = 0;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
}
function build(read: ReadControls) {
    const root = make("section", undefined, "fb-picker-settings");
    root.setAttribute("aria-label", "FrameBlending settings");
    const header = make("div", undefined, "fb-picker-row");
    header.append(make("strong", "FrameBlending"), make("small", "v0.1.1-exp.1", "fb-picker-muted"));
    root.append(header);
    const body = make("div", undefined, "fb-picker-body");
    const syncs: Array<() => void> = [];
    const update = (fn: () => void) => {
        try { fn(); syncs.forEach(sync => sync()); }
        catch (error) { console.warn("[FrameBlending standalone] Picker settings update failed", error); }
    };
    function toggle(parent: HTMLElement, label: string, get: () => boolean, set: (v: boolean) => void) {
        const row = make("label", undefined, "fb-picker-row");
        const input = make("input"); input.type = "checkbox";
        input.addEventListener("change", () => update(() => set(input.checked)));
        row.append(make("span", label), input); parent.append(row);
        syncs.push(() => { input.checked = get(); });
    }
    function select<T extends string | number>(parent: HTMLElement, label: string, values: readonly T[], get: () => T | string | number, set: (v: T) => void, suffix = "") {
        const row = make("label", undefined, "fb-picker-field");
        const input = make("select");
        for (const v of values) { const option = make("option", String(v) + suffix); option.value = String(v); input.append(option); }
        input.addEventListener("change", () => { const v = values.find(x => String(x) === input.value); if (v !== undefined) update(() => set(v)); });
        row.append(make("span", label), input); parent.append(row);
        syncs.push(() => { input.value = String(get()); });
    }
    toggle(root, "Enable frame blending", () => read().enabled, v => read().setEnabled(v));
    const presetRow = make("div", undefined, "fb-picker-presets");
    const presets = [{ name: "Low latency", fps: 120, buffer: 4, strength: 75 }, { name: "Balanced", fps: 240, buffer: 8, strength: 100 }, { name: "Quality", fps: 360, buffer: 8, strength: 100 }] as const;
    for (const p of presets) {
        const button = make("button", p.name); button.type = "button";
        button.addEventListener("click", () => update(() => {
            const c = read(); c.setCaptureFps(p.fps); c.setBufferSize(p.buffer); c.setStrength(p.strength); c.setMode("Even"); c.setBackend("WebGL2"); c.setReuseTexture(true); c.setAdaptive30(false);
        }));
        syncs.push(() => { const c = read(); button.setAttribute("aria-pressed", String(c.captureFps === p.fps && c.bufferSize === p.buffer && c.strength === p.strength && c.mode === "Even" && c.backend === "WebGL2" && c.reuseTexture && !c.adaptive30)); });
        presetRow.append(button);
    }
    body.append(presetRow);
    const fields = make("div", undefined, "fb-picker-fields");
    select(fields, "Capture target", [120,180,240,360,480] as const, () => read().captureFps, v => read().setCaptureFps(v), " FPS");
    select(fields, "Blend strength", [0,25,50,75,100] as const, () => read().strength, v => read().setStrength(v), "%");
    select(fields, "Blending mode", ["Even","Soft"] as const, () => read().mode, v => read().setMode(v));
    select(fields, "Processor buffer", [4,8,16] as const, () => read().bufferSize, v => read().setBufferSize(v), " frames");
    body.append(fields);
    const advanced = make("details"); advanced.append(make("summary", "Advanced settings"));
    select(advanced, "Renderer", ["WebGL2","Auto","Canvas2D"] as const, () => read().backend, v => read().setBackend(v));
    toggle(advanced, "GPU texture reuse", () => read().reuseTexture, v => read().setReuseTexture(v));
    toggle(advanced, "Adaptive 30 FPS", () => read().adaptive30, v => read().setAdaptive30(v));
    toggle(advanced, "Floating performance overlay", () => read().showMonitor, v => read().setMonitor(v));
    body.append(advanced, make("small", "For motion blur, prefer Smoothness and 60 FPS. Capture target is a request, not measured FPS. Settings save immediately for the next share, even if you cancel.", "fb-picker-muted"));
    root.append(body);
    syncs.push(() => { body.hidden = !read().enabled; });
    syncs.forEach(sync => sync());
    return root;
}
export function stopPickerSettings() {
    generation++; observer?.disconnect(); observer = undefined;
    mounted?.remove(); mounted = undefined; pending = false;
}
export function startPickerSettings(read: ReadControls) {
    stopPickerSettings();
    const token = generation;
    function scan() {
        if (token !== generation) return;
        pending = false;
        try {
            const candidates = Array.from(document.querySelectorAll(QUALITY))
                .map(node => node.closest(CARD))
                .filter((card): card is Element => !!card && !!card.querySelector(".vcd-screen-picker-option-radios"));
            const cards = [...new Set(candidates)];
            const card = cards.length === 1 ? cards[0] : undefined;
            // Require the source-preview sibling: do not attach to unrelated or ambiguous dialogs.
            const valid = card && card.parentElement?.querySelector(".vcd-screen-picker-preview");
            if (!valid) { mounted?.remove(); mounted = undefined; return; }
            if (mounted?.isConnected && mounted.previousElementSibling === card) return;
            mounted?.remove();
            mounted = build(read);
            card.insertAdjacentElement("afterend", mounted);
        } catch (error) {
            mounted?.remove(); mounted = undefined;
            console.warn("[FrameBlending standalone] Picker UI unavailable", error);
        }
    }
    observer = new MutationObserver(records => {
        if (pending || token !== generation || records.every(r => mounted?.contains(r.target))) return;
        pending = true; queueMicrotask(scan);
    });
    observer.observe(document.body ?? document.documentElement, { childList: true, subtree: true });
    scan();
}
