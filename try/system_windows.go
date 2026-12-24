package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

type windows struct{}

func thisSystem() system { return windows{} }

func (windows) qemu() string {
	for _, base := range []string{os.Getenv("ProgramW6432"), os.Getenv("ProgramFiles")} {
		p := filepath.Join(base, "qemu", "qemu-system-x86_64.exe")
		if _, err := os.Stat(p); base != "" && err == nil {
			return p
		}
	}
	p, _ := exec.LookPath("qemu-system-x86_64.exe")
	return p
}
func (windows) accel() string { return "whpx" }

// hypervisor asks Windows itself: WHvGetCapability(HypervisorPresent).
func hypervisor() bool {
	ask := syscall.NewLazyDLL("WinHvPlatform.dll").NewProc("WHvGetCapability")
	if ask.Find() != nil {
		return false
	}
	var there [8]byte
	var size uint32
	r, _, _ := ask.Call(0, uintptr(unsafe.Pointer(&there)), unsafe.Sizeof(there), uintptr(unsafe.Pointer(&size)))
	return r == 0 && there[0] != 0
}

func (w windows) look() (string, string) {
	if !hypervisor() {
		return "switch", "switch"
	}
	if w.qemu() == "" {
		return "qemu", "qemu"
	}
	return "", ""
}

func (windows) fix(what string) error {
	switch what {
	case "qemu":
		// In a window of its own: winget shows its terms there, and the person answers.
		return exec.Command("cmd", "/c", "start", "Try Tlonix", "winget", "install", "--id", "SoftwareFreedomConservancy.QEMU", "--exact", "--source", "winget").Start()
	case "switch":
		// Windows asks for the yes itself (runas), and says when it wants a restart.
		return elevated("dism.exe", "/Online /Enable-Feature /FeatureName:HypervisorPlatform /All")
	}
	return errors.New("unknown")
}

func elevated(program, args string) error {
	word := func(s string) uintptr {
		p, _ := syscall.UTF16PtrFromString(s)
		return uintptr(unsafe.Pointer(p))
	}
	r, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, word("runas"), word(program), word(args), 0, 1)
	if r <= 32 {
		return errors.New("switch-refused")
	}
	return nil
}

func (windows) room() (int, int) {
	ask := syscall.NewLazyDLL("user32.dll").NewProc("GetSystemMetrics")
	wide, _, _ := ask.Call(16) // SM_CXFULLSCREEN: inside a maximised window,
	high, _, _ := ask.Call(17) // SM_CYFULLSCREEN: over the task bar
	return int(wide), int(high)
}

func (windows) sound() string {
	n, _, _ := syscall.NewLazyDLL("winmm.dll").NewProc("waveOutGetNumDevs").Call()
	if n == 0 {
		return ""
	}
	return "dsound"
}

func (windows) memoryMB() int {
	m := struct {
		length, load                                       uint32
		total, free, page, pageFree, virt, virtFree, extra uint64
	}{}
	m.length = uint32(unsafe.Sizeof(m))
	r, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("GlobalMemoryStatusEx").Call(uintptr(unsafe.Pointer(&m)))
	if r == 0 {
		return 0
	}
	return int(m.total >> 20)
}

func (windows) open(url string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}
