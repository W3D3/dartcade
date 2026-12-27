// Package webhook sends a player's local webhooks: requests the backend rendered, sent from the
// board's machine to an address on its own network (docs/superpowers/specs/2026-12-26-webhooks-design.md,
// Local delivery). The bridge holds no rules or templates; it is the guard that keeps a backend
// from using it as a proxy: only LAN addresses, checked on the address each connection dials.
package webhook

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"os"
	"strings"
	"syscall"
	"time"
)

const (
	// MaxTimeout caps what the backend may ask for.
	MaxTimeout = 5 * time.Second
	// MaxBody is the largest request body sent; ExcerptBytes the most of an answer read back.
	MaxBody      = 16 * 1024
	ExcerptBytes = 512
	responseRead = 4 * 1024
	// QueueSize requests wait at most, QueueTTL long; Workers send at once.
	QueueSize = 32
	QueueTTL  = 10 * time.Second
	Workers   = 2
	retryWait = 500 * time.Millisecond
)

// Request is one webhook.send from the backend.
type Request struct {
	ID        string
	Method    string
	URL       string
	Headers   map[string]string
	Body      *string
	TimeoutMs int
	Retry     bool
}

// Result is what goes back as webhook.result. Status is nil when no answer came.
type Result struct {
	ID         string
	Status     *int
	DurationMs int
	Error      string
	Excerpt    string
}

var (
	cgnat    = netip.MustParsePrefix("100.64.0.0/10")
	metadata = netip.MustParseAddr("169.254.169.254")
)

// LAN reports whether the bridge may send to an address: private (RFC 1918, ULA), link-local
// (never the cloud metadata address), CGNAT (Tailscale), and loopback only when allowed.
func LAN(ip netip.Addr, allowLoopback bool) bool {
	ip = ip.Unmap()
	switch {
	case ip.IsLoopback():
		return allowLoopback
	case ip == metadata:
		return false
	case ip.IsPrivate(), ip.IsLinkLocalUnicast(), ip.Is4() && cgnat.Contains(ip):
		return true
	}
	return false
}

// ErrNotLAN is the refusal of an address off the local network.
var ErrNotLAN = errors.New("not on the local network")

// NewClient is an http.Client that connects only to LAN addresses, checked on the resolved IP
// each connection dials, never follows redirects and ignores proxy settings.
func NewClient(allowLoopback bool) *http.Client {
	dialer := &net.Dialer{
		Timeout: MaxTimeout,
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			ip, err := netip.ParseAddr(host)
			if err != nil || !LAN(ip, allowLoopback) {
				return fmt.Errorf("%s is %w", host, ErrNotLAN)
			}
			return nil
		},
	}
	return &http.Client{
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport:     &http.Transport{DialContext: dialer.DialContext, DisableKeepAlives: true},
	}
}

// AllowLoopback is DARTCADE_WEBHOOK_ALLOW_LOOPBACK=1, for a test stub on the bridge's own machine.
func AllowLoopback() bool { return os.Getenv("DARTCADE_WEBHOOK_ALLOW_LOOPBACK") == "1" }

// Send makes one request (and its one retry after a network error, when asked).
func Send(ctx context.Context, hc *http.Client, r Request) Result {
	res := try(ctx, hc, r)
	if r.Retry && res.Status == nil && !strings.Contains(res.Error, ErrNotLAN.Error()) && ctx.Err() == nil {
		select {
		case <-time.After(retryWait):
			res = try(ctx, hc, r)
		case <-ctx.Done():
		}
	}
	return res
}

func try(ctx context.Context, hc *http.Client, r Request) Result {
	started := time.Now()
	fail := func(msg string) Result {
		return Result{ID: r.ID, DurationMs: int(time.Since(started).Milliseconds()), Error: msg}
	}
	timeout := time.Duration(r.TimeoutMs) * time.Millisecond
	if timeout <= 0 || timeout > MaxTimeout {
		timeout = MaxTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if !strings.HasPrefix(r.URL, "http://") && !strings.HasPrefix(r.URL, "https://") {
		return fail("Use http:// or https://")
	}
	var body io.Reader
	if r.Body != nil {
		if len(*r.Body) > MaxBody {
			return fail("The body is over 16 KB")
		}
		body = strings.NewReader(*r.Body)
	}
	req, err := http.NewRequestWithContext(ctx, r.Method, r.URL, body)
	if err != nil {
		return fail("Not a web address")
	}
	for k, v := range r.Headers {
		req.Header.Set(k, v)
	}
	resp, err := hc.Do(req)
	if err != nil {
		return fail(errorText(err, ctx, timeout))
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, responseRead))
	status := resp.StatusCode
	out := Result{ID: r.ID, Status: &status, DurationMs: int(time.Since(started).Milliseconds()), Excerpt: excerpt(b)}
	if status < 200 || status > 299 {
		out.Error = fmt.Sprintf("HTTP %d", status)
	}
	return out
}

func errorText(err error, ctx context.Context, timeout time.Duration) string {
	switch {
	case errors.Is(err, ErrNotLAN):
		var op *net.OpError
		if errors.As(err, &op) && op.Err != nil {
			return "Refused: " + op.Err.Error()
		}
		return "Refused: " + ErrNotLAN.Error()
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return fmt.Sprintf("Timed out after %g s", timeout.Seconds())
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		return "No such host"
	}
	return "Could not connect"
}

// excerpt is the start of an answer as text, cut on a rune boundary.
func excerpt(b []byte) string {
	s := strings.ToValidUTF8(string(b), "")
	if len(s) <= ExcerptBytes {
		return s
	}
	cut := ExcerptBytes
	for cut > 0 && !isRuneStart(s[cut]) {
		cut--
	}
	return s[:cut]
}

func isRuneStart(b byte) bool { return b&0xC0 != 0x80 }
