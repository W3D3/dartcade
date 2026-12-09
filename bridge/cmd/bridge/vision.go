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
	if len(args) > 0 && args[0] == "bench" {
		runVisionBench(args[1:])
		return
	}
	if len(args) > 0 && args[0] == "label" {
		runVisionLabel(args[1:])
		return
	}
	fs := flag.NewFlagSet("vision", flag.ExitOnError)
	list := fs.Bool("list", false, "List the cameras and exit")
	listen := fs.String("listen", "localhost:8077", "Address of the local page (use :8077 to reach it from the network)")
	cameras := fs.String("cameras", "", "Comma-separated cameras as --list shows their input (default: all)")
	size := fs.String("size", "1280x720", "Capture size")
	fps := fs.Int("fps", 30, "Shots per second (15 if the machine struggles)")
	configDir := fs.String("config-dir", "", "Directory holding bridge.toml; vision.json is kept next to it")
	record := fs.String("record", "", "Dataset directory to record every dart's before and after frames and its label in (default: keep them in memory)")
	noLock := fs.Bool("no-lock", false, "Leave exposure and white balance on automatic")
	threshold := fs.Int("threshold", 25, "Gray levels a pixel must change by to count as changed")
	motion := fs.Float64("motion", 0.2, "Percent of the board's pixels that must change between two shots for something to have moved")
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
	data, err := vision.OpenDataset(*record)
	if err != nil {
		log.Fatal(err)
	}
	st, err := vision.NewStation(cams, filepath.Join(filepath.Dir(cfgPath), "vision.json"), data,
		vision.Tuning{Threshold: uint8(*threshold), MotionShare: *motion / 100})
	if err != nil {
		log.Fatal(err)
	}
	if !*noLock {
		time.Sleep(3 * time.Second) // let the automatics settle on the lighting first
		for i, d := range devs {
			restore, summary, err := vision.LockSettings(d)
			defer restore()
			if err != nil {
				summary = "settings not locked: " + err.Error()
			}
			st.Locks[i] = summary
			log.Info("camera settings", "cam", i, "settings", summary)
		}
	}

	ln, err := net.Listen("tcp", *listen)
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{Handler: st.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go srv.Serve(ln)
	defer srv.Close()
	log.Info("vision page", "url", "http://"+ln.Addr().String(), "calibration", st.CalPath, "dataset", *record)
	if err := st.Run(ctx, time.Second/time.Duration(*fps)); err != nil && ctx.Err() == nil {
		log.Error("vision stopped", "err", err)
	}
	data.Wait() // the last records' frames, so none is left half written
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

// runVisionBench is `bridge vision bench DIR`: the detector on a recorded dataset or an admin
// sample export, as tallies, and optionally a JUnit report (CI) and a page of the darts it got wrong.
func runVisionBench(args []string) {
	fs := flag.NewFlagSet("vision bench", flag.ExitOnError)
	threshold := fs.Int("threshold", 25, "Gray levels a pixel must change by")
	minArea := fs.Int("min-area", 40, "Smallest blob, in pixels")
	junit := fs.String("junit", "", "Write a JUnit report (one test per dart) to this file")
	report := fs.String("report", "", "Write a page of the darts it got wrong (index.html and its images) to this directory")
	fs.Parse(args)
	if fs.NArg() != 1 {
		log.Fatal("usage: bridge vision bench [flags] DIR")
	}
	results, err := vision.RunBench(fs.Arg(0), uint8(*threshold), *minArea)
	if err != nil {
		log.Fatal(err)
	}
	vision.WriteSummary(os.Stdout, results)
	if *junit != "" {
		f, err := os.Create(*junit)
		if err != nil {
			log.Fatal(err)
		}
		if err := errors.Join(vision.WriteJUnit(f, results), f.Close()); err != nil {
			log.Fatal(err)
		}
	}
	if *report != "" {
		if err := vision.WriteReport(*report, results); err != nil {
			log.Fatal(err)
		}
		fmt.Println("report:", filepath.Join(*report, "index.html"))
	}
}

// runVisionLabel is `bridge vision label DIR`: a page to label a recorded dataset.
func runVisionLabel(args []string) {
	fs := flag.NewFlagSet("vision label", flag.ExitOnError)
	listen := fs.String("listen", "localhost:8078", "Address of the labelling page")
	fs.Parse(args)
	if fs.NArg() != 1 {
		log.Fatal("usage: bridge vision label [--listen addr] DIR")
	}
	if _, err := os.Stat(filepath.Join(fs.Arg(0), "dataset.json")); err != nil {
		log.Fatal("not a dataset recorded by bridge vision --record", "dir", fs.Arg(0))
	}
	ds, err := vision.OpenDataset(fs.Arg(0))
	if err != nil {
		log.Fatal(err)
	}
	ln, err := net.Listen("tcp", *listen)
	if err != nil {
		log.Fatal(err)
	}
	log.Info("labelling page", "url", "http://"+ln.Addr().String(), "records", len(ds.Records()))
	srv := &http.Server{Handler: vision.LabelHandler(ds), ReadHeaderTimeout: 5 * time.Second}
	if err := srv.Serve(ln); err != nil {
		log.Fatal(err)
	}
}
