package main

import (
	"strings"
	"testing"
)

func TestPicker(t *testing.T) {
	old, _ := readAsset("bridge/picker-old.txt")
	s := "import { FrameBlendingSettings } from \"./FrameBlendingSettings\";\n" + string(old) + "\n"
	for _, in := range []string{s, strings.ReplaceAll(s, "\n", "\r\n")} {
		o, e := patchPicker(in)
		if e != nil || strings.Contains(o, "<FrameBlendingSettings") || !strings.Contains(o, "FrameBlendingVesktop") {
			t.Fatalf("%v %s", e, o)
		}
	}
	if _, e := patchPicker(s + s); e == nil {
		t.Fatal("accepted duplicate")
	}
	if _, e := patchPicker("other"); e == nil {
		t.Fatal("accepted wrong version")
	}
}
