package main

import (
	"errors"
	"fmt"
	"strconv"
)

// A computer in a window, made of what this one can spare.
type machine struct {
	Accel    string // "whpx" on Windows, "kvm" on Linux
	Cores    int    // of this computer
	MemoryMB int    // of this computer
	Image    string
	Wide     int // the room for a window here, 0 when that is not known
	High     int
	Sound    string // how QEMU reaches the speakers; "" when there are none
}

const (
	leastMB = 4096
	mostMB  = 8192
	// What has to be left for the computer it runs on.
	spareMB = 3000
)

func (m machine) enough() error {
	if m.MemoryMB > 0 && m.MemoryMB < leastMB+spareMB {
		return errors.New("memory")
	}
	return nil
}

func (m machine) memory() int {
	return max(leastMB, min(mostMB, m.MemoryMB/3))
}

func (m machine) cores() int {
	return max(2, min(4, m.Cores/2))
}

// screen is what fits into a window here, with its frame and menu, and as far
// from the corner as Windows opens it; no larger
// than what the processor draws well.
func (m machine) screen() (int, int) {
	if m.Wide == 0 || m.High == 0 {
		return 1280, 800
	}
	fit := func(room, least, most int) int { return max(least, min(most, room)) / 8 * 8 }
	return fit(m.Wide-90, 800, 1600), fit(m.High-130, 560, 1000)
}

// args start the image as a disc. No disk is given to it: there is nothing it
// could write to, and closing the window ends it without a trace.
func (m machine) args() []string {
	wide, high := m.screen()
	a := []string{
		"-name", "Tlonix",
		"-accel", m.Accel,
		"-machine", "q35",
		"-smp", strconv.Itoa(m.cores()),
		"-m", strconv.Itoa(m.memory()),
		"-cdrom", m.Image,
		"-boot", "d",
		"-vga", "none",
		"-device", fmt.Sprintf("VGA,vgamem_mb=64,edid=on,xres=%d,yres=%d", wide, high),
		// The pointer goes in and out of the window by itself.
		"-device", "qemu-xhci", "-device", "usb-tablet",
		"-nic", "user,model=virtio-net-pci",
	}
	// Sound, the way this system has it; heard, not listened to.
	// (QEMU does not start at all when asked for sound where there is none.)
	if m.Sound != "" {
		a = append(a, "-audiodev", m.Sound+",id=sound", "-device", "ich9-intel-hda", "-device", "hda-output,audiodev=sound")
	}
	if m.Accel == "kvm" {
		a = append(a, "-cpu", "host")
	}
	return a
}
