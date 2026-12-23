#!/usr/bin/env bash
# Puts the whole image, and its SHA-256, in Cloudflare R2, so a person
# downloads one file instead of parts (GitHub takes no file of 2 GiB or more).
#
#   bash distro/ci/upload-r2.sh <the .iso> <its .sha256> <tag>
#
# Needs R2_ACCOUNT_ID, R2_BUCKET, R2_PUBLIC_URL (repository variables) and
# R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (secrets) in the environment. The
# object lands at <bucket>/<tag>/<name>; the script then reads it back over
# the public address and fails unless its size matches.
set -euo pipefail

iso="$1"; sum="$2"; tag="$3"
name="$(basename "$iso")"
: "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}" "${R2_PUBLIC_URL:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
endpoint="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

aws s3 cp "$iso" "s3://$R2_BUCKET/$tag/$name" --endpoint-url "$endpoint" \
  --content-type application/x-iso9660-image --only-show-errors
aws s3 cp "$sum" "s3://$R2_BUCKET/$tag/$(basename "$sum")" --endpoint-url "$endpoint" \
  --content-type text/plain --only-show-errors

url="$R2_PUBLIC_URL/$tag/$name"
want="$(stat -L -c %s "$iso")"
got="$(curl -fsSI "$url" | tr -d '\r' | awk 'tolower($1)=="content-length:"{print $2}')"
[ "$got" = "$want" ] || { echo "R2 serves $got bytes at $url, expected $want" >&2; exit 1; }
echo "$url ($want bytes)"
