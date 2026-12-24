package main

import (
	"errors"
	"os"
	"os/exec"
	"strconv"
	"strings"
)

type linux struct{}

func thisSystem() system { return linux{} }

func (linux) qemu() string {
	p, _ := exec.LookPath("qemu-system-x86_64")
	return p
}
func (linux) accel() string { return "kvm" }

func (l linux) look() (string, string) {
	if l.qemu() == "" {
		return "qemu-linux", ""
	}
	f, err := os.OpenFile("/dev/kvm", os.O_RDWR, 0)
	if err != nil {
		return "kvm", ""
	}
	f.Close()
	return "", ""
}

func (linux) fix(string) error { return errors.New("not on Linux") }

func (linux) room() (int, int) { return 0, 0 }

func (linux) sound() string {
	if _, err := os.Stat(os.Getenv("XDG_RUNTIME_DIR") + "/pulse/native"); err != nil {
		return ""
	}
	return "pa"
}

func (linux) memoryMB() int {
	text, _ := os.ReadFile("/proc/meminfo")
	for _, line := range strings.Split(string(text), "\n") {
		if f := strings.Fields(line); len(f) > 1 && f[0] == "MemTotal:" {
			kb, _ := strconv.Atoi(f[1])
			return kb / 1024
		}
	}
	return 0
}

func (linux) open(url string) error { return exec.Command("xdg-open", url).Start() }
