#!/usr/bin/env bash
# Install Nix on a GitHub runner with the official installer.
#
#   bash distro/ci/install-nix.sh        # Nix, with flakes
#   bash distro/ci/install-nix.sh kvm    # and open /dev/kvm, for the tests
#                                        # that boot a virtual machine
#   bash distro/ci/install-nix.sh image  # the same, and more room on the
#                                        # disk, for building the image
#
# A script and not an action from the Marketplace: this organisation runs
# only its own actions, GitHub's and verified ones, and the usual Nix
# installer actions are none of those. The version is pinned and the
# installer's checksum is checked before it runs; the installer checks the
# checksum of what it downloads in turn.
set -euo pipefail

version=2.35.6
sha256=6f7bf206efb54cd4941fb274930dbc74fdfc16fcb06757ef261c8d7d69cfd60e

tmp="${RUNNER_TEMP:-$(mktemp -d)}"
curl -fsSL --retry 5 --retry-all-errors -o "$tmp/install-nix" \
  "https://releases.nixos.org/nix/nix-$version/install"
echo "$sha256  $tmp/install-nix" | sha256sum -c -

cat > "$tmp/nix-extra.conf" <<CONF
experimental-features = nix-command flakes
system-features = nixos-test benchmark big-parallel kvm
max-jobs = auto
CONF

if [ "${1:-}" = kvm ] || [ "${1:-}" = image ]; then
  # GitHub's Linux runners have /dev/kvm, closed to the runner's user and to
  # Nix's build users. Open it, so the machine runs on the processor instead
  # of being emulated.
  echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' |
    sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null
  sudo udevadm control --reload-rules
  sudo udevadm trigger --name-match=kvm
  ls -l /dev/kvm
  test -r /dev/kvm && test -w /dev/kvm

  # A whole desktop system is about 8 GiB in the Nix store. Make room by
  # removing two toolchains the runner brings that nothing here uses.
  sudo rm -rf /usr/local/lib/android /usr/share/dotnet
  if [ "${1:-}" = image ]; then
    # The image is the system (11 GiB), packed (5), wrapped as one file (5),
    # and then installed on a virtual disk (10). More of what the runner
    # brings and nothing here uses goes: other languages' toolchains, and
    # the container images.
    sudo rm -rf /opt/ghc /usr/local/.ghcup /usr/share/swift /opt/hostedtoolcache/CodeQL \
      /usr/local/share/boost /usr/lib/jvm /usr/local/julia* /usr/share/miniconda /opt/microsoft /opt/google
    sudo docker image prune --all --force >/dev/null 2>&1 || true
  fi
  df -h / | tail -1
fi

sh "$tmp/install-nix" --daemon --yes --no-channel-add --nix-extra-conf-file "$tmp/nix-extra.conf"

# For the steps that follow.
if [ -n "${GITHUB_PATH:-}" ]; then
  echo /nix/var/nix/profiles/default/bin >> "$GITHUB_PATH"
fi

# Nix asks GitHub which commit a branch is at (the template's inputs); with
# the run's own read-only token it is not counted against the runner's
# shared address.
if [ -n "${GITHUB_TOKEN:-}" ]; then
  mkdir -p "$HOME/.config/nix"
  printf 'access-tokens = github.com=%s\n' "$GITHUB_TOKEN" > "$HOME/.config/nix/nix.conf"
  chmod 600 "$HOME/.config/nix/nix.conf"
fi

/nix/var/nix/profiles/default/bin/nix --version
