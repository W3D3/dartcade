package webhook

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"dartcade/bridge/internal/schema"
)

func TestHandlerAnswersAWebhookSend(t *testing.T) {
	t.Setenv("DARTCADE_WEBHOOK_ALLOW_LOOPBACK", "1")
	s := stub(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(r.Header.Get("Authorization")))
	})
	got := make(chan schema.WebhookResultMessage, 1)
	h := NewHandler(func(v any) { got <- v.(schema.WebhookResultMessage) })
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go h.Run(ctx)

	if h.Handle("wled.apply", nil) {
		t.Fatal("took another kind")
	}
	if !h.Handle("webhook.send", json.RawMessage(`{"id":"x"}`)) {
		t.Fatal("a malformed webhook.send is still its own")
	}
	msg := `{"id":"w1","method":"POST","url":"` + s.URL + `","headers":{"Authorization":"Bearer t"},"body":"{}","timeout_ms":2000,"retry":false}`
	h.Handle("webhook.send", json.RawMessage(msg))
	select {
	case m := <-got:
		if m.Kind != "webhook.result" || m.Data.Id != "w1" || m.Data.Status == nil || *m.Data.Status != 201 || m.Data.Excerpt == nil || *m.Data.Excerpt != "Bearer t" || m.Data.Error != nil {
			t.Fatalf("got %+v", m)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("no webhook.result")
	}
}
