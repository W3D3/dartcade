package webhook

import (
	"context"
	"encoding/json"

	"dartcade/bridge/internal/schema"
	"github.com/charmbracelet/log"
)

// Handler takes the backend's webhook.send messages, sends them through a Queue and answers each
// with a webhook.result. Header values stay in memory for the request and are never logged.
type Handler struct {
	q *Queue
}

func NewHandler(send func(v any)) *Handler {
	return &Handler{q: NewQueue(NewClient(AllowLoopback()), func(r Result) { send(resultMessage(r)) })}
}

// Run sends until ctx ends.
func (h *Handler) Run(ctx context.Context) { h.q.Run(ctx) }

// Handle queues a webhook.send; false for any other kind.
func (h *Handler) Handle(kind string, data json.RawMessage) bool {
	if kind != "webhook.send" {
		return false
	}
	var d schema.WebhookSendData
	if err := json.Unmarshal(data, &d); err != nil {
		log.Debug("webhook.send: malformed, dropped", "err", err)
		return true
	}
	h.q.Add(Request{ID: d.Id, Method: string(d.Method), URL: d.Url, Headers: d.Headers, Body: d.Body, TimeoutMs: d.TimeoutMs, Retry: d.Retry})
	return true
}

func resultMessage(r Result) schema.WebhookResultMessage {
	data := schema.WebhookResultData{Id: r.ID, DurationMs: r.DurationMs, Status: r.Status}
	if r.Error != "" {
		data.Error = &r.Error
	}
	if r.Excerpt != "" {
		data.Excerpt = &r.Excerpt
	}
	return schema.WebhookResultMessage{Kind: "webhook.result", Data: data}
}
