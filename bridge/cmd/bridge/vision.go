package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"dartcade/bridge/internal/vision"
	"github.com/charmbracelet/log"
)

// runVision is `bridge vision`: the camera prototype on its own, with a local page to calibrate
// the cameras and watch what it scores. It needs the cameras to itself, so Board Manager must be
// stopped first. Nothing is sent to the backend.
func runVision(args []string) {
	fs := flag.NewFlagSet("vision", flag.ExitOnError)
	list := fs.Bool("list", false, "List the cameras and exit")
	listen := fs.String("listen", "localhost:8077", "Address of the local page (use :8077 to reach it from the network)")
	cameras := fs.String("cameras", "", "Comma-separated cameras as --list shows their input (default: all)")
	size := fs.String("size", "1280x720", "Capture size")
	fps := fs.Int("fps", 15, "Shots per second")
	configDir := fs.String("config-dir", "", "Directory holding bridge.toml; vision.json is kept next to it")
	record := fs.String("record", "", "Directory to save each dart's before and after frames in (default: none)")
	noLock := fs.Bool("no-lock", false, "Leave exposure and white balance on automatic")
	fs.Parse(args)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	devs, err := vision.ListDevices(ctx)
	if err != nil {
		log.Fatal(err)
	}
	if *list {
		for _, d := range devs {
			fmt.Println(d.Input)
		}
		return
	}
	devs, err = pickDevices(devs, *cameras)
	if err != nil {
		log.Fatal(err)
	}
	var s vision.Size
	if _, err := fmt.Sscanf(*size, "%dx%d", &s.Width, &s.Height); err != nil {
		log.Fatal("bad --size", "size", *size)
	}
	s.FPS = *fps
	cfgPath, err := configFilePath(*configDir)
	if err != nil {
		log.Fatal(err)
	}

	cams := make([]*vision.Camera, len(devs))
	for i, d := range devs {
		if cams[i], err = vision.OpenCamera(ctx, d, s); err != nil {
			log.Fatal(err)
		}
		log.Info("camera open", "cam", i, "input", d.Input)
	}
	st, err := vision.NewStation(cams, filepath.Join(filepath.Dir(cfgPath), "vision.json"))
	if err != nil {
		log.Fatal(err)
	}
	st.RecordDir = *record
	if !*noLock {
		time.Sleep(3 * time.Second) // let the automatics settle on the lighting first
		for i, d := range devs {
			restore, err := vision.LockSettings(d)
			defer restore()
			st.Locks[i] = "exposure and white balance locked"
			if err != nil {
				st.Locks[i] = "lock: " + err.Error()
				log.Warn("camera settings not (all) locked", "cam", i, "err", err)
			}
		}
	}

	ln, err := net.Listen("tcp", *listen)
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{Handler: st.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go srv.Serve(ln)
	defer srv.Close()
	log.Info("vision page", "url", "http://"+ln.Addr().String(), "calibration", st.CalPath)
	if err := st.Run(ctx, time.Second/time.Duration(*fps)); err != nil && ctx.Err() == nil {
		log.Error("vision stopped", "err", err)
	}
}

// pickDevices is the cameras named in list (comma-separated inputs), or all of them.
func pickDevices(all []vision.Device, list string) ([]vision.Device, error) {
	if list == "" {
		if len(all) == 0 {
			return nil, errors.New("no cameras found (bridge vision --list)")
		}
		return all, nil
	}
	var out []vision.Device
	for _, in := range strings.Split(list, ",") {
		found := false
		for _, d := range all {
			if d.Input == strings.TrimSpace(in) {
				out, found = append(out, d), true
			}
		}
		if !found {
			return nil, fmt.Errorf("no camera %q (bridge vision --list)", in)
		}
	}
	return out, nil
}
