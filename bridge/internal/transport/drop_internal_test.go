package transport

import (
	"bytes"
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/camera"
	"github.com/charmbracelet/log"
	"github.com/coder/websocket"
)

// Every dropped connection leaves one line saying why, how long it was up and when the backend
// last sent a frame: a stalled link used to drop without a word (issue 712).
func TestADroppedConnectionLogsWhy(t *testing.T) {
	var out bytes.Buffer
	log.SetOutput(&out)
	defer log.SetOutput(nil)

	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer c.CloseNow()
		c.Read(r.Context()) //nolint // the hello
		c.Write(r.Context(), websocket.MessageText, []byte(`{"ack":0}`))
		time.Sleep(100 * time.Millisecond)
		c.Close(4000, "going away for a test")
	}))
	defer s.Close()

	tr := New(Config{BackendURL: "ws" + strings.TrimPrefix(s.URL, "http"), BridgeID: "br", BootID: "bt"})
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	tr.Start(ctx) //nolint

	line := ""
	for _, l := range strings.Split(out.String(), "\n") {
		if strings.Contains(l, "backend connection dropped") {
			line = l
			break
		}
	}
	for _, want := range []string{"code=4000", "up=", "since_last_frame="} {
		if !strings.Contains(line, want) {
			t.Errorf("drop line %q lacks %s; log:\n%s", line, want, out.String())
		}
	}
}

// The backend's silence sweep pings each bridge and counts the pong: the bridge's reader must
// answer it while the send loop is busy with large messages.
func TestAPingIsAnsweredWhileLargeMessagesGoOut(t *testing.T) {
	pinged := make(chan error, 1)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer c.CloseNow()
		c.SetReadLimit(-1)
		c.Read(r.Context()) //nolint // the hello
		reading := make(chan struct{})
		go func() {
			defer close(reading)
			for {
				if _, _, err := c.Read(r.Context()); err != nil {
					return
				}
				time.Sleep(20 * time.Millisecond) // a slow uplink
			}
		}()
		time.Sleep(50 * time.Millisecond)
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		pinged <- c.Ping(ctx)
		<-reading
	}))
	defer s.Close()

	tr := New(Config{BackendURL: "ws" + strings.TrimPrefix(s.URL, "http"), BridgeID: "br", BootID: "bt"})
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	go tr.Start(ctx) //nolint
	for !tr.Connected() {
		time.Sleep(5 * time.Millisecond)
	}
	big := camera.Still{Cam: 0, CapturedAt: time.Now(), JPEG: bytes.Repeat([]byte{0xff}, 512<<10)}
	for range 20 {
		tr.SendStill(big)
	}
	if err := <-pinged; err != nil {
		t.Fatalf("ping not answered while stills went out: %v", err)
	}
}

// slowConn sends about 100 KB/s, like a Pi on poor Wi-Fi.
type slowConn struct{ net.Conn }

func (c slowConn) Write(p []byte) (int, error) {
	n := 0
	for len(p) > 0 {
		k := min(len(p), 1024)
		time.Sleep(10 * time.Millisecond)
		m, err := c.Conn.Write(p[:k])
		n += m
		if err != nil {
			return n, err
		}
		p = p[k:]
	}
	return n, nil
}

// A still that takes longer than a pong's 5 s deadline to go out must not hold the pong back:
// coder/websocket writes a frame under one lock, so write sends a message in small frames.
func TestAPingIsAnsweredWhileASlowStillGoesOut(t *testing.T) {
	pinged := make(chan error, 1)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer c.CloseNow()
		c.SetReadLimit(-1)
		go func() {
			for {
				if _, _, err := c.Read(r.Context()); err != nil {
					return
				}
			}
		}()
		time.Sleep(500 * time.Millisecond)
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		pinged <- c.Ping(ctx)
	}))
	defer s.Close()

	dial := func(ctx context.Context, network, addr string) (net.Conn, error) {
		c, err := (&net.Dialer{}).DialContext(ctx, network, addr)
		return slowConn{c}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http"),
		&websocket.DialOptions{HTTPClient: &http.Client{Transport: &http.Transport{DialContext: dial}}})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	go func() {
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				return
			}
		}
	}()
	// About 700 KB as JSON: 7 s at this speed
	go write(ctx, conn, StillMessage(camera.Still{CapturedAt: time.Now(), JPEG: bytes.Repeat([]byte{0xff}, 512<<10)})) //nolint

	if err := <-pinged; err != nil {
		t.Fatalf("ping not answered while a slow still went out: %v", err)
	}
}
