#!/usr/bin/env bash
# The files a release of the image consists of, made from the image.
#
#   bash distro/ci/image-files.sh <the .iso> <an empty folder>
#
# GitHub takes no file of 2 GiB or more in a release, and the image is
# larger. So the folder gets the image in parts (….iso.part-aa, -ab, …), the
# SHA-256 of each part (….iso.parts.sha256) and the SHA-256 of the whole
# (….iso.sha256). An image small enough is copied whole, with its SHA-256.
#
# Then it does what docs/install.md tells a person to do with those files,
# and fails if that does not give the image back: check the parts, join
# them, check the whole. The workflow `image` runs this on every change to
# the image, the workflow `release-iso` when a release is made.
set -euo pipefail

iso="$(realpath "$1")"
out="$2"
# The size of a part, in bytes: under GitHub's limit. (A third argument sets
# it, for trying this script on a small file.)
part="${3:-1900000000}"
name="$(basename "$1")"
size="$(stat -c %s "$iso")"

mkdir -p "$out"
(cd "$out" && sha256sum < "$iso" | sed "s/-\$/$name/" > "$name.sha256")

if [ "$size" -le "$part" ]; then
  cp "$iso" "$out/$name"
  (cd "$out" && sha256sum -c "$name.sha256")
else
  split --bytes="$part" "$iso" "$out/$name.part-"
  (cd "$out" && sha256sum "$name".part-* > "$name.parts.sha256")

  # As docs/install.md says, in a folder that has only what was downloaded.
  (
    cd "$out"
    sha256sum -c "$name.parts.sha256"
    cat "$name".part-* > "$name"
    sha256sum -c "$name.sha256"
    cmp "$name" "$iso"
    rm "$name"
  )
fi

echo "IMAGE $name: $size bytes ($(numfmt --to=iec-i --suffix=B "$size"))"
cat "$out/$name.sha256"
ls -l "$out"
