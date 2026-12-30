#!/usr/bin/env bash
# What a change needs checked (used by .github/workflows/checks.yml).
#
#   git diff --name-only A B | scope.sh paths      which parts the files touch
#   scope.sh tested OWNER/REPO SHA                 whether exactly this tree has
#                                                  passed everything already, as
#                                                  a pull request
#
# Each prints name=true|false lines for $GITHUB_OUTPUT.
set -euo pipefail

SELF='\.github/workflows/checks\.yml|scripts/ci/scope\.sh|flake\.nix|flake\.lock'

paths() {
  local files; files=$(cat)
  touches() { if grep -qE "^($2)" <<<"$files"; then echo "$1=true"; else echo "$1=false"; fi; }
  # The website and the app around it; the other parts have their own checks.
  # The system's options too: the site prints them for people to copy, and
  # lib/config-truth.test.ts holds what it prints against that file.
  touches site "(site|scripts|app|client|components|lib|drizzle|docs)/|distro/modules/tlonix\.nix$|[^/]*\.(md|ts|mts|mjs|json)$|pnpm-(lock|workspace)\.yaml$|\.nvmrc$|\.prettier|\.env\.example$|\.github/|$SELF"
  touches distro "distro/|guide/|music/|\.gitattributes$|\.github/workflows/distro\.yml$|$SELF"
  # Worlds live in site/worlds and distro/worlds; the module that starts
  # Virgil lives in distro/. A change there used to skip the guide checks.
  touches guide "guide/|distro/|site/worlds/|\.github/workflows/guide\.yml$|$SELF"
  touches image "distro/(iso|modules|template|ci)/|distro/tests/image\.nix$|distro/tests/without-the-window/|\.gitattributes$|\.github/workflows/image\.yml$|$SELF"
  # Tlonix in a window, on Windows; it fetches the image the website offers.
  touches try "try/|site/install\.html$|\.github/workflows/try\.yml$"
  # What tlonix.com serves can have changed. Not $SELF: that ships nothing.
  touches deploy "(site|scripts|app|client|components|lib|drizzle)/|(proxy|next\.config)\.ts$|package\.json$|pnpm-(lock|workspace)\.yaml$|\.nvmrc$|\.github/workflows/deploy\.yml$"
  touches audit "pnpm-lock\.yaml$|package\.json$|\.github/workflows/dependency-audit\.yml$|$SELF"
}

# A merge of a branch that had main in it changes no file: the pull request's
# run tested this very tree. Any doubt (another tree, a run that is not whole,
# an answer that does not come) means: not tested, so everything runs.
tested() {
  local repo=$1 sha=$2 tree head run
  tree=$(gh api "repos/$repo/git/commits/$sha" --jq .tree.sha) || { echo tested=false; return; }
  for head in $(gh api "repos/$repo/commits/$sha/pulls" --jq '.[] | select(.merged_at) | .head.sha' || true); do
    [ "$(gh api "repos/$repo/git/commits/$head" --jq .tree.sha || true)" = "$tree" ] || continue
    for run in $(gh api "repos/$repo/actions/workflows/checks.yml/runs?head_sha=$head&event=pull_request&status=success" --jq '.workflow_runs[].id' || true); do
      # `complete` is green only when nothing was held back and nothing failed.
      if [ "$(gh api "repos/$repo/actions/runs/$run/jobs?per_page=100" --jq '[.jobs[] | select(.name == "complete" and .conclusion == "success")] | length' || echo 0)" = 1 ]; then
        echo "tested as run $run of $head" >&2
        echo tested=true
        return
      fi
    done
  done
  echo tested=false
}

case "${1:-}" in
  paths) paths ;;
  tested) tested "$2" "$3" ;;
  *) echo "usage: scope.sh paths | tested OWNER/REPO SHA" >&2; exit 2 ;;
esac
