package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

func served(t *testing.T, body []byte, cut int) (image, *int) {
	t.Helper()
	asked := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		if cut > 0 && asked <= cut { // the line breaks after a few bytes
			w.Header().Set("Content-Length", "1000000")
			w.WriteHeader(http.StatusOK)
			if r.Header.Get("Range") == "bytes=0-" {
				w.Write(body[:10])
			}
			return
		}
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
	}))
	t.Cleanup(s.Close)
	sum := sha256.Sum256(body)
	return image{URL: s.URL + "/tlonix.iso", SHA: hex.EncodeToString(sum[:]), Size: int64(len(body))}, &asked
}

func TestFetch(t *testing.T) {
	retryPause = time.Millisecond
	body := bytes.Repeat([]byte("tlonix"), 500_000)
	quiet := func(int64) {}

	t.Run("a broken line is gone on with", func(t *testing.T) {
		img, asked := served(t, body, 1)
		file := filepath.Join(t.TempDir(), "i")
		if err := img.fetch(context.Background(), file, quiet); err != nil {
			t.Fatal(err)
		}
		if got, _ := os.ReadFile(file); !bytes.Equal(got, body) || *asked != 2 {
			t.Fatalf("%d bytes after %d requests", len(got), *asked)
		}
	})
	t.Run("what is here already is not fetched again", func(t *testing.T) {
		img, _ := served(t, body, 0)
		file := filepath.Join(t.TempDir(), "i")
		os.WriteFile(file+".part", body[:len(body)-6], 0o644)
		first := int64(0)
		if err := img.fetch(context.Background(), file, func(n int64) {
			if first == 0 {
				first = n
			}
		}); err != nil || first != img.Size {
			t.Fatal(err, first)
		}
	})
	t.Run("another file is thrown away and never gets the name", func(t *testing.T) {
		img, _ := served(t, body, 0)
		img.SHA = strings.Repeat("0", 64)
		file := filepath.Join(t.TempDir(), "i")
		if err := img.fetch(context.Background(), file, quiet); !errors.Is(err, errWrongSum) {
			t.Fatal(err)
		}
		if left, _ := filepath.Glob(file + "*"); len(left) != 0 {
			t.Fatal(left)
		}
	})
}

type pretend struct{ why, fixed string }

func (p *pretend) look() (string, string) { return p.why, "" }
func (p *pretend) fix(w string) error     { p.fixed = w; return nil }
func (p *pretend) qemu() string           { return "false" }
func (p *pretend) accel() string          { return "kvm" }
func (p *pretend) memoryMB() int          { return 16000 }
func (p *pretend) room() (int, int)       { return 0, 0 }
func (p *pretend) sound() string          { return "" }
func (p *pretend) open(string) error      { return nil }

func TestOnlyItsOwnPage(t *testing.T) {
	p := &pretend{}
	a, err := newApp(t.TempDir(), image{URL: "http://x/i.iso", Size: 5}, p)
	if err != nil {
		t.Fatal(err)
	}
	ask := func(method, host, path, key string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Host = host
		if key != "" {
			r.Header.Set("x-key", key)
		}
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		return w
	}
	for _, c := range []struct {
		method, host, path, key string
		want                    int
	}{
		{"GET", "127.0.0.1:1", "/?key=" + a.token, "", 200},
		{"GET", "127.0.0.1:1", "/", "", 403},
		{"POST", "127.0.0.1:1", "/do/switch", "", 403},
		{"POST", "127.0.0.1:1", "/do/switch?key=" + a.token, "", 403}, // a form on another page
		{"POST", "evil.example:1", "/do/switch", a.token, 403},        // a name that points here
		{"GET", "127.0.0.1:1", "/do/switch", a.token, 404},
	} {
		if got := ask(c.method, c.host, c.path, c.key).Code; got != c.want {
			t.Errorf("%s %s%s: %d, not %d", c.method, c.host, c.path, got, c.want)
		}
	}
	if p.fixed != "" {
		t.Fatal("something was done without the key")
	}
	ask("POST", "127.0.0.1:1", "/do/switch", a.token)
	if p.fixed != "switch" {
		t.Fatal("the page's own button does nothing")
	}
	var s state
	json.NewDecoder(ask("GET", "127.0.0.1:1", "/state", a.token).Body).Decode(&s)
	if s.Size != 5 || s.Ready || s.Running {
		t.Fatalf("%+v", s)
	}
}

func TestMachine(t *testing.T) {
	for _, c := range []struct{ have, cores, mb, n int }{{8000, 4, 4096, 2}, {16000, 8, 5333, 4}, {64000, 32, 8192, 4}} {
		m := machine{Accel: "whpx", MemoryMB: c.have, Cores: c.cores, Image: "i.iso"}
		if m.enough() != nil || m.memory() != c.mb || m.cores() != c.n {
			t.Errorf("%+v: %d MB, %d cores", c, m.memory(), m.cores())
		}
		if strings.Contains(strings.Join(m.args(), " "), "audio") {
			t.Error("it asks for sound where there is none")
		}
		if m.Sound = "dsound"; !strings.Contains(strings.Join(m.args(), " "), "-audiodev dsound,") {
			t.Error("no sound")
		}
		if strings.Contains(strings.Join(m.args(), " "), "-drive") {
			t.Error("it is given a disk")
		}
	}
	if (machine{MemoryMB: 6000}).enough() == nil {
		t.Error("6 GB is not enough")
	}
}

func TestFitsTheScreen(t *testing.T) {
	for _, c := range [][4]int{{0, 0, 1280, 800}, {1024, 700, 928, 568}, {1366, 700, 1272, 568}, {1920, 1017, 1600, 880}, {3840, 2100, 1600, 1000}} {
		if w, h := (machine{Wide: c[0], High: c[1]}).screen(); w != c[2] || h != c[3] {
			t.Errorf("room for %dx%d: %dx%d", c[0], c[1], w, h)
		}
	}
}

// What the website offers and what this fetches are one file.
func TestSameImageAsTheWebsite(t *testing.T) {
	html, err := os.ReadFile("../site/install.html")
	if err != nil {
		t.Skip("not in the repository")
	}
	if !strings.Contains(string(html), `"`+released.URL+`"`) {
		t.Error("site/install.html offers another image")
	}
}

// Every language has every sentence, and every word the program says has one.
func TestWords(t *testing.T) {
	text := string(page)
	keys := regexp.MustCompile(`(?m)^\s*"?([\w-]+)"?:(?: "|$)`)
	var first string
	for _, l := range []string{"en", "de", "es", "fr", "pt"} {
		block := regexp.MustCompile(`(?s)\n\s*` + l + `: \{\n(.*?)\n\s*\},\n`).FindStringSubmatch(text)
		if block == nil {
			t.Fatal("no ", l)
		}
		var have []string
		for _, m := range keys.FindAllStringSubmatch(block[1], -1) {
			have = append(have, m[1])
		}
		if len(have) < 25 {
			t.Fatal(l, " has only ", have)
		}
		if all := strings.Join(have, " "); first == "" {
			first = all
		} else if all != first {
			t.Errorf("%s has other sentences:\n%s\n%s", l, all, first)
		}
	}
	for _, code := range []string{"qemu", "switch", "qemu-linux", "kvm", "memory", "wrong-sum", "stopped", "qemu-says", "close-first", "switch-refused"} {
		if !strings.Contains(" "+first+" ", " "+code+" ") {
			t.Error("no words for ", code)
		}
	}
}
