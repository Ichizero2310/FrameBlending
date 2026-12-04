/* SPDX-License-Identifier: GPL-3.0-or-later */
import type { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Menu, UserStore } from "@webpack/common";
import { getStreamDiagnostics } from "./diagnostics";

interface Controls {
    enabled: boolean;
    captureFps: number;
    bufferSize: number;
    mode: "Even" | "Soft";
    strength: number;
    setEnabled(value: boolean): void;
    setCaptureFps(value: 120 | 180 | 240 | 360 | 480): void;
    setBufferSize(value: 4 | 8 | 16): void;
    setMode(value: "Even" | "Soft"): void;
    setStrength(value: 0 | 25 | 50 | 75 | 100): void;
}
type MenuChildren = Parameters<NavContextMenuPatchCallback>[0];

export function addFrameBlendingMenu(children: MenuChildren, props: { stream?: { ownerId?: string } } | undefined, controls: Controls) {
    // Never show controls on another user's stream.
    const self = UserStore.getCurrentUser()?.id;
    if (!self || props?.stream?.ownerId !== self) return;

    const report = getStreamDiagnostics();
    const live = report?.live;
    const stale = live && Date.now() - (report?.updatedAt ?? 0) > 6500;
    const status = report?.capture.status === "active"
        ? stale ? "Active (stats stale)" : "Active"
        : report?.capture.status === "fallback" ? "Normal stream"
        : report?.capture.status === "probing" ? "Measuring"
        : "No blending session";
    const copy = async () => {
        const latest = getStreamDiagnostics();
        if (!latest) return;
        try {
            await navigator.clipboard.writeText(JSON.stringify(latest, null, 2));
            console.info("[FrameBlending standalone] Diagnostics copied");
        } catch {
            console.info("[FrameBlending standalone] Copy failed", JSON.stringify(latest));
        }
    };
    children.push(
        <Menu.MenuSeparator key="fb-separator" />,
        <Menu.MenuItem key="fb-menu" id="fb-menu" label={"FrameBlending · " + status}>
            <Menu.MenuItem id="fb-state" label={status} disabled />
            {live && !stale && <>
                <Menu.MenuItem id="fb-fps" label={live.inputFps + " input → " + live.outputFps + " render FPS"} disabled />
                <Menu.MenuItem id="fb-blend" label={live.framesPerBlend + " frames/blend · " + live.skippedBuckets + " skipped"} disabled />
                <Menu.MenuItem id="fb-drops" label={"Processor drops: " + (live.processorDiscarded ?? "N/A") + " · " + (live.processorDropPct ?? "N/A") + "%"} disabled />
                <Menu.MenuItem id="fb-pacing" label={"Output interval p95: " + (live.outputGapMs.p95 ?? "N/A") + " ms"} disabled />
            </>}
            {report?.capture.status === "fallback" && <Menu.MenuItem id="fb-reason" label="Capture limited / setup failed" disabled />}
            <Menu.MenuItem id="fb-copy" label="Copy diagnostics" action={() => void copy()} disabled={!report} />
            <Menu.MenuSeparator />
            <Menu.MenuItem id="fb-next" label={"Blend next share: " + (controls.enabled ? "On" : "Off")} action={() => controls.setEnabled(!controls.enabled)} />
            <Menu.MenuItem id="fb-target" label={"Next capture target: " + controls.captureFps + " FPS"}>
                {([120,180,240,360,480] as const).map(value => <Menu.MenuItem key={value} id={"fb-fps-" + value} label={(controls.captureFps === value ? "✓ " : "") + value + " FPS"} action={() => controls.setCaptureFps(value)} />)}
            </Menu.MenuItem>
            <Menu.MenuItem id="fb-buffer" label={"Next buffer: " + controls.bufferSize}>
                {([4,8,16] as const).map(value => <Menu.MenuItem key={value} id={"fb-buffer-" + value} label={(controls.bufferSize === value ? "✓ " : "") + value + " frames"} action={() => controls.setBufferSize(value)} />)}
            </Menu.MenuItem>
            <Menu.MenuItem id="fb-mode" label={"Next mode: " + controls.mode}>
                {(["Even","Soft"] as const).map(value => <Menu.MenuItem key={value} id={"fb-mode-" + value} label={(controls.mode === value ? "✓ " : "") + value} action={() => controls.setMode(value)} />)}
            </Menu.MenuItem>
            <Menu.MenuItem id="fb-strength" label={"Next strength: " + controls.strength + "%"}>
                {([0,25,50,75,100] as const).map(value => <Menu.MenuItem key={value} id={"fb-strength-" + value} label={(controls.strength === value ? "✓ " : "") + value + "%"} action={() => controls.setStrength(value)} />)}
            </Menu.MenuItem>
            <Menu.MenuItem id="fb-note" label="Restart sharing to apply settings" disabled />
        </Menu.MenuItem>
    );
}
