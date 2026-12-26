package main

import "errors"

// Linux has no session install (installModeFor): the service opens the cameras.

func registerSession(string, []string) error {
	return errors.New("Linux has no session install")
}

func removeSession(string) error { return nil }

func relaunchSession(bool) {}

func giveToUser(...string) error { return nil }
