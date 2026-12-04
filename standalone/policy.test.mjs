import test from "node:test";
import assert from "node:assert/strict";
import { selectOutput } from "./policy.mjs";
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
