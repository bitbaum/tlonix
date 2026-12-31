#!/usr/bin/env bash
# The newest versions of what Tlonix carries, on their way to main. Main takes
# only a commit that has passed the check `complete`, from a robot too.
#
#   carried.sh hand-in MESSAGE   what .github/workflows/claude-code.yml moved, as
#                                one commit on the branch `carried`, and the
#                                short check on it (apps.yml)
#   carried.sh only-versions     whether it brings nothing else
#   carried.sh land              once it passed: main takes that very commit, and
#                                the distro checks begin there. `stable` moves
#                                after them, as with every commit (checks.yml).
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
  gh workflow run checks.yml --ref carried -f what=apps
}

only_versions() {
  local other
  git fetch -q origin main
  other=$(git diff --name-only origin/main...HEAD -- . "${VERSIONS[@]/#/:(exclude)}")
  [ -z "$other" ] || { echo "::error::More than versions: ${other//$'\n'/, }"; return 1; }
}

land() {
  only_versions
  if git merge-base --is-ancestor origin/main HEAD; then
    # GitHub counts a check for main only when a push or a pull request started
    # it, and a robot's push starts none. What passed here is reported the way
    # its documentation gives for that, as a commit status:
    # https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks
    gh api --silent "repos/{owner}/{repo}/statuses/$(git rev-parse HEAD)" \
      -f state=success -f context=complete -f description="New versions only, and apps.yml passed"
    git push -q origin HEAD:refs/heads/main
    gh workflow run checks.yml --ref main -f what=distro
  else
    echo "::warning::Main has moved on meanwhile; looking again."
    gh workflow run claude-code.yml --ref main
  fi
}

case "${1:-}" in
  hand-in) hand_in "$2" ;;
  only-versions) only_versions ;;
  land) land ;;
  *) echo "usage: carried.sh hand-in MESSAGE | only-versions | land" >&2; exit 2 ;;
esac
