package transport

import (
	"encoding/json"
	"os"
	"testing"
)

func readJSON(t *testing.T, path string, v any) {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, v); err != nil {
		t.Fatal(err)
	}
}

func TestLevelMatchesSchema(t *testing.T) {
	var doc struct {
		Level int `json:"x-adbridge-level"`
	}
	readJSON(t, "../../../schema/adbridge-v1.json", &doc)
	if doc.Level != level {
		t.Fatalf("level = %d, schema x-adbridge-level = %d", level, doc.Level)
	}
}

// bridge/compat.json ships with each bridge release: the lowest server level the bridge works with
func TestCompatAsksNoMoreThanTheBridgeKnows(t *testing.T) {
	var compat struct {
		MinServerLevel int `json:"min_server_level"`
	}
	readJSON(t, "../../compat.json", &compat)
	if compat.MinServerLevel < 1 || compat.MinServerLevel > level {
		t.Fatalf("min_server_level = %d, want 1..%d", compat.MinServerLevel, level)
	}
}
