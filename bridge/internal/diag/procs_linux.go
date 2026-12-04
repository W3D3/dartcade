package diag

import (
	"bytes"
	"os"
	"path/filepath"
)

// processNames lists argv[0] of every process the bridge may read in /proc.
func processNames() []string {
	dirs, _ := filepath.Glob("/proc/[0-9]*/cmdline")
	names := make([]string, 0, len(dirs))
	for _, f := range dirs {
		b, err := os.ReadFile(f)
		if err != nil || len(b) == 0 {
			continue
		}
		if i := bytes.IndexByte(b, 0); i >= 0 {
			b = b[:i]
		}
		names = append(names, string(b))
	}
	return names
}
