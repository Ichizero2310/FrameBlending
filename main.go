package main

import (
	"bufio"
	"embed"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

//go:embed payload
var payload embed.FS

var out io.Writer = os.Stdout

func logf(format string, args ...any)       { fmt.Fprintf(out, format, args...) }
func readAsset(name string) ([]byte, error) { return payload.ReadFile("payload/" + name) }
func norm(s string) string                  { return strings.ReplaceAll(strings.TrimPrefix(s, "\ufeff"), "\r\n", "\n") }
func checkFile(path string) error {
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("Not a regular file: %s", path)
	}
	return nil
}
func write(path string, b []byte) error { return os.WriteFile(path, b, 0644) }
func replaceOnce(s, old, new string) (string, error) {
	if strings.Count(s, old) != 1 {
		return "", errors.New("Expected exactly one v0.8 picker anchor; no changes made")
	}
	return strings.Replace(s, old, new, 1), nil
}
func patchPicker(s string) (string, error) {
	s = norm(s)
	old, _ := readAsset("bridge/picker-old.txt")
	new, _ := readAsset("bridge/picker-new.txt")
	// v0.8 installer inserted a fixed block; accept only the exact block, ignoring indentation and line endings.
	lines := strings.Split(strings.TrimSpace(string(old)), "\n")
	parts := make([]string, 0, len(lines))
	for _, line := range lines {
		parts = append(parts, `[ \t]*`+regexp.QuoteMeta(strings.TrimSpace(line))+`[ \t]*`)
	}
	re := regexp.MustCompile(`(?m)^` + strings.Join(parts, `\n`) + `$`)
	matches := re.FindAllStringIndex(s, -1)
	if len(matches) != 1 {
		return "", errors.New("Expected one v0.8 FrameBlending picker panel; no changes made")
	}
	m := matches[0]
	s = s[:m[0]] + string(new) + s[m[1]:]
	return replaceOnce(s, `import { FrameBlendingSettings } from "./FrameBlendingSettings";`+"\n", "")
}
func confirm(reader *bufio.Reader, prompt string) bool {
	logf("%s [y/N]: ", prompt)
	line, _ := reader.ReadString('\n')
	return strings.EqualFold(strings.TrimSpace(line), "y")
}
func runBuild(dir, args string) error {
	logf("\nBuilding %s (%s)\n", dir, args)
	cmd := exec.Command("cmd.exe", "/d", "/c", "pnpm.cmd "+args)
	cmd.Dir = dir
	cmd.Stdout = out
	cmd.Stderr = out
	return cmd.Run()
}
func install(home string, reader *bufio.Reader) error {
	v := filepath.Join(home, "Vencord")
	s := filepath.Join(home, "Vesktop")
	for _, dir := range []string{v, s} {
		if err := checkFile(filepath.Join(dir, "package.json")); err != nil {
			return fmt.Errorf("Expected existing source checkout: %s: %w", dir, err)
		}
		if _, err := os.Stat(filepath.Join(dir, "node_modules")); err != nil {
			return fmt.Errorf("Dependencies missing in %s; setup needs the already working local checkout", dir)
		}
	}
	if _, err := exec.LookPath("pnpm.cmd"); err != nil {
		return errors.New("pnpm.cmd not found on PATH; use the same Windows account where v0.8 was built")
	}
	fix := filepath.Join(s, "src", "renderer", "patches", "screenShareFixes.ts")
	picker := filepath.Join(s, "src", "renderer", "components", "ScreenSharePicker.tsx")
	bridge := filepath.Join(s, "src", "renderer", "patches", "frameBlendingBridge.ts")
	plug := filepath.Join(v, "src", "userplugins", "frameBlendingVesktop")
	launcher := filepath.Join(s, "Launch-FrameBlending-v09.cmd")
	for _, path := range []string{bridge, plug, launcher} {
		if _, err := os.Lstat(path); err == nil {
			return fmt.Errorf("Destination already exists: %s; no changes made", path)
		} else if !os.IsNotExist(err) {
			return err
		}
	}
	fixOld, err := os.ReadFile(fix)
	if err != nil {
		return err
	}
	pickerOld, err := os.ReadFile(picker)
	if err != nil {
		return err
	}
	expected, _ := readAsset("bridge/expected-v08.ts")
	if norm(string(fixOld)) != norm(string(expected)) {
		return errors.New("screenShareFixes.ts does not match working v0.8; no changes made")
	}
	pickerNew, err := patchPicker(string(pickerOld))
	if err != nil {
		return err
	}
	fixNew, _ := readAsset("bridge/screenShareFixes.ts")
	bridgeNew, _ := readAsset("bridge/frameBlendingBridge.ts")
	logf("\nFrameBlending v0.9 local-build setup\nVencord: %s\nVesktop: %s\n\nClose BOTH Discord and Vesktop before continuing.\nThis installs a Vencord userplugin and a small Vesktop bridge; builds both local repos using pnpm.\nNo administrator rights, no PowerShell, no account/config changes.\nSource files backed up; build outputs are regenerated.\n", v, s)
	if !confirm(reader, "Install and build now?") {
		return errors.New("Cancelled; no files changed")
	}
	backup := filepath.Join(home, "FrameBlending-v08-backup-"+time.Now().Format("20060102-150405.000"))
	if err = os.Mkdir(backup, 0700); err != nil {
		return err
	}
	if err = write(filepath.Join(backup, "screenShareFixes.ts"), fixOld); err != nil {
		return err
	}
	if err = write(filepath.Join(backup, "ScreenSharePicker.tsx"), pickerOld); err != nil {
		return err
	}
	logf("Backup: %s\n", backup)
	changed := false
	success := false
	defer func() {
		if changed && !success {
			logf("\nBuild/install failed. Restoring changed source files...\n")
			for _, pair := range []struct {
				p string
				b []byte
			}{{fix, fixOld}, {picker, pickerOld}} {
				if e := write(pair.p, pair.b); e != nil {
					logf("Restore failed %s: %v\n", pair.p, e)
				}
			}
			for _, p := range []string{bridge, launcher} {
				if e := os.Remove(p); e != nil && !os.IsNotExist(e) {
					logf("Remove failed: %v\n", e)
				}
			}
			for _, n := range []string{"index.ts", "capture.ts", "engine.ts"} {
				_ = os.Remove(filepath.Join(plug, n))
			}
			_ = os.Remove(plug)
			logf("Build outputs may be partial; rebuild original sources before launching. Backup: %s\n", backup)
		}
	}()
	if err = os.MkdirAll(filepath.Dir(plug), 0755); err != nil {
		return err
	}
	if err = os.Mkdir(plug, 0755); err != nil {
		return err
	}
	changed = true
	for _, name := range []string{"index.ts", "capture.ts", "engine.ts"} {
		b, e := readAsset("frameBlendingVesktop/" + name)
		if e != nil {
			return e
		}
		if e = write(filepath.Join(plug, name), b); e != nil {
			return e
		}
	}
	for _, pair := range []struct {
		p string
		b []byte
	}{{fix, fixNew}, {picker, []byte(pickerNew)}, {bridge, bridgeNew}} {
		if err = write(pair.p, pair.b); err != nil {
			return err
		}
	}
	if err = runBuild(v, "build --dev"); err != nil {
		return fmt.Errorf("Vencord build failed: %w", err)
	}
	for _, name := range []string{"vencordDesktopMain.js", "vencordDesktopPreload.js", "vencordDesktopRenderer.js"} {
		if err = checkFile(filepath.Join(v, "dist", name)); err != nil {
			return fmt.Errorf("Expected desktop build missing: %w", err)
		}
	}
	if err = runBuild(s, "build:dev"); err != nil {
		return fmt.Errorf("Vesktop build failed: %w", err)
	}
	if err = checkFile(filepath.Join(s, "dist", "js", "main.js")); err != nil {
		return fmt.Errorf("Vesktop main build missing: %w", err)
	}
	if err = write(launcher, []byte("@echo off\r\ncd /d \"%~dp0\"\r\ncall pnpm.cmd exec electron .\r\nif errorlevel 1 pause\r\n")); err != nil {
		return err
	}
	success = true
	logf("\nINSTALL COMPLETE.\nLaunch: %s\nIn Vesktop: Settings > Vesktop Settings > Open Developer Settings > Vencord Location > Change\nSelect: %s\nFully restart Vesktop, then enable FrameBlendingVesktop in Vencord Plugins.\nChoose Entire screen, 720p60, share audio as desired. No Console commands.\nBackup: %s\n", launcher, filepath.Join(v, "dist"), backup)
	if confirm(reader, "Open Vesktop now?") {
		cmd := exec.Command("cmd.exe", "/d", "/c", "start \"\" Launch-FrameBlending-v09.cmd")
		cmd.Dir = s
		if err = cmd.Start(); err != nil {
			logf("Launch manually: %v\n", err)
		}
	}
	return nil
}
func main() {
	if runtime.GOOS != "windows" {
		fmt.Println("Windows setup only.")
		return
	}
	home, err := os.UserHomeDir()
	if err != nil {
		fmt.Println(err)
		return
	}
	reader := bufio.NewReader(os.Stdin)
	if f, e := os.Create(filepath.Join(home, "FrameBlending-v09-install.log")); e == nil {
		defer f.Close()
		out = io.MultiWriter(os.Stdout, f)
	}
	if err = install(home, reader); err != nil {
		logf("\nSETUP STOPPED: %v\n", err)
	}
	logf("\nPress Enter to close. Log: %s\n", filepath.Join(home, "FrameBlending-v09-install.log"))
	_, _ = reader.ReadString('\n')
}
