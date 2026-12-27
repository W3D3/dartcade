package webhook

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestLAN(t *testing.T) {
	for addr, want := range map[string]bool{
		"192.168.0.123":      true,
		"10.1.2.3":           true,
		"172.16.0.9":         true,
		"169.254.10.10":      true,
		"100.101.102.103":    true,
		"fd12::1":            true,
		"fe80::1":            true,
		"::ffff:192.168.1.5": true,
		"169.254.169.254":    false,
		"127.0.0.1":          false,
		"::1":                false,
		"93.184.216.34":      false,
		"8.8.8.8":            false,
		"2606:4700::1111":    false,
		"0.0.0.0":            false,
		"224.0.0.251":        false,
	} {
		if got := LAN(netip.MustParseAddr(addr), false); got != want {
			t.Errorf("LAN(%s) = %v, want %v", addr, got, want)
		}
	}
	if !LAN(netip.MustParseAddr("127.0.0.1"), true) {
		t.Error("loopback refused with the override on")
	}
}

func stub(t *testing.T, h http.HandlerFunc) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	return s
}

func str(s string) *string { return &s }

func TestSendRefusesLoopbackByDefault(t *testing.T) {
	var hit atomic.Bool
	s := stub(t, func(http.ResponseWriter, *http.Request) { hit.Store(true) })
	res := Send(context.Background(), NewClient(false), Request{ID: "1", Method: "POST", URL: s.URL, TimeoutMs: 1000, Retry: true})
	if res.Status != nil || !strings.HasPrefix(res.Error, "Refused: 127.0.0.1 is not on the local network") || hit.Load() {
		t.Fatalf("got %+v, hit %v", res, hit.Load())
	}
}

func TestSendRefusesPublicNamesAtDialTime(t *testing.T) {
	// localhost resolves to loopback: refused on the dialled address, whatever the name says
	res := Send(context.Background(), NewClient(false), Request{ID: "1", Method: "GET", URL: "http://localhost:9/", TimeoutMs: 1000})
	if !strings.HasPrefix(res.Error, "Refused:") {
		t.Fatalf("got %+v", res)
	}
}

func TestSendDeliversWithHeadersAndBody(t *testing.T) {
	s := stub(t, func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		_, _ = w.Write([]byte(r.Method + " " + r.Header.Get("Authorization") + " " + string(b)))
	})
	res := Send(context.Background(), NewClient(true), Request{
		ID: "7", Method: "POST", URL: s.URL + "/api/webhook/x", Headers: map[string]string{"Authorization": "Bearer t"}, Body: str(`{"s":140}`), TimeoutMs: 2000,
	})
	if res.Status == nil || *res.Status != 200 || res.Error != "" || res.Excerpt != `POST Bearer t {"s":140}` || res.ID != "7" {
		t.Fatalf("got %+v", res)
	}
}

func TestSendNeverFollowsRedirects(t *testing.T) {
	var hits atomic.Int32
	s := stub(t, func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		http.Redirect(w, r, "http://8.8.8.8/", http.StatusFound)
	})
	res := Send(context.Background(), NewClient(true), Request{ID: "1", Method: "GET", URL: s.URL, TimeoutMs: 1000})
	if res.Status == nil || *res.Status != 302 || res.Error != "HTTP 302" || hits.Load() != 1 {
		t.Fatalf("got %+v after %d hits", res, hits.Load())
	}
}

func TestSendTimesOutAndCapsSizes(t *testing.T) {
	block := make(chan struct{})
	slow := stub(t, func(http.ResponseWriter, *http.Request) { <-block })
	// After the stub's cleanup is registered, so it runs first: the handler returns before Close waits on it
	t.Cleanup(func() { close(block) })
	start := time.Now()
	res := Send(context.Background(), NewClient(true), Request{ID: "1", Method: "GET", URL: slow.URL, TimeoutMs: 200})
	if res.Error != "Timed out after 0.2 s" || time.Since(start) > 2*time.Second {
		t.Fatalf("got %+v", res)
	}
	big := stub(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(strings.Repeat("é", 100_000))) })
	res = Send(context.Background(), NewClient(true), Request{ID: "1", Method: "GET", URL: big.URL, TimeoutMs: 2000})
	if len(res.Excerpt) > ExcerptBytes || !strings.HasPrefix(res.Excerpt, "éé") {
		t.Fatalf("excerpt of %d bytes", len(res.Excerpt))
	}
	res = Send(context.Background(), NewClient(true), Request{ID: "1", Method: "POST", URL: big.URL, Body: str(strings.Repeat("x", MaxBody+1)), TimeoutMs: 2000})
	if res.Error != "The body is over 16 KB" {
		t.Fatalf("got %+v", res)
	}
}

func TestSendRetriesOnceAfterANetworkError(t *testing.T) {
	s := stub(t, func(w http.ResponseWriter, _ *http.Request) {})
	url := s.URL
	s.Close()
	start := time.Now()
	res := Send(context.Background(), NewClient(true), Request{ID: "1", Method: "GET", URL: url, TimeoutMs: 500, Retry: true})
	if res.Status != nil || res.Error != "Could not connect" || time.Since(start) < retryWait {
		t.Fatalf("got %+v in %v", res, time.Since(start))
	}
}

func TestQueueReportsBusyAndExpired(t *testing.T) {
	var mu sync.Mutex
	var got []Result
	report := func(r Result) {
		mu.Lock()
		got = append(got, r)
		mu.Unlock()
	}
	q := NewQueue(NewClient(true), report)
	for i := range QueueSize + 1 {
		q.Add(Request{ID: string(rune('a' + i%26)), URL: "http://127.0.0.1:9/"})
	}
	mu.Lock()
	if len(got) != 1 || got[0].Error != "Bridge busy" {
		t.Fatalf("got %+v", got)
	}
	got = nil
	mu.Unlock()

	q = NewQueue(NewClient(true), report)
	q.now = func() time.Time { return time.Unix(0, 0) }
	q.Add(Request{ID: "old", URL: "http://127.0.0.1:9/"})
	q.now = func() time.Time { return time.Unix(0, 0).Add(QueueTTL + time.Second) }
	ctx, cancel := context.WithCancel(context.Background())
	go q.Run(ctx)
	deadline := time.Now().Add(2 * time.Second)
	for {
		mu.Lock()
		n := len(got)
		mu.Unlock()
		if n > 0 || time.Now().After(deadline) {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	mu.Lock()
	defer mu.Unlock()
	if len(got) != 1 || got[0].ID != "old" || !strings.HasPrefix(got[0].Error, "Expired") {
		t.Fatalf("got %+v", got)
	}
}
