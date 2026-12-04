import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBuffer, summarizeIntervals, dropPercent } from "./timing.mjs";
test("buffer bounds", () => { assert.equal(normalizeBuffer(undefined),8); assert.equal(normalizeBuffer(4),4); assert.equal(normalizeBuffer(16),16); assert.equal(normalizeBuffer(256),8); });
test("interval statistics", () => {
    assert.deepEqual(summarizeIntervals([]), {count:0,mean:null,p95:null,max:null});
    assert.deepEqual(summarizeIntervals([0,10,20,30,NaN,-1]), {count:4,mean:15,p95:30,max:30});
    assert.equal(summarizeIntervals(Array.from({length:100},(_,i)=>i+1)).p95,95);
});
test("drop ratio", () => { assert.equal(dropPercent(191,505),37.8); assert.equal(dropPercent(0,100),0); assert.equal(dropPercent(null,100),null); assert.equal(dropPercent(2,1),null); assert.equal(dropPercent(0,0),null); });
