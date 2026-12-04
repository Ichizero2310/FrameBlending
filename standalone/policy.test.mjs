import test from "node:test";
import assert from "node:assert/strict";
import { selectOutput, windowCaptureProfiles, stableProbeRate } from "./policy.mjs";
test("reported 59 and 17.6 FPS do not activate 60 FPS blending", () => {
    assert.equal(selectOutput(59, 60, false), null);
    assert.equal(selectOutput(17.6, 60, false), null);
});
test("adaptive 30 is explicit and requires 54 FPS", () => {
    assert.equal(selectOutput(59, 60, true), 30);
    assert.equal(selectOutput(53.9, 60, true), null);
    assert.equal(selectOutput(17.6, 60, true), null);
});
test("60 FPS output threshold and invalid measurements", () => {
    assert.equal(selectOutput(80.9, 60, false), null);
    assert.equal(selectOutput(81, 60, false), 60);
    assert.equal(selectOutput(180, 60, false), 60);
    assert.equal(selectOutput(NaN, 60, true), null);
});

test("window probes use direct track first and one clone fallback", () => {
    const p = windowCaptureProfiles(480);
    assert.deepEqual(p.map(x => x.frameRate), [{max:480},{ideal:480,max:480},{ideal:480},{max:480}]);
    assert.deepEqual(p.map(x => x.clone), [false,false,false,true]);
});
test("window logs from release still fall back; no fake high FPS", () => {
    assert.equal(selectOutput(stableProbeRate(47,47.1,[46,48],true),60,true),null);
    assert.equal(selectOutput(stableProbeRate(49.3,49.3,[49,49.6],true),60,true),null);
    assert.equal(selectOutput(stableProbeRate(6,30.3,[6,6],true),60,true),null);
});
test("stable windows qualify; burst and incomplete sample do not", () => {
    assert.equal(selectOutput(stableProbeRate(130,132,[125,135],true),60,false),60);
    assert.equal(selectOutput(stableProbeRate(100,100,[150,50],true),60,false),null);
    assert.equal(stableProbeRate(180,180,[180,180],false),0);
    assert.equal(stableProbeRate(100,null,[100],true),0);
    assert.equal(stableProbeRate(100,99,[100,100],true),99);
});
