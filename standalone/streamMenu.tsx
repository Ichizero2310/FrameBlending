/* SPDX-License-Identifier: GPL-3.0-or-later */
import type { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Menu, Modal, openModal, React, UserStore } from "@webpack/common";
import { getStreamDiagnostics } from "./diagnostics";
import "./controlCenter.css";

type CaptureFPS = 120 | 180 | 240 | 360 | 480;
type BufferSize = 4 | 8 | 16;
type Strength = 0 | 25 | 50 | 75 | 100;
type Backend = "Auto" | "WebGL2" | "Canvas2D";
interface Controls {
    enabled: boolean; captureFps: number; bufferSize: number; mode: "Even" | "Soft"; strength: number;
    showMonitor: boolean; reuseTexture: boolean; adaptive30: boolean; backend: Backend;
    setEnabled(value: boolean): void;
    setCaptureFps(value: CaptureFPS): void;
    setBufferSize(value: BufferSize): void;
    setMode(value: "Even" | "Soft"): void;
    setStrength(value: Strength): void;
    setMonitor(value: boolean): void;
    setReuseTexture(value: boolean): void;
    setAdaptive30(value: boolean): void;
    setBackend(value: Backend): void;
}
export type ReadControls = () => Controls;
type Report = ReturnType<typeof getStreamDiagnostics>;
const presets = [
    { label: "Low latency", fps: 120, buffer: 4, strength: 75 },
    { label: "Balanced", fps: 240, buffer: 8, strength: 100 },
    { label: "Quality", fps: 360, buffer: 8, strength: 100 }
] as const;

