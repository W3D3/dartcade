package webhook

import (
	"context"
	"net/http"
	"time"
)

type job struct {
	r  Request
	at time.Time
}

// Queue sends requests a few at a time and reports each result. A full queue answers "Bridge
// busy" at once; a request that waited past QueueTTL answers "Expired" instead of sending late.
type Queue struct {
	jobs   chan job
	hc     *http.Client
	report func(Result)
	now    func() time.Time
}

func NewQueue(hc *http.Client, report func(Result)) *Queue {
	return &Queue{jobs: make(chan job, QueueSize), hc: hc, report: report, now: time.Now}
}

// Add queues a request without blocking.
func (q *Queue) Add(r Request) {
	select {
	case q.jobs <- job{r: r, at: q.now()}:
	default:
		q.report(Result{ID: r.ID, Error: "Bridge busy"})
	}
}

// Run sends until ctx ends.
func (q *Queue) Run(ctx context.Context) {
	done := make(chan struct{})
	for range Workers {
		go func() {
			defer func() { done <- struct{}{} }()
			for {
				select {
				case <-ctx.Done():
					return
				case j := <-q.jobs:
					if q.now().Sub(j.at) > QueueTTL {
						q.report(Result{ID: j.r.ID, Error: "Expired: waited too long to send"})
						continue
					}
					q.report(Send(ctx, q.hc, j.r))
				}
			}
		}()
	}
	for range Workers {
		<-done
	}
}
