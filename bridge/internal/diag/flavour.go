package diag

import (
	"context"
	"net"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"dartcade/bridge/internal/schema"
)

// Flavour says which Autodarts runs the Board Manager at boardURL, and how it knows. Both
// answer on the same port with the same board core (the Desktop app hosts it in-process), so
// no Board Manager response tells them apart: only the process on the board's machine does,
// and the bridge sees it only when it runs on that machine too.
func Flavour(boardURL string) (schema.BridgeDiagnosticsDataBmFlavour, schema.BridgeDiagnosticsDataBmFlavourFrom) {
	if !isLocal(boardURL) {
		return schema.BridgeDiagnosticsDataBmFlavourUnknown, schema.BridgeDiagnosticsDataBmFlavourFromRemote
	}
	if f := classify(processNames()); f != schema.BridgeDiagnosticsDataBmFlavourUnknown {
		return f, schema.BridgeDiagnosticsDataBmFlavourFromProcess
	}
	return schema.BridgeDiagnosticsDataBmFlavourUnknown, schema.BridgeDiagnosticsDataBmFlavourFromNone
}

// classify names the flavour from the machine's process names (paths or bare names): the
// Desktop app is "autodarts-desktop" (an AppImage on Linux, "Autodarts Desktop" on macOS and
// Windows), the headless service is the "autodarts" binary. A Desktop wins over a stray
// headless binary: it is the one holding the port when both are installed.
func classify(names []string) schema.BridgeDiagnosticsDataBmFlavour {
	found := schema.BridgeDiagnosticsDataBmFlavourUnknown
	for _, n := range names {
		base := strings.ToLower(filepath.Base(strings.ReplaceAll(n, `\`, "/")))
		base = strings.TrimSuffix(strings.TrimSuffix(base, ".exe"), ".appimage")
		switch {
		case strings.Contains(base, "autodarts") && strings.Contains(base, "desktop"):
			return schema.BridgeDiagnosticsDataBmFlavourDesktop
		case base == "autodarts":
			found = schema.BridgeDiagnosticsDataBmFlavourHeadless
		}
	}
	return found
}

// isLocal: boardURL's host is this machine (loopback or one of its own addresses).
func isLocal(boardURL string) bool {
	u, err := url.Parse(boardURL)
	if err != nil {
		return false
	}
	host := u.Hostname()
	ips := []net.IP{net.ParseIP(host)}
	if ips[0] == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		addrs, err := net.DefaultResolver.LookupIPAddr(ctx, host)
		if err != nil {
			return false
		}
		ips = ips[:0]
		for _, a := range addrs {
			ips = append(ips, a.IP)
		}
	}
	own, _ := net.InterfaceAddrs()
	for _, ip := range ips {
		if ip.IsLoopback() {
			return true
		}
		for _, a := range own {
			if n, ok := a.(*net.IPNet); ok && n.IP.Equal(ip) {
				return true
			}
		}
	}
	return false
}
