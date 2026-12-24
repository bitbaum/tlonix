package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

// The image the website offers for download: the same file, the same sum.
// (image_test.go holds the address to the one on site/install.html.)
var released = image{
	URL:  "https://pub-8a40384eee3f4cf596e08b8fb93d57c9.r2.dev/v0.2.0-preview/tlonix-0.2.0-preview-x86_64.iso",
	SHA:  "4f5dccb703679aac8aecc48db5b340b440cfe4bc057ff4c4ffe34ea54d9144fe",
	Size: 4592609280,
}

type image struct {
	URL  string
	SHA  string
	Size int64
}

var errWrongSum = errors.New("wrong-sum")

// fetch puts the image at path. What is there from an earlier try is gone on
// with, and the file gets its name only once its sum is right.
func (i image) fetch(ctx context.Context, path string, tell func(have int64)) error {
	part := path + ".part"
	f, err := os.OpenFile(part, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	have, err := f.Seek(0, io.SeekEnd)
	if err != nil {
		return err
	}
	if have > i.Size {
		have = 0
	}
	for fails := 0; have < i.Size; {
		n, err := i.piece(ctx, f, have, tell)
		have += n
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if n > 0 {
			fails = 0
		}
		if err != nil {
			if fails++; fails >= 5 {
				return fmt.Errorf("stopped: %w", err)
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Duration(fails) * retryPause):
			}
		}
	}
	if err := i.check(f); err != nil {
		f.Close()
		os.Remove(part)
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(part, path)
}

var retryPause = 2 * time.Second

func (i image) piece(ctx context.Context, f *os.File, from int64, tell func(int64)) (int64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, i.URL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-", from))
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusPartialContent && !(res.StatusCode == http.StatusOK && from == 0) {
		return 0, fmt.Errorf("the server answered %s", res.Status)
	}
	if _, err := f.Seek(from, io.SeekStart); err != nil {
		return 0, err
	}
	var n int64
	buf := make([]byte, 1<<20)
	for n < i.Size-from {
		r, err := res.Body.Read(buf[:min(int64(len(buf)), i.Size-from-n)])
		if r > 0 {
			if _, werr := f.Write(buf[:r]); werr != nil {
				return n, werr
			}
			n += int64(r)
			tell(from + n)
		}
		if err == io.EOF {
			if n < i.Size-from {
				return n, io.ErrUnexpectedEOF
			}
			break
		}
		if err != nil {
			return n, err
		}
	}
	return n, nil
}

func (i image) check(f *os.File) error {
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return err
	}
	h := sha256.New()
	if n, err := io.Copy(h, f); err != nil {
		return err
	} else if n != i.Size || hex.EncodeToString(h.Sum(nil)) != i.SHA {
		return errWrongSum
	}
	return nil
}
