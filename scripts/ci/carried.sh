#!/usr/bin/env bash
# The newest versions of what Tlonix carries, on their way to main. Main takes
# only a commit that has passed the check `complete`, from a robot too.
#
#   carried.sh hand-in MESSAGE   what .github/workflows/claude-code.yml moved, as
#                                one commit on the branch `carried`, and the
#                                distro checks on it
#   carried.sh land              once they passed (checks.yml): main and `stable`
#                                take that very commit
set -euo pipefail

# All that comes to main this way: the files that say which version.
VERSIONS=('distro/pkgs/claude-code/manifest.json' 'distro/pkgs/debs/*.json' 'music/nix/player.json')

hand_in() {
  local run id attempt state
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git add -- "${VERSIONS[@]}"
  git commit -q -m "$1"
  git pull -q --rebase origin main

  # The last look, two hours ago, may have handed in the very same. What failed
  # then gets a second and a third try, for a machine can have a bad moment.
  # After that it waits for something new, and says so in red.
  what() { git log -1 --format='%T on %P' "$1"; }
  if git fetch -q --depth 2 origin carried 2>/dev/null && [ "$(what FETCH_HEAD)" = "$(what HEAD)" ]; then
    run=$(gh run list --workflow checks.yml --commit "$(git rev-parse FETCH_HEAD)" --limit 1 --json databaseId,attempt,status,conclusion \
      --jq '.[] | "\(.databaseId) \(.attempt) \(if .status == "completed" then .conclusion else "running" end)"')
    read -r id attempt state <<<"$run"
    case $state:$attempt in
      :) echo "Handed in before, but its checks never began." ;;
      running:*) echo "Handed in before; its checks are running."; return ;;
      failure:[12] | cancelled:[12]) echo "Handed in before; what failed is tried once more."; gh run rerun "$id" --failed; return ;;
      *) echo "::error::Handed in before and not taken: see the checks, run $id ($state)."; return 1 ;;
    esac
  else
    git push -q --force origin HEAD:refs/heads/carried
  fi
  gh workflow run checks.yml --ref carried -f what=distro
}

land() {
  local other
  git fetch -q origin main
  other=$(git diff --name-only origin/main...HEAD -- . "${VERSIONS[@]/#/:(exclude)}")
  [ -z "$other" ] || { echo "::error::More than versions: ${other//$'\n'/, }"; return 1; }
  if git merge-base --is-ancestor origin/main HEAD; then
    git push --atomic origin HEAD:refs/heads/main HEAD:refs/heads/stable
  else
    echo "::warning::Main has moved on meanwhile; the next look hands it in again."
  fi
}

case "${1:-}" in
  hand-in) hand_in "$2" ;;
  land) land ;;
  *) echo "usage: carried.sh hand-in MESSAGE | land" >&2; exit 2 ;;
esac