function statusOf(report: Report) {
    if (!report) return "No blending session";
    if (report.capture.status === "fallback") return "Normal stream";
    if (report.capture.status === "probing") return "Measuring capture";
    if (!report.live) return "Starting";
    if (Date.now() - (report.updatedAt ?? 0) > 6500) return "Stats stale";
    return "Active";
}
function Graph({ report }: { report: Report }) {
    const now = Date.now(), points = (report?.history ?? []).filter(p => p.at >= now - 60000);
    const target = report?.capture.output ?? report?.capture.requestedOutput ?? 60;
    const scale = Math.ceil(Math.max(60, target, ...points.map(p => Math.max(p.input, p.output))) / 60) * 60;
    const x = (at: number) => 34 + Math.max(0, Math.min(1, (at - now + 60000) / 60000)) * 390;
    const y = (fps: number) => 106 - fps / scale * 90;
    return <div className="fb95-graph">
        <div className="fb95-row"><strong>Performance history</strong><span className="fb95-muted">Last 60s · 3s samples</span></div>
        {points.length === 0 ? <div className="fb95-empty">Waiting for measured frames</div> : <svg viewBox="0 0 432 126" role="img" aria-label="Measured capture and render FPS over the last 60 seconds">
            {[0, scale / 2, scale].map(v => <g key={v}><line x1="34" x2="424" y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".14"/><text x="28" y={y(v)+4} textAnchor="end" fill="currentColor" fontSize="10">{v}</text></g>)}
            <line x1="34" x2="424" y1={y(target)} y2={y(target)} stroke="currentColor" opacity=".4" strokeDasharray="4 4"/>
            {(["input","output"] as const).map(key => <g key={key}>
                {points.slice(1).map((p,i) => p.at-points[i].at <= 6500 ? <line key={i} x1={x(points[i].at)} y1={y(points[i][key])} x2={x(p.at)} y2={y(p[key])} stroke={key==="input"?"#929cf7":"#3ba55c"} strokeWidth="2"/> : null)}
                {points.map((p,i) => <circle key={i} cx={x(p.at)} cy={y(p[key])} r="2" fill={key==="input"?"#929cf7":"#3ba55c"}/>)}
            </g>)}
            <text x="34" y="122" fill="currentColor" fontSize="10">−60s</text><text x="424" y="122" textAnchor="end" fill="currentColor" fontSize="10">Now</text>
        </svg>}
        <div className="fb95-legend"><span><i style={{background:"#929cf7"}}/>Capture</span><span><i style={{background:"#3ba55c"}}/>Render</span><span>Dashed: target</span></div>
    </div>;
}
function ControlCenter({ read }: { read: ReadControls }) {
    const [report,setReport] = React.useState<Report>(() => getStreamDiagnostics());
    const [controls,setControls] = React.useState(read);
    const [advanced,setAdvanced] = React.useState(false);
    const [feedback,setFeedback] = React.useState("");
    React.useEffect(() => { const timer = setInterval(() => { setReport(getStreamDiagnostics()); setControls(read()); },1000); return () => clearInterval(timer); },[read]);
    const update = (fn: () => void) => { fn(); setControls(read()); setFeedback("Saved for next share"); };
    const status = statusOf(report), live = status === "Active" ? report?.live : undefined;
    const selected = presets.find(p => p.fps===controls.captureFps && p.buffer===controls.bufferSize && p.strength===controls.strength && controls.mode==="Even" && controls.backend==="WebGL2" && controls.reuseTexture && !controls.adaptive30)?.label ?? "Custom";
    const metric = (label: string,value: string|number|undefined,unit: string) => <div className="fb95-metric"><span>{label}</span><strong>{value ?? "—"}</strong><small>{unit}</small></div>;
    const select = <T extends string|number,>(label:string, values:readonly T[], value:string|number, change:(value:T)=>void) => <label className="fb95-field"><span>{label}</span><select value={String(value)} onChange={e=>{const next=values.find(v=>String(v)===e.target.value);if(next!==undefined)update(()=>change(next));}}>{values.map(v=><option key={v} value={String(v)}>{v}</option>)}</select></label>;
    const toggle = (label:string,checked:boolean,change:(value:boolean)=>void) => <label className="fb95-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={e=>update(()=>change(e.target.checked))}/></label>;
    const copy = async () => { const latest=getStreamDiagnostics(); if(!latest){setFeedback("No active diagnostic session");return;} try{await navigator.clipboard.writeText(JSON.stringify({uiVersion:"0.1.1-exp.2",...latest},null,2));setFeedback("Diagnostics copied");}catch{console.info("[FrameBlending standalone] Diagnostics",JSON.stringify(latest));setFeedback("Copy failed; see console");} };
    return <div className="fb95-center">
        <div className="fb95-row"><span className={"fb95-status "+(status==="Active"?"fb95-active":"")}>{status}</span><span className="fb95-muted">v0.1.1-exp.2 · Local engine</span></div>
        <div className="fb95-metrics">{metric("Capture",live?.inputFps,"FPS")}{metric("Render",live?.outputFps,"FPS")}{metric("Blend",live?.framesPerBlend,"frames/output")}</div>
        {report && <div className="fb95-muted">{report.capture.reason} · {report.capture.surface}{report.capture.output?" · "+report.capture.output+" FPS target":""}</div>}
        <Graph report={report}/>
        <div className="fb95-row fb95-summary"><span>Skipped <strong>{live?.skippedBuckets ?? "—"}</strong></span><span>Drop rate <strong>{live?.processorDropPct != null ? live.processorDropPct+"%" : "—"}</strong></span><span>P95 <strong>{live?.outputGapMs.p95 != null ? live.outputGapMs.p95+" ms" : "—"}</strong></span></div>
        <section className="fb95-section">
            <div className="fb95-row"><strong>Next stream settings</strong><span className="fb95-muted">Restart sharing to apply</span></div>
            {toggle("Enable frame blending",controls.enabled,controls.setEnabled)}
            <div className="fb95-presets">{presets.map(p=><button type="button" key={p.label} aria-pressed={selected===p.label} onClick={()=>update(()=>{controls.setCaptureFps(p.fps);controls.setBufferSize(p.buffer);controls.setStrength(p.strength);controls.setMode("Even");controls.setBackend("WebGL2");controls.setReuseTexture(true);controls.setAdaptive30(false);})}>{p.label}</button>)}</div>
            <div className="fb95-muted">Preset: {selected}. Capture targets are requests, not measured FPS.</div>
            <div className="fb95-fields">{select("Capture target (FPS)",[120,180,240,360,480] as const,controls.captureFps,controls.setCaptureFps)}{select("Blend strength (%)",[0,25,50,75,100] as const,controls.strength,controls.setStrength)}</div>
            <button className="fb95-advanced" type="button" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{advanced?"▾":"▸"} Advanced settings</button>
            {advanced && <>
                <div className="fb95-fields">{select("Processor buffer",[4,8,16] as const,controls.bufferSize,controls.setBufferSize)}{select("Blending mode",["Even","Soft"] as const,controls.mode,controls.setMode)}{select("Renderer",["WebGL2","Auto","Canvas2D"] as const,controls.backend,controls.setBackend)}</div>
                {toggle("GPU texture reuse",controls.reuseTexture,controls.setReuseTexture)}{toggle("Adaptive 30 FPS fallback",controls.adaptive30,controls.setAdaptive30)}{toggle("Floating performance overlay",controls.showMonitor,controls.setMonitor)}
                <small className="fb95-muted">Larger buffers may increase latency. Full-screen sharing may show the overlay and this dialog to viewers.</small>
            </>}
        </section>
        <div className="fb95-row"><button className="fb95-copy" type="button" disabled={!report} onClick={()=>void copy()}>Copy diagnostics</button><span aria-live="polite" className="fb95-muted">{feedback}</span></div>
        <small className="fb95-muted">Render FPS measures engine output requests, not viewer delivery. No automatic diagnostic uploads.</small>
    </div>;
}
export function addFrameBlendingMenu(children: Parameters<NavContextMenuPatchCallback>[0], props: {stream?:{ownerId?:string}}|undefined, read: ReadControls) {
    const self=UserStore.getCurrentUser()?.id;
    if(!self || props?.stream?.ownerId!==self)return;
    children.push(<Menu.MenuSeparator key="fb-separator"/>,<Menu.MenuItem key="fb-menu" id="fb-menu" label="FrameBlending Control Center" action={()=>openModal(props=><Modal {...props} title="FrameBlending" size="xl"><ControlCenter read={read}/></Modal>)}/>);
}
