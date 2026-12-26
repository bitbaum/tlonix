#!/usr/bin/env bash
# Takes Klangy's newest player into player.json: the release and its hash.
# Klangy puts one up after a deploy that changed it (bitbaum/klangy,
# .github/workflows/deploy.yml). By hand, or with every new Claude Code
# (.github/workflows/claude-code.yml).
set -euo pipefail
gh api repos/bitbaum/klangy/releases/latest --jq '
  select(.tag_name | startswith("player-"))
  | { name: .tag_name, sha256: (.assets[] | select(.name == "player.tar.gz") | .digest | ltrimstr("sha256:")) }
' | jq -e 'select(.name and (.sha256 | length == 64))' > "$(dirname "$0")/player.json.new"
mv "$(dirname "$0")/player.json.new" "$(dirname "$0")/player.json"
jq -r .name "$(dirname "$0")/player.json"
