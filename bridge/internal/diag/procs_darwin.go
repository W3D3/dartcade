package diag

import (
	"os/exec"
	"strings"
)

// processNames lists the executable path of every process.
func processNames() []string {
	out, err := exec.Command("ps", "-axo", "comm=").Output()
	if err != nil {
		return nil
	}
	return strings.Split(string(out), "\n")
}
