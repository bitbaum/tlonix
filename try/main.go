// Try Tlonix: the real system in a window, without installing it.
//
// It shows a page in your browser, served by itself on this computer only,
// and does three things there when you press the button: sees whether this
// computer can run another inside it, downloads the image the website offers
// (4.8 GB, checked), and starts it. Nothing is installed by it but QEMU, on
// Windows, by Windows' own winget and after your yes.
package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed page.html
var page []byte

// What the page shows; it decides nothing itself.
type state struct {
	Can      string `json:"can"`  // "" when this computer can run it, else the word for why not
	Fix      string `json:"fix"`  // what a button can do about that: "qemu", "switch"
	Have     int64  `json:"have"` // of the image, in bytes
	Size     int64  `json:"size"`
	Ready    bool   `json:"ready"` // the image is here and right
	Fetching bool   `json:"fetching"`
	Running  bool   `json:"running"`
	Trouble  string `json:"trouble"`
	Folder   string `json:"folder"`
}

type app struct {
	mu     sync.Mutex
	state  state
	image  image
	file   string
	token  string
	stop   context.CancelFunc
	seen   time.Time
	system system
}

// What differs between Windows and Linux.
type system interface {
	// look says why this computer cannot run it yet, and what can be done.
	look() (why, fix string)
	fix(what string) error
	qemu() string
	accel() string
	memoryMB() int
	sound() string
	room() (wide, high int) // for a window
	open(url string) error
}

func newApp(folder string, img image, s system) (*app, error) {
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return nil, err
	}
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	a := &app{image: img, token: hex.EncodeToString(key), system: s, seen: time.Now()}
	a.file = filepath.Join(folder, path.Base(img.URL))
	a.state.Folder, a.state.Size = folder, img.Size
	if i, err := os.Stat(a.file); err == nil && i.Size() == img.Size {
		a.state.Ready, a.state.Have = true, img.Size
	} else if i, err := os.Stat(a.file + ".part"); err == nil {
		a.state.Have = i.Size()
	}
	return a, nil
}

func (a *app) set(change func(*state)) {
	a.mu.Lock()
	defer a.mu.Unlock()
	change(&a.state)
}

func (a *app) fetch() {
	a.mu.Lock()
	if a.state.Fetching || a.state.Ready {
		a.mu.Unlock()
		return
	}
	ctx, stop := context.WithCancel(context.Background())
	a.stop = stop
	a.state.Fetching, a.state.Trouble = true, ""
	a.mu.Unlock()
	go func() {
		defer stop()
		err := a.image.fetch(ctx, a.file, func(have int64) { a.set(func(s *state) { s.Have = have }) })
		a.set(func(s *state) {
			s.Fetching = false
			switch {
			case err == nil:
				s.Ready = true
			case errors.Is(err, context.Canceled):
			default:
				s.Trouble = err.Error()
				if errors.Is(err, errWrongSum) {
					s.Have = 0
				}
			}
		})
	}()
}

func machineOn(s system, image string) machine {
	m := machine{Accel: s.accel(), Cores: runtime.NumCPU(), MemoryMB: s.memoryMB(), Image: image, Sound: s.sound()}
	m.Wide, m.High = s.room()
	return m
}

func (a *app) start() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.state.Running || !a.state.Ready {
		return nil
	}
	m := machineOn(a.system, a.file)
	if err := m.enough(); err != nil {
		return err
	}
	var said strings.Builder
	c := exec.Command(a.system.qemu(), m.args()...)
	c.Stderr = &said
	began := time.Now()
	if err := c.Start(); err != nil {
		return err
	}
	a.state.Running, a.state.Trouble = true, ""
	go func() {
		err := c.Wait()
		a.set(func(s *state) {
			s.Running = false
			// (A window that was closed is no trouble; one that never came is.)
			if err != nil && time.Since(began) < 20*time.Second {
				s.Trouble = "qemu-says: " + lastLine(said.String())
			}
		})
	}()
	return nil
}

func lastLine(text string) string {
	lines := strings.Split(strings.TrimSpace(text), "\n")
	if l := strings.TrimSpace(lines[len(lines)-1]); l != "" {
		return l
	}
	return "nothing"
}

func (a *app) forget() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.state.Running || a.state.Fetching {
		return errors.New("close-first")
	}
	for _, f := range []string{a.file, a.file + ".part"} {
		if err := os.Remove(f); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	a.state.Ready, a.state.Have = false, 0
	return nil
}

func (a *app) do(what string) error {
	switch what {
	case "fetch":
		a.fetch()
	case "pause":
		a.mu.Lock()
		if a.stop != nil {
			a.stop()
		}
		a.mu.Unlock()
	case "start":
		return a.start()
	case "forget":
		return a.forget()
	case "qemu", "switch":
		return a.system.fix(what)
	default:
		return errors.New("unknown")
	}
	return nil
}

// Only this computer's browser, with the key from the address it was opened
// with, and only by the name it was opened under: another page cannot ask.
func (a *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	host, _, err := net.SplitHostPort(r.Host)
	key := r.Header.Get("x-key")
	if r.URL.Path == "/" {
		key = r.URL.Query().Get("key")
	}
	if err != nil || host != "127.0.0.1" || subtle.ConstantTimeCompare([]byte(key), []byte(a.token)) != 1 {
		http.Error(w, "Open Try Tlonix again.", http.StatusForbidden)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	a.mu.Lock()
	a.seen = time.Now()
	a.mu.Unlock()
	switch {
	case r.URL.Path == "/" && r.Method == http.MethodGet:
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'")
		w.Write(page)
	case r.URL.Path == "/state" && r.Method == http.MethodGet:
		why, fix := a.system.look()
		a.mu.Lock()
		a.state.Can, a.state.Fix = why, fix
		now := a.state
		a.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(now)
	case strings.HasPrefix(r.URL.Path, "/do/") && r.Method == http.MethodPost:
		if err := a.do(strings.TrimPrefix(r.URL.Path, "/do/")); err != nil {
			a.set(func(s *state) { s.Trouble = err.Error() })
		}
	default:
		http.NotFound(w, r)
	}
}

// idle: the page was closed, and nothing is being done for it.
func (a *app) idle(after time.Duration) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return !a.state.Running && !a.state.Fetching && time.Since(a.seen) > after
}

func main() {
	check := flag.Bool("check", false, "say whether this computer can run it, and end")
	folder := flag.String("folder", "", "where the image is kept")
	how := flag.String("how", "", "print how this image would be started, and end")
	flag.Parse()
	s := thisSystem()
	if *how != "" {
		m := machineOn(s, *how)
		fmt.Println(strings.Join(append([]string{s.qemu()}, m.args()...), "\n"))
		return
	}
	if *check {
		why, _ := s.look()
		if why != "" {
			fmt.Println("no:", why)
			os.Exit(1)
		}
		fmt.Println("yes")
		return
	}
	if *folder == "" {
		cache, err := os.UserCacheDir()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		*folder = filepath.Join(cache, "Try Tlonix")
	}
	a, err := newApp(*folder, released, s)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	url := fmt.Sprintf("http://%s/?key=%s", l.Addr(), a.token)
	fmt.Println("Try Tlonix is open in your browser:", url)
	if err := s.open(url); err != nil {
		fmt.Println("(The browser did not open by itself; open that address.)")
	}
	go http.Serve(l, a)
	for !a.idle(5 * time.Minute) {
		time.Sleep(10 * time.Second)
	}
}
